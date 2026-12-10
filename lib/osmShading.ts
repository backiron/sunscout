// lib/osmShading.ts — 用 OpenStreetMap 建筑数据估算南向遮挡角（最小可用版）。
//
// 数据来源：Overpass API（公开实例），查指定点周围半径内的建筑轮廓。
// 高度估算优先级：`height` 标签 > `building:levels` × 3.0 米/层 >
// 默认 6.0 米（郊区常见 2 层独立屋），默认项在结果里明标为“假设”。
//
// 诚实点（2026-12-09 实测，Wolf Willow 新社区）：
// - 150 米内 21 栋建筑里 0 栋有 height 标签，12 栋有层数，9 栋只有轮廓；
// - 新社区常出现“有轮廓无高度”的情况，估算只能按默认层高补，
//   所以 OSM 估算永远标为估算，且界面显示数据覆盖情况；
// - 建筑用中心点距离算仰角（轮廓多边形本身不参与），是近似值。
// - 树木、电线杆等不在 OSM 建筑数据里，仍需用户自报或实测补。

import { getCached, setCached } from './cache';
import { SOUTH_SECTORS } from './score';

import type { OsmCoverage } from './types';

export interface OsmBuilding {
  id: number;
  lat: number;
  lng: number;
  tags: Record<string, string>;
}

export type HeightSource = 'height' | 'levels' | 'default';

/** 每层高度（米），用于 `building:levels` 换算。 */
export const METERS_PER_LEVEL = 3.0;
/** 无高度/层数时的默认建筑高度（米）：郊区 2 层独立屋。 */
export const DEFAULT_BUILDING_HEIGHT_M = 6.0;
/** 默认查询半径（米）。 */
export const DEFAULT_RADIUS_M = 150;

export interface HeightEstimate {
  heightM: number;
  source: HeightSource;
  /** 层数（有 `building:levels` 时） */
  levels?: number;
}

/** 由 OSM 标签估算建筑高度。 */
export function estimateBuildingHeightMeters(
  tags: Record<string, string>,
): HeightEstimate {
  const rawHeight = tags.height;
  if (rawHeight !== undefined) {
    const h = parseFloat(rawHeight);
    if (Number.isFinite(h) && h > 0 && h < 500) {
      return { heightM: h, source: 'height' };
    }
  }
  const rawLevels = tags['building:levels'];
  if (rawLevels !== undefined) {
    const levels = parseFloat(rawLevels);
    if (Number.isFinite(levels) && levels > 0 && levels < 200) {
      return {
        heightM: levels * METERS_PER_LEVEL,
        source: 'levels',
        levels,
      };
    }
  }
  return { heightM: DEFAULT_BUILDING_HEIGHT_M, source: 'default' };
}

const EARTH_R = 6371000;

export function distanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const p1 = (lat1 * Math.PI) / 180;
  const p2 = (lat2 * Math.PI) / 180;
  const dp = ((lat2 - lat1) * Math.PI) / 180;
  const dl = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * EARTH_R * Math.asin(Math.sqrt(a));
}

/** 初始方位角（度）：正北 0° 顺时针。 */
export function bearingDeg(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const p1 = (lat1 * Math.PI) / 180;
  const p2 = (lat2 * Math.PI) / 180;
  const dl = ((lng2 - lng1) * Math.PI) / 180;
  const y = Math.sin(dl) * Math.cos(p2);
  const x =
    Math.cos(p1) * Math.sin(p2) -
    Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

export interface SectorBlocker {
  /** 该扇区最大遮挡角（度） */
  angle: number;
  /** 造成该遮挡的建筑距离（米） */
  distanceM: number;
  /** 估算高度（米） */
  heightM: number;
  /** 高度来源 */
  heightSource: HeightSource;
  /** OSM 建筑 id */
  osmId: number;
}

export interface OsmShadingCoverage extends OsmCoverage {}

export interface OsmShadingEstimate {
  /** 三扇区最大遮挡角（度） */
  angles: { southeast: number; south: number; southwest: number };
  /** 每扇区造成最大遮挡的建筑（无遮挡时为 null） */
  blockers: {
    southeast: SectorBlocker | null;
    south: SectorBlocker | null;
    southwest: SectorBlocker | null;
  };
  coverage: OsmShadingCoverage;
}

const SECTOR_KEYS = ['southeast', 'south', 'southwest'] as const;

/**
 * 由建筑列表算三扇区最大遮挡角。建筑中心点距离 < 5 米的跳过
 * （基本是落点所在的自家建筑）。角度 = atan(高度 / 距离)。
 */
export function sectorAnglesFromBuildings(
  lat: number,
  lng: number,
  buildings: OsmBuilding[],
  radiusM: number = DEFAULT_RADIUS_M,
): OsmShadingEstimate {
  const angles = { southeast: 0, south: 0, southwest: 0 };
  const blockers: OsmShadingEstimate['blockers'] = {
    southeast: null,
    south: null,
    southwest: null,
  };
  const coverage: OsmShadingCoverage = {
    fetched: buildings.length,
    considered: 0,
    withHeight: 0,
    withLevels: 0,
    assumed: 0,
    radiusM,
  };

  for (const b of buildings) {
    const dist = distanceMeters(lat, lng, b.lat, b.lng);
    if (dist < 5 || dist > radiusM) continue;
    const bearing = bearingDeg(lat, lng, b.lat, b.lng);
    const sector = SOUTH_SECTORS.find(
      (s) => bearing >= s.from && bearing < s.to,
    );
    if (!sector) continue;
    const key = sector.key;
    const est = estimateBuildingHeightMeters(b.tags);
    const angle = (Math.atan(est.heightM / dist) * 180) / Math.PI;
    coverage.considered += 1;
    if (est.source === 'height') coverage.withHeight += 1;
    else if (est.source === 'levels') coverage.withLevels += 1;
    else coverage.assumed += 1;
    if (angle > angles[key]) {
      angles[key] = angle;
      blockers[key] = {
        angle,
        distanceM: dist,
        heightM: est.heightM,
        heightSource: est.source,
        osmId: b.id,
      };
    }
  }

  return { angles, blockers, coverage };
}

// ---- Overpass 查询（带缓存与节流；公开实例，礼貌使用） ----

const CACHE_PREFIX = 'sunscout-osm-v1:';
const CACHE_TTL_DAYS = 30;
const MIN_INTERVAL_MS = 1000;

let lastRequestAt = 0;
let queue: Promise<unknown> = Promise.resolve();

export function buildOverpassUrl(
  lat: number,
  lng: number,
  radiusM: number,
): string {
  const query = `[out:json][timeout:25];way["building"](around:${radiusM},${lat},${lng});out tags center;`;
  return `https://overpass-api.de/api/interpreter?data=${encodeURIComponent(query)}`;
}

export function parseOverpassResponse(json: unknown): OsmBuilding[] {
  if (typeof json !== 'object' || json === null) return [];
  const elements = (json as Record<string, unknown>).elements;
  if (!Array.isArray(elements)) return [];
  const out: OsmBuilding[] = [];
  for (const el of elements) {
    const e = el as Record<string, unknown>;
    const center = e.center as Record<string, unknown> | undefined;
    if (!center) continue;
    const lat = Number(center.lat);
    const lng = Number(center.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    out.push({
      id: Number(e.id) || 0,
      lat,
      lng,
      tags: (e.tags as Record<string, string>) ?? {},
    });
  }
  return out;
}

/**
 * 查指定点周围建筑（Overpass 公开实例）。失败返回 null（调用方保留旧值）。
 * `minIntervalMs` / `fetchFn` 仅供测试注入。
 */
export async function fetchOsmBuildings(
  lat: number,
  lng: number,
  radiusM: number = DEFAULT_RADIUS_M,
  opts: { minIntervalMs?: number; fetchFn?: typeof fetch } = {},
): Promise<OsmBuilding[] | null> {
  const minInterval = opts.minIntervalMs ?? MIN_INTERVAL_MS;
  const doFetch = opts.fetchFn ?? globalThis.fetch;
  const run = queue.then(async () => {
    const cacheKey = `${CACHE_PREFIX}${lat.toFixed(4)},${lng.toFixed(4)},r${radiusM}`;
    const cached = getCached<OsmBuilding[]>(cacheKey, CACHE_TTL_DAYS);
    if (cached) return cached;

    const now = Date.now();
    const wait = lastRequestAt + minInterval - now;
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastRequestAt = Date.now();

    const headers: Record<string, string> =
      typeof window === 'undefined'
        ? { 'User-Agent': 'SunScout/1.0 (https://github.com/backiron)' }
        : {};
    const res = await doFetch(buildOverpassUrl(lat, lng, radiusM), {
      headers,
    });
    if (!res.ok) return null;
    const json: unknown = await res.json();
    const buildings = parseOverpassResponse(json);
    setCached(cacheKey, buildings);
    return buildings;
  });
  queue = run.catch(() => undefined);
  return run;
}

/** 一步到位：取建筑 → 算三扇区遮挡角。失败返回 null。 */
export async function estimateOsmShading(
  lat: number,
  lng: number,
  radiusM: number = DEFAULT_RADIUS_M,
  opts: { minIntervalMs?: number; fetchFn?: typeof fetch } = {},
): Promise<OsmShadingEstimate | null> {
  const buildings = await fetchOsmBuildings(lat, lng, radiusM, opts);
  if (buildings === null) return null;
  return sectorAnglesFromBuildings(lat, lng, buildings, radiusM);
}
