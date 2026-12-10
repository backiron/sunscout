// scripts/lidar-extract.mjs — 用 NRCan HRDEM 1 米 DSM/DTM（COG）
// 对样本房源做南向三扇区遮挡角提取，输出 data/lidar-shading.json。
//
// 数据链路（全部公开、免费、无需 key）：
//   STAC 查询 → datacube.services.geo.ca/stac/api/search
//   （collections: hrdem-mosaic-1m）→ 取 DSM/DTM COG 地址
//   COG → canelevation-dem.s3.ca-central-1.amazonaws.com（公开 S3，CORS 全开，
//   可用 HTTP Range 只拉需要的内部瓦片，不用下载 188 GB 整文件）
//
// 方法：
//   以房源点为观测点，眼睛高度 = 地面高程（DTM）+ 1.5 米；
//   向南向三扇区（东南 112.5–157.5° / 正南 157.5–202.5° / 西南 202.5–247.5°）
//   每 5° 一条射线、每 2 米一个采样点（10–150 米），
//   每点取 DSM 表面高程，仰角 = atan((DSM - 眼高) / 距离)，
//   每扇区取最大值。DSM - DTM > 1 米记为“有遮挡物（建筑或树木）”。
//
// 诚实点：
//   - 坐标是街道级/社区级近似（见 data/sample-listings.ts），
//     不是门牌号级精确落点；结果是邻里级遮挡估算，不是逐户实测。
//   - 卡尔加里拼接瓦片的激光雷达采集于 2020 年（见 STAC hrdem-lidar
//     项目 NRCAN-Calgary_*_2020-1m），晚于此时建成的房屋不在数据里；
//     2020 年时还是空地的采样点，DSM-DTM ≈ 0 是正常的，
//     不代表现在没有遮挡——这正是要与 OSM 取各扇区最大值互补的原因。
//   - 10 米内不采样：避开观测点自身屋顶/落点像素。
//
// 用法：node scripts/lidar-extract.mjs [--samples calgary|saskatoon|all]
// 默认只做卡尔加里 5 套（任务范围：先跑通一个城市）。
import { fromUrl } from 'geotiff';
import proj4 from 'proj4';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));

// EPSG:3979 NAD83(CSRS) / Canada Atlas Lambert（proj4 未内置，需自定义）
proj4.defs(
  'EPSG:3979',
  '+proj=lcc +lat_1=49 +lat_2=77 +lat_0=49 +lon_0=-95 +x_0=0 +y_0=0 +ellps=GRS80 +units=m +no_defs',
);

const STAC_URL = 'https://datacube.services.geo.ca/stac/api/search';
const EYE_HEIGHT_M = 1.5;
const RADIUS_M = 150;
const MIN_DIST_M = 10;
const RAY_STEP_DEG = 5;
const SAMPLE_STEP_M = 2;
const OBJECT_THRESHOLD_M = 1.0;

export const SECTORS = [
  { key: 'southeast', from: 112.5, to: 157.5, center: 135 },
  { key: 'south', from: 157.5, to: 202.5, center: 180 },
  { key: 'southwest', from: 202.5, to: 247.5, center: 225 },
];

// 样本坐标与 data/sample-listings.ts 一致（测试会校验漂移）。
const SAMPLES = {
  calgary: [
    { label: '121 Wolf Hollow Terrace SE（独立屋）', lat: 50.8725564, lng: -113.9983188 },
    { label: '39 Wolf Hollow Rise SE（Trico Bravo Lot 46）', lat: 50.8735301, lng: -113.9984626 },
    { label: '335 Wolf River Drive SE（联排）', lat: 50.8764148, lng: -113.9978535 },
    { label: '702 Wolf Willow Boulevard SE（联排）', lat: 50.8755152, lng: -114.0038454 },
    { label: '37 Yorkstone Gardens SW（Mattamy Yorkville Starling）', lat: 50.8705314, lng: -114.0765231 },
  ],
  saskatoon: [
    { label: 'Aspen Ridge（萨斯卡通新社区）', lat: 52.1784699, lng: -106.5449317 },
    { label: 'Evergreen Boulevard（萨斯卡通 Evergreen 社区）', lat: 52.1669573, lng: -106.5758699 },
    { label: 'Stonebridge Boulevard（萨斯卡通 Stonebridge 社区）', lat: 52.0840479, lng: -106.6428305 },
  ],
};

const NODATA = -1000; // 低于此值视为无效像元（HRDEM 无数据常用 -32768）

function isValid(v) {
  return Number.isFinite(v) && v > NODATA;
}

async function findTile(lat, lng) {
  const res = await fetch(STAC_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      collections: ['hrdem-mosaic-1m'],
      intersects: { type: 'Point', coordinates: [lng, lat] },
      limit: 5,
    }),
  });
  if (!res.ok) throw new Error(`STAC 查询失败：HTTP ${res.status}`);
  const data = await res.json();
  const feat = data.features?.[0];
  if (!feat) throw new Error(`点 ${lat},${lng} 无 HRDEM 1m 覆盖`);
  return {
    id: feat.id,
    datetime: feat.properties?.datetime ?? null,
    dsmUrl: feat.assets?.dsm?.href,
    dtmUrl: feat.assets?.dtm?.href,
  };
}

async function loadCog(url) {
  const tiff = await fromUrl(url);
  const image = await tiff.getImage();
  return {
    image,
    bbox: image.getBoundingBox(),
    res: image.getResolution(),
    width: image.getWidth(),
    height: image.getHeight(),
  };
}

/** 经纬度 → 像元坐标（列，行）。 */
function latLngToPixel(cog, lat, lng) {
  const [x, y] = proj4('EPSG:4326', 'EPSG:3979', [lng, lat]);
  const col = Math.floor((x - cog.bbox[0]) / cog.res[0]);
  const row = Math.floor((cog.bbox[3] - y) / Math.abs(cog.res[1]));
  return { x, y, col, row };
}

/** 读以某像元为中心、边长 sizePx 的窗口，返回 {data, width, height, x0, y0}。 */
async function readWindow(cog, cx, cy, sizePx) {
  const half = Math.floor(sizePx / 2);
  const x0 = Math.max(0, cx - half);
  const y0 = Math.max(0, cy - half);
  const x1 = Math.min(cog.width, cx + half);
  const y1 = Math.min(cog.height, cy + half);
  const raster = await cog.image.readRasters({ window: [x0, y0, x1, y1] });
  return { data: raster[0], width: x1 - x0, height: y1 - y0, x0, y0 };
}

function valueAt(win, col, row) {
  const c = col - win.x0;
  const r = row - win.y0;
  if (c < 0 || r < 0 || c >= win.width || r >= win.height) return NaN;
  return win.data[r * win.width + c];
}

async function extractForPoint(label, lat, lng, cogs) {
  const { dsm, dtm } = cogs;
  const center = latLngToPixel(dsm, lat, lng);
  const windowPx = Math.ceil((RADIUS_M * 2 + 20) / 1); // 1 米分辨率
  const dsmWin = await readWindow(dsm, center.col, center.row, windowPx);
  const dtmWin = await readWindow(dtm, center.col, center.row, windowPx);

  const groundElev = valueAt(dtmWin, center.col, center.row);
  if (!isValid(groundElev)) {
    throw new Error(`${label}：中心点 DTM 无数据`);
  }
  const eyeElev = groundElev + EYE_HEIGHT_M;

  const angles = { southeast: 0, south: 0, southwest: 0 };
  const blockers = { southeast: null, south: null, southwest: null };
  let samplesTotal = 0;
  let samplesValid = 0;
  let samplesWithObject = 0;
  let maxObjectHeight = 0;

  for (const sector of SECTORS) {
    for (let bearing = sector.center - 20; bearing <= sector.center + 20; bearing += RAY_STEP_DEG) {
      const rad = (bearing * Math.PI) / 180;
      const sinB = Math.sin(rad);
      const cosB = Math.cos(rad);
      for (let dist = MIN_DIST_M; dist <= RADIUS_M; dist += SAMPLE_STEP_M) {
        samplesTotal += 1;
        const px = center.x + dist * sinB;
        const py = center.y + dist * cosB;
        const col = Math.floor((px - dsm.bbox[0]) / dsm.res[0]);
        const row = Math.floor((dsm.bbox[3] - py) / Math.abs(dsm.res[1]));
        const dsmV = valueAt(dsmWin, col, row);
        const dtmV = valueAt(dtmWin, col, row);
        if (!isValid(dsmV) || !isValid(dtmV)) continue;
        samplesValid += 1;
        const objectHeight = dsmV - dtmV;
        if (objectHeight > maxObjectHeight) maxObjectHeight = objectHeight;
        if (objectHeight > OBJECT_THRESHOLD_M) samplesWithObject += 1;
        const rise = dsmV - eyeElev;
        if (rise <= 0) continue;
        const angle = (Math.atan(rise / dist) * 180) / Math.PI;
        if (angle > angles[sector.key]) {
          angles[sector.key] = angle;
          blockers[sector.key] = {
            angle: round1(angle),
            distanceM: dist,
            objectHeightM: round1(objectHeight),
            topElevM: round1(dsmV),
          };
        }
      }
    }
  }

  return {
    label,
    lat,
    lng,
    groundElevM: round1(groundElev),
    angles: {
      southeast: round1(angles.southeast),
      south: round1(angles.south),
      southwest: round1(angles.southwest),
    },
    blockers,
    diagnostics: {
      samplesTotal,
      samplesValid,
      samplesWithObject,
      maxObjectHeightM: round1(maxObjectHeight),
    },
  };
}

function round1(v) {
  return Math.round(v * 10) / 10;
}

async function main() {
  const scope = process.argv[2]?.replace(/^--samples=/, '') ?? 'calgary';
  const groups =
    scope === 'all'
      ? ['calgary', 'saskatoon']
      : scope === 'saskatoon'
        ? ['saskatoon']
        : ['calgary'];
  const points = groups.flatMap((g) => SAMPLES[g]);
  console.log(`提取 ${points.length} 个点（${groups.join('+')}），HRDEM 1m DSM/DTM…`);

  // 先以第一个点找瓦片（同城样本共用一块拼接瓦片；不同城市分别找）。
  const tilesByGroup = {};
  for (const g of groups) {
    const p = SAMPLES[g][0];
    const tile = await findTile(p.lat, p.lng);
    tilesByGroup[g] = tile;
    console.log(`${g}: 瓦片 ${tile.id}（拼接日期 ${tile.datetime?.slice(0, 10)}）`);
    console.log(`  DSM: ${tile.dsmUrl}`);
    console.log(`  DTM: ${tile.dtmUrl}`);
  }

  // 与已有产物合并：只替换本次提取的城市条目，保留其他城市的数据
  // （否则 --samples=saskatoon 会把卡尔加里 5 条抹掉）。
  const outPath = join(__dirname, '..', 'data', 'lidar-shading.json');
  let existing = null;
  try {
    existing = JSON.parse(readFileSync(outPath, 'utf8'));
  } catch {
    existing = null;
  }
  const keptEntries = (existing?.entries ?? []).filter(
    (e) => !groups.includes(e.city),
  );

  const out = {
    generatedAt: new Date().toISOString(),
    method:
      'NRCan HRDEM 1m DSM/DTM (COG)：以房源点为观测点，眼高=地面高程+1.5m；' +
      '向南向三扇区每 5° 一条射线、每 2 米采样（10–150 米），' +
      '仰角=atan((DSM-眼高)/距离)，每扇区取最大值。DSM-DTM>1m 记为有遮挡物（建筑或树木）。',
    crs: 'EPSG:3979',
    resolutionM: 1,
    eyeHeightM: EYE_HEIGHT_M,
    radiusM: RADIUS_M,
    minDistanceM: MIN_DIST_M,
    rayStepDeg: RAY_STEP_DEG,
    sampleStepM: SAMPLE_STEP_M,
    tiles: { ...(existing?.tiles ?? {}), ...tilesByGroup },
    // 采集年份以 STAC hrdem-lidar 项目为准（卡尔加里 2020；萨斯卡通 2022）。
    // 晚于采集年份建成的房屋不在数据里——与 OSM 取各扇区最大值互补。
    acquisition: {
      calgary: { project: 'NRCAN-Calgary_West_utm11_2020-1m / NRCAN-Calgary_East_utm12_2020-1m', year: 2020 },
      saskatoon: { project: 'NRCAN-FHIMP_PICAI_SK_MultipleAreas_UTM13_2022-1m', year: 2022 },
    },
    entries: keptEntries,
  };

  for (const g of groups) {
    const tile = tilesByGroup[g];
    const cogs = { dsm: await loadCog(tile.dsmUrl), dtm: await loadCog(tile.dtmUrl) };
    for (const p of SAMPLES[g]) {
      const entry = await extractForPoint(p.label, p.lat, p.lng, cogs);
      entry.city = g;
      out.entries.push(entry);
      console.log(
        `${p.label}：东南 ${entry.angles.southeast}° / 正南 ${entry.angles.south}° / 西南 ${entry.angles.southwest}°` +
          `（地面 ${entry.groundElevM}m，有遮挡物采样 ${entry.diagnostics.samplesWithObject}/${entry.diagnostics.samplesValid}，最高物 ${entry.diagnostics.maxObjectHeightM}m）`,
      );
    }
  }

  writeFileSync(outPath, JSON.stringify(out, null, 2) + '\n');
  console.log(`\n已写入 ${outPath}`);
}

await main();
