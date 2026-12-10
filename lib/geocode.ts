// lib/geocode.ts — Nominatim（OpenStreetMap）地理编码，免费、无 key。
//
// 用量政策（https://operations.osmfoundation.org/policies/nominatim/）：
// - 最多 1 请求/秒：本模块用队列保证请求间隔 ≥ 1100ms；
// - 必须提供可识别的 User-Agent / Referer：浏览器里 fetch 会自动带上
//   浏览器 UA 与来源 Referer；Node 环境（测试/脚本）显式设置 UA；
// - 结果本地缓存 30 天，避免重复请求。
//
// 诚实点：卡尔加里新社区的门牌号常不在 OSM 里，返回结果可能是街道级
// （街道中点附近）或社区级（大致位置），matchQuality 会明标。

import { getCached, setCached } from './cache';

export type GeocodeQuality = 'house' | 'street' | 'area';

export interface GeocodeResult {
  lat: number;
  lng: number;
  /** Nominatim 返回的显示名 */
  displayName: string;
  /** 匹配精度：门牌号级 / 街道级 / 社区级 */
  quality: GeocodeQuality;
  /** OSM 对象类型，如 way / node / relation */
  osmType?: string;
  /** 原始 addresstype，如 house_number / residential / suburb */
  addressType?: string;
}

export const NOMINATIM_USER_AGENT =
  'SunScout/1.0 (https://github.com/backiron)';

const CACHE_PREFIX = 'sunscout-geocode-v1:';
const CACHE_TTL_DAYS = 30;
/** Nominatim 政策上限 1 请求/秒，留 100ms 余量。 */
export const MIN_INTERVAL_MS = 1100;

const HOUSE_TYPES = new Set([
  'house_number',
  'building',
  'place',
  'amenity',
  'shop',
  'office',
]);

function qualityFor(addressType?: string): GeocodeQuality {
  if (!addressType) return 'area';
  if (HOUSE_TYPES.has(addressType)) return 'house';
  if (
    addressType === 'road' ||
    addressType === 'residential' ||
    addressType === 'tertiary' ||
    addressType === 'unclassified' ||
    addressType === 'pedestrian' ||
    addressType === 'living_street'
  )
    return 'street';
  return 'area';
}

export const QUALITY_LABELS: Record<GeocodeQuality, string> = {
  house: 'Street-number level',
  street: 'Street level (near the street)',
  area: 'Community level (approximate location)',
};

export function buildSearchUrl(query: string): string {
  const params = new URLSearchParams({
    format: 'jsonv2',
    q: query,
    limit: '1',
    addressdetails: '1',
    // 应用面向加拿大冬季城市，限定加拿大可提高匹配质量。
    countrycodes: 'ca',
    'accept-language': 'en',
  });
  return `https://nominatim.openstreetmap.org/search?${params.toString()}`;
}

export function parseGeocodeResponse(
  json: unknown,
): GeocodeResult | null {
  if (!Array.isArray(json) || json.length === 0) return null;
  const first = json[0] as Record<string, unknown>;
  const lat = Number(first.lat);
  const lng = Number(first.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return {
    lat,
    lng,
    displayName: String(first.display_name ?? ''),
    quality: qualityFor(
      typeof first.addresstype === 'string' ? first.addresstype : undefined,
    ),
    osmType:
      typeof first.osm_type === 'string' ? first.osm_type : undefined,
    addressType:
      typeof first.addresstype === 'string' ? first.addresstype : undefined,
  };
}

// ---- 请求队列：保证 ≥ MIN_INTERVAL_MS 间隔（可注入更小间隔供测试） ----

let lastRequestAt = 0;
let queue: Promise<unknown> = Promise.resolve();

function fetchImpl(): typeof fetch {
  return globalThis.fetch;
}

function requestHeaders(): Record<string, string> {
  // 浏览器禁止脚本设置 User-Agent（forbidden header），fetch 会自动带
  // 浏览器 UA 与 Referer；只在非浏览器环境显式设置。
  if (typeof window === 'undefined') {
    return { 'User-Agent': NOMINATIM_USER_AGENT };
  }
  return {};
}

/**
 * 地址 → 经纬度。空查询返回 null；查不到返回 null。
 * `minIntervalMs` 仅供测试注入，生产用默认 1100ms。
 * `fetchFn` 仅供测试注入，默认用 globalThis.fetch。
 */
export async function geocodeAddress(
  query: string,
  opts: {
    minIntervalMs?: number;
    fetchFn?: typeof fetch;
  } = {},
): Promise<GeocodeResult | null> {
  const q = query.trim();
  if (!q) return null;
  const minInterval = opts.minIntervalMs ?? MIN_INTERVAL_MS;
  const doFetch = opts.fetchFn ?? fetchImpl();

  const run = queue.then(async () => {
    const cacheKey = `${CACHE_PREFIX}${q.toLowerCase()}`;
    const cached = getCached<GeocodeResult>(cacheKey, CACHE_TTL_DAYS);
    if (cached) return cached;

    const now = Date.now();
    const wait = lastRequestAt + minInterval - now;
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastRequestAt = Date.now();

    const res = await doFetch(buildSearchUrl(q), {
      headers: requestHeaders(),
    });
    if (!res.ok) return null;
    const json: unknown = await res.json();
    const result = parseGeocodeResponse(json);
    if (result) setCached(cacheKey, result);
    return result;
  });
  // 队列不断链：失败也继续接受下一个请求。
  queue = run.catch(() => undefined);
  return run;
}
