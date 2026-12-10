// scripts/probe-lidar.mjs — 探查 HRDEM 1m 拼接瓦片的元数据与采样值（只读探测，不写应用数据）。
// 用法：node scripts/probe-lidar.mjs
import { fromUrl } from 'geotiff';
import proj4 from 'proj4';

// EPSG:3979 NAD83(CSRS) / Canada Atlas Lambert（proj4 未内置，需自定义）
// Lambert Conformal Conic 2SP：标准纬线 49°N / 77°N，原点 49°N, 95°W，GRS80 椭球。
proj4.defs(
  'EPSG:3979',
  '+proj=lcc +lat_1=49 +lat_2=77 +lat_0=49 +lon_0=-95 +x_0=0 +y_0=0 +ellps=GRS80 +units=m +no_defs',
);

const DSM_URL =
  'https://canelevation-dem.s3.ca-central-1.amazonaws.com/hrdem-mosaic-1m/3_3-mosaic-1m-dsm.tif';
const DTM_URL =
  'https://canelevation-dem.s3.ca-central-1.amazonaws.com/hrdem-mosaic-1m/3_3-mosaic-1m-dtm.tif';

// 卡尔加里 5 套样本（经纬度，见 data/sample-listings.ts）
const POINTS = [
  ['121 Wolf Hollow Terrace SE', 50.8725564, -113.9983188],
  ['39 Wolf Hollow Rise SE', 50.8735301, -113.9984626],
  ['335 Wolf River Drive SE', 50.8764148, -113.9978535],
  ['702 Wolf Willow Blvd SE', 50.8755152, -114.0038454],
  ['37 Yorkstone Gardens SW', 50.8705314, -114.0765231],
];

async function inspect(url, label) {
  const tiff = await fromUrl(url);
  const image = await tiff.getImage();
  const bbox = image.getBoundingBox(); // [minX, minY, maxX, maxY] in CRS units
  const res = image.getResolution();
  const geoKeys = image.getGeoKeys();
  console.log(`\n== ${label} ==`);
  console.log('size:', image.getWidth(), 'x', image.getHeight());
  console.log('bbox:', bbox.map((v) => v.toFixed(1)).join(', '));
  console.log('resolution:', res.map((v) => v.toFixed(3)).join(', '));
  console.log('geoKeys:', JSON.stringify(geoKeys));
  console.log('samplesPerPixel:', image.getSamplesPerPixel());
  return { image, bbox, res, geoKeys };
}

function epsgFromGeoKeys(geoKeys) {
  const code = geoKeys?.ProjectedCSTypeGeoKey;
  return code ? `EPSG:${code}` : null;
}

async function sample(image, bbox, res, crs, lat, lng) {
  const [x, y] = proj4('EPSG:4326', crs, [lng, lat]);
  const px = Math.floor((x - bbox[0]) / res[0]);
  const py = Math.floor((bbox[3] - y) / Math.abs(res[1]));
  if (px < 0 || py < 0 || px >= image.getWidth() || py >= image.getHeight()) {
    return null;
  }
  const raster = await image.readRasters({ window: [px, py, px + 1, py + 1] });
  return raster[0][0];
}

const dsm = await inspect(DSM_URL, 'DSM 3_3-mosaic-1m');
const dtm = await inspect(DTM_URL, 'DTM 3_3-mosaic-1m');
const crs = epsgFromGeoKeys(dsm.geoKeys);
console.log('\nCRS:', crs);
if (!crs) {
  console.log('无法确定投影，退出');
  process.exit(1);
}

for (const [label, lat, lng] of POINTS) {
  const dsmV = await sample(dsm.image, dsm.bbox, dsm.res, crs, lat, lng);
  const dtmV = await sample(dtm.image, dtm.bbox, dtm.res, crs, lat, lng);
  const diff =
    dsmV !== null && dtmV !== null && Number.isFinite(dsmV) && Number.isFinite(dtmV)
      ? (dsmV - dtmV).toFixed(2)
      : 'n/a';
  console.log(
    `${label}: DSM=${dsmV} DTM=${dtmV} DSM-DTM=${diff} m`,
  );
}
console.log('\nDone.');
