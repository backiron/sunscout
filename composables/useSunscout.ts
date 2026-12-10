// composables/useSunscout.ts — SunScout 页面状态（本地计算 + localStorage 对比表）
import { computed, ref, watch } from 'vue';
import { getSunTimes } from '../lib/solar';
import { monthlyCurve, scoreLocation, sunPathForDate } from '../lib/score';
import { geocodeAddress, QUALITY_LABELS } from '../lib/geocode';
import { estimateOsmShading } from '../lib/osmShading';
import { withLidarAngles } from '../lib/lidarShading';
import { SAMPLE_LISTINGS } from '../data/sample-listings';
import type {
  DrivewayOrientation,
  Listing,
  LocationInput,
  ObstructionLevel,
  OsmCoverage,
} from '../lib/types';

export interface Preset {
  label: string;
  lat: number;
  lng: number;
}

export const PRESETS: Preset[] = [
  { label: '卡尔加里', lat: 51.0447, lng: -114.0719 },
  { label: '萨斯卡通', lat: 52.1332, lng: -106.67 },
  { label: '埃德蒙顿', lat: 53.5461, lng: -113.4938 },
  { label: '温哥华', lat: 49.2827, lng: -123.1207 },
  { label: '多伦多', lat: 43.6532, lng: -79.3832 },
];

export const WINTER_YEAR = 2027; // 2026 年 12 月 – 2027 年 2 月的冬季
const STORAGE_KEY = 'sunscout-listings-v1';

function loadListings(): Listing[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Listing[]) : [];
  } catch {
    return [];
  }
}

export function useSunscout() {
  const label = ref('卡尔加里 · 示例房源');
  const lat = ref(51.0447);
  const lng = ref(-114.0719);
  const obstruction = ref<ObstructionLevel>('none');
  const obstructionSouth = ref<number | ''>('');
  const obstructionSoutheast = ref<number | ''>('');
  const obstructionSouthwest = ref<number | ''>('');
  const driveway = ref<DrivewayOrientation>('S');
  const selectedDate = ref('2026-12-21');
  const listings = ref<Listing[]>(loadListings());

  // ---- 地址搜索（Nominatim 免费地理编码） ----
  const addressQuery = ref('');
  const geocodeStatus = ref<'idle' | 'loading' | 'found' | 'not-found' | 'error'>('idle');
  const geocodeMessage = ref('');

  async function searchAddress() {
    const q = addressQuery.value.trim();
    if (!q) return;
    geocodeStatus.value = 'loading';
    geocodeMessage.value = '正在查找地址…';
    try {
      const result = await geocodeAddress(q);
      if (!result) {
        geocodeStatus.value = 'not-found';
        geocodeMessage.value = '没找到这个地址。试试只写街道名 + 城市，或加上邮编。';
        return;
      }
      lat.value = Number(result.lat.toFixed(5));
      lng.value = Number(result.lng.toFixed(5));
      label.value = result.displayName.split(',').slice(0, 2).join(',');
      geocodeStatus.value = 'found';
      geocodeMessage.value =
        `已定位：${QUALITY_LABELS[result.quality]}` +
        (result.quality === 'house'
          ? '。'
          : result.quality === 'street'
            ? '——新社区门牌号常不在地图里，位置为街道附近，仅供参考。'
            : '——该街道暂不在地图里，位置为社区中心附近，仅供参考。');
    } catch {
      geocodeStatus.value = 'error';
      geocodeMessage.value = '查找失败（网络问题），请稍后重试。';
    }
  }

  // ---- OSM 建筑遮挡估算 ----
  const osmStatus = ref<'idle' | 'loading' | 'done' | 'error'>('idle');
  const osmMessage = ref('');
  const osmAngles = ref<LocationInput['osmAngles'] | undefined>(undefined);
  const osmCoverage = ref<OsmCoverage | undefined>(undefined);

  async function applyOsmShading() {
    osmStatus.value = 'loading';
    osmMessage.value = '正在查周围建筑数据（Overpass）…';
    try {
      const est = await estimateOsmShading(lat.value, lng.value);
      if (!est) {
        osmStatus.value = 'error';
        osmMessage.value = '查询失败（网络问题），请稍后重试；已保留原来的遮挡设置。';
        return;
      }
      osmAngles.value = { ...est.angles };
      osmCoverage.value = est.coverage;
      osmStatus.value = 'done';
      const c = est.coverage;
      osmMessage.value =
        `OSM 估算完成：半径 ${c.radiusM} 米内 ${c.fetched} 栋建筑，南向 ${c.considered} 栋参与估算` +
        `（${c.withHeight} 栋有高度、${c.withLevels} 栋有层数、${c.assumed} 栋按 2 层默认）` +
        `——东南 ${est.angles.southeast.toFixed(1)}° / 正南 ${est.angles.south.toFixed(1)}° / 西南 ${est.angles.southwest.toFixed(1)}°。` +
        '树木不在数据里，如有大树遮挡请再填实测角。';
    } catch {
      osmStatus.value = 'error';
      osmMessage.value = '查询失败（网络问题），请稍后重试；已保留原来的遮挡设置。';
    }
  }

  function clearOsmShading() {
    osmAngles.value = undefined;
    osmCoverage.value = undefined;
    osmStatus.value = 'idle';
    osmMessage.value = '';
  }

  // 换了位置，旧的 OSM 遮挡角就失效了，必须清除，不能悄悄沿用。
  watch([lat, lng], () => {
    if (osmAngles.value !== undefined) clearOsmShading();
  });

  watch(
    listings,
    (v) => {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(v));
      } catch {
        /* 存储不可用时静默跳过 */
      }
    },
    { deep: true },
  );

  const input = computed<LocationInput>(() => {
    const angles: LocationInput['obstructionAngles'] = {};
    if (obstructionSouth.value !== '') angles.south = obstructionSouth.value;
    if (obstructionSoutheast.value !== '')
      angles.southeast = obstructionSoutheast.value;
    if (obstructionSouthwest.value !== '')
      angles.southwest = obstructionSouthwest.value;
    // 激光雷达：100 米内有实测点就自动挂上（角度只在通过可用性门槛时才挂；
    // 覆盖说明始终挂，供界面说明数据年份与滞后风险）。
    return withLidarAngles({
      label: label.value,
      lat: lat.value,
      lng: lng.value,
      obstruction: obstruction.value,
      obstructionAngles:
        Object.keys(angles).length > 0 ? angles : undefined,
      osmAngles: osmAngles.value,
      osmCoverage: osmCoverage.value,
      driveway: driveway.value,
    });
  });

  const score = computed(() => {
    if (!Number.isFinite(lat.value) || !Number.isFinite(lng.value)) return null;
    if (lat.value < -90 || lat.value > 90 || lng.value < -180 || lng.value > 180)
      return null;
    return scoreLocation(input.value, WINTER_YEAR);
  });

  const curve = computed(() =>
    monthlyCurve(lat.value, lng.value, WINTER_YEAR),
  );

  const sunTimes = computed(() => {
    const d = new Date(`${selectedDate.value}T00:00:00Z`);
    if (Number.isNaN(d.getTime())) return null;
    return getSunTimes(d, lat.value, lng.value);
  });

  const sunPath = computed(() => {
    const d = new Date(`${selectedDate.value}T00:00:00Z`);
    if (Number.isNaN(d.getTime())) return [];
    return sunPathForDate(d, lat.value, lng.value);
  });

  function applyPreset(p: Preset) {
    label.value = `${p.label} · 示例房源`;
    lat.value = p.lat;
    lng.value = p.lng;
  }

  function pickFromMap(pickedLat: number, pickedLng: number) {
    lat.value = Number(pickedLat.toFixed(5));
    lng.value = Number(pickedLng.toFixed(5));
    label.value = `地图落点 ${lat.value}, ${lng.value}`;
  }

  function addListing() {
    const s = score.value;
    if (!s) return;
    listings.value = [
      ...listings.value,
      {
        ...input.value,
        id: `${Date.now()}`,
        score: s,
        savedAt: Date.now(),
      },
    ];
  }

  function removeListing(id: string) {
    listings.value = listings.value.filter((l) => l.id !== id);
  }

  /** 把 5 套卡尔加里实测样本房源加入对比表（已按样本数据打分）。 */
  function loadSamples() {
    const now = Date.now();
    const samples: Listing[] = SAMPLE_LISTINGS.map((s, i) => {
      const input: LocationInput = withLidarAngles({
        label: s.label,
        lat: s.lat,
        lng: s.lng,
        obstruction: s.obstruction,
        driveway: s.driveway,
        osmAngles: s.osmAngles,
        osmCoverage: s.osmCoverage,
      });
      return {
        ...input,
        id: `sample-${i}-${now}`,
        score: scoreLocation(input, WINTER_YEAR),
        savedAt: now,
      };
    });
    listings.value = [...listings.value, ...samples];
  }

  const sortedListings = computed(() =>
    [...listings.value].sort(
      (a, b) => (b.score?.total ?? -1) - (a.score?.total ?? -1),
    ),
  );

  return {
    label,
    lat,
    lng,
    obstruction,
    obstructionSouth,
    obstructionSoutheast,
    obstructionSouthwest,
    driveway,
    selectedDate,
    listings,
    sortedListings,
    input,
    score,
    curve,
    sunTimes,
    sunPath,
    addressQuery,
    geocodeStatus,
    geocodeMessage,
    searchAddress,
    osmStatus,
    osmMessage,
    applyOsmShading,
    clearOsmShading,
    applyPreset,
    pickFromMap,
    addListing,
    removeListing,
    loadSamples,
  };
}
