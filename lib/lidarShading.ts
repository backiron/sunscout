// lib/lidarShading.ts — 用 NRCan HRDEM 1 米激光雷达（DSM/DTM）
// 得到的南向遮挡角，替代或补充 OSM 建筑高度估算。
//
// 数据链路（全部公开、免费、无需 key）：
//   NRCan HRDEM 拼接瓦片（STAC: datacube.services.geo.ca，
//   collections: hrdem-mosaic-1m）→ DSM/DTM COG 在公开 S3
//   （canelevation-dem.s3.ca-central-1.amazonaws.com，CORS 全开，
//   可用 HTTP Range 只拉需要的内部瓦片）。
//   提取脚本见 scripts/lidar-extract.mjs，产物为 data/lidar-shading.json。
//
// 方法（与 OSM 估算同款三扇区）：以房源点为观测点，眼高 = 地面高程
// （DTM）+ 1.5 米；向南向三扇区每 5° 一条射线、每 2 米采样
// （10–150 米），仰角 = atan((DSM - 眼高) / 距离)，每扇区取最大值。
// DSM - DTM > 1 米记为“有遮挡物（建筑或树木）”——激光雷达的价值
// 正在于此：它量的是真实表面高度，含树木，而 OSM 只有建筑轮廓。
//
// 诚实点——可用性门槛（isLidarUsable）：
//   激光雷达采集年份可能早于房屋建成年份（卡尔加里拼接瓦片的
//   采集项目是 2020 年，Wolf Willow / Yorkville 的房子是 2025–
//   2026 年建的）。此时 DSM 里还是空地，“没看到遮挡物”不等于
//   “没有遮挡”，不能当作“无遮挡”来用。
//   所以只有当激光雷达确实看到了够高（≥3 米）、够多（≥20 个采样点）
//   的遮挡物时，才用它的角度；否则保留 OSM/程度估算，
//   并在结果里明说激光雷达可能滞后。见 score.ts 的估算说明。
//   各扇区取激光雷达与 OSM 的最大值——谁看到更高的遮挡就信谁，
//   两边互补，不互相覆盖。
//
// 注意：本模块只用公开数据源与公开方法
// （NRCan 1 米激光雷达、ECCC 气候数据、ERA5-Land、OSM）。

import { distanceMeters } from './osmShading';
import type { LidarCoverage } from './types';
import lidarDatasetJson from '../data/lidar-shading.json';

export interface LidarSectorAngles {
  southeast: number;
  south: number;
  southwest: number;
}

export interface LidarBlocker {
  angle: number;
  distanceM: number;
  objectHeightM: number;
  topElevM: number;
}

export interface LidarEntry {
  label: string;
  city: string;
  lat: number;
  lng: number;
  groundElevM: number;
  angles: LidarSectorAngles;
  blockers: {
    southeast: LidarBlocker | null;
    south: LidarBlocker | null;
    southwest: LidarBlocker | null;
  };
  diagnostics: {
    samplesTotal: number;
    samplesValid: number;
    samplesWithObject: number;
    maxObjectHeightM: number;
  };
}

export interface LidarDataset {
  generatedAt: string;
  method: string;
  crs: string;
  resolutionM: number;
  eyeHeightM: number;
  radiusM: number;
  minDistanceM: number;
  rayStepDeg: number;
  sampleStepM: number;
  tiles: Record<string, { id: string; datetime: string | null; dsmUrl: string; dtmUrl: string }>;
  acquisition: Record<string, { project: string; year: number }>;
  entries: LidarEntry[];
}

export const LIDAR_DATASET = lidarDatasetJson as unknown as LidarDataset;

/** 激光雷达“确实看到遮挡物”的门槛（见文件头诚实点）。 */
export const LIDAR_MIN_OBJECT_HEIGHT_M = 3;
export const LIDAR_MIN_OBJECT_SAMPLES = 20;
/** 查找附近实测点时，允许的最远距离（米）——样本坐标本身是街道级
    近似，超过 100 米就不宜再借用该点的角度。 */
export const LIDAR_LOOKUP_MAX_DISTANCE_M = 100;

export function isLidarUsable(entry: LidarEntry): boolean {
  return (
    entry.diagnostics.maxObjectHeightM >= LIDAR_MIN_OBJECT_HEIGHT_M &&
    entry.diagnostics.samplesWithObject >= LIDAR_MIN_OBJECT_SAMPLES
  );
}

/** 观测点到某表面点的仰角（度）；表面不高于眼睛时为 0。 */
export function angleToTop(
  distanceM: number,
  topElevM: number,
  eyeElevM: number,
): number {
  if (distanceM <= 0) return 0;
  const rise = topElevM - eyeElevM;
  if (rise <= 0) return 0;
  return (Math.atan(rise / distanceM) * 180) / Math.PI;
}

export interface HeightSample {
  /** 到观测点的水平距离（米） */
  distanceM: number;
  /** 方位角（度，正北 0° 顺时针） */
  bearingDeg: number;
  /** 该点表面高程（米，DSM 值） */
  topElevM: number;
  /** 该点遮挡物高出地面的高度（米，DSM - DTM） */
  objectHeightM: number;
}

export interface LidarSectorEstimate {
  angles: LidarSectorAngles;
  blockers: {
    southeast: LidarBlocker | null;
    south: LidarBlocker | null;
    southwest: LidarBlocker | null;
  };
}

const SECTORS = [
  { key: 'southeast' as const, from: 112.5, to: 157.5 },
  { key: 'south' as const, from: 157.5, to: 202.5 },
  { key: 'southwest' as const, from: 202.5, to: 247.5 },
];

/**
 * 由沿射线采到的表面高度算三扇区最大遮挡角（纯函数，供测试与
 * 提取脚本复用）。10 米内不采样，避开观测点自身屋顶/落点像素。
 */
export function sectorAnglesFromHeightSamples(
  samples: HeightSample[],
  eyeElevM: number,
  minDistanceM: number = 10,
): LidarSectorEstimate {
  const angles: LidarSectorAngles = { southeast: 0, south: 0, southwest: 0 };
  const blockers: LidarSectorEstimate['blockers'] = {
    southeast: null,
    south: null,
    southwest: null,
  };
  for (const s of samples) {
    if (s.distanceM < minDistanceM) continue;
    const sector = SECTORS.find(
      (x) => s.bearingDeg >= x.from && s.bearingDeg < x.to,
    );
    if (!sector) continue;
    const angle = angleToTop(s.distanceM, s.topElevM, eyeElevM);
    if (angle > angles[sector.key]) {
      angles[sector.key] = angle;
      blockers[sector.key] = {
        angle: Math.round(angle * 10) / 10,
        distanceM: s.distanceM,
        objectHeightM: Math.round(s.objectHeightM * 10) / 10,
        topElevM: Math.round(s.topElevM * 10) / 10,
      };
    }
  }
  return {
    angles: {
      southeast: Math.round(angles.southeast * 10) / 10,
      south: Math.round(angles.south * 10) / 10,
      southwest: Math.round(angles.southwest * 10) / 10,
    },
    blockers,
  };
}

export type MergedSectorSource = 'lidar' | 'osm';

export interface MergedSector {
  angle: number;
  source: MergedSectorSource;
}

/**
 * 各扇区取激光雷达与 OSM 的最大值（谁看到更高的遮挡就信谁）。
 * 两边都没有该扇区时返回 null（调用方再退回程度默认值）。
 */
export function mergeSectorAngles(
  lidar: Partial<LidarSectorAngles> | undefined,
  osm: Partial<LidarSectorAngles> | undefined,
): Record<keyof LidarSectorAngles, MergedSector | null> {
  const out: Record<keyof LidarSectorAngles, MergedSector | null> = {
    southeast: null,
    south: null,
    southwest: null,
  };
  for (const key of Object.keys(out) as Array<keyof LidarSectorAngles>) {
    const l = lidar?.[key];
    const o = osm?.[key];
    if (l !== undefined && o !== undefined) {
      out[key] =
        l >= o ? { angle: l, source: 'lidar' } : { angle: o, source: 'osm' };
    } else if (l !== undefined) {
      out[key] = { angle: l, source: 'lidar' };
    } else if (o !== undefined) {
      out[key] = { angle: o, source: 'osm' };
    }
  }
  return out;
}

/** 在内置数据集中找离指定点最近的激光雷达实测点（超过阈值返回 null）。 */
export function findLidarEntry(
  lat: number,
  lng: number,
  dataset: LidarDataset = LIDAR_DATASET,
  maxDistanceM: number = LIDAR_LOOKUP_MAX_DISTANCE_M,
): { entry: LidarEntry; distanceM: number } | null {
  let best: { entry: LidarEntry; distanceM: number } | null = null;
  for (const entry of dataset.entries) {
    const d = distanceMeters(lat, lng, entry.lat, entry.lng);
    if (d <= maxDistanceM && (best === null || d < best.distanceM)) {
      best = { entry, distanceM: d };
    }
  }
  return best;
}

/** 由实测点生成 LocationInput 用的覆盖说明（含可用性门槛结果）。 */
export function lidarCoverageFor(
  entry: LidarEntry,
  dataset: LidarDataset = LIDAR_DATASET,
): LidarCoverage {
  const acq = dataset.acquisition[entry.city] ?? { project: '', year: 0 };
  const tile = dataset.tiles[entry.city];
  return {
    tile: tile?.id ?? '',
    mosaicDate: tile?.datetime ? tile.datetime.slice(0, 10) : '',
    acquisitionYear: acq.year,
    acquisitionProject: acq.project,
    resolutionM: dataset.resolutionM,
    radiusM: dataset.radiusM,
    samplesWithObject: entry.diagnostics.samplesWithObject,
    samplesTotal: entry.diagnostics.samplesTotal,
    maxObjectHeightM: entry.diagnostics.maxObjectHeightM,
    usable: isLidarUsable(entry),
    source: 'lidar',
  };
}

/**
 * 给一个 LocationInput 挂上附近的激光雷达数据（100 米内有实测点才挂）。
 * 覆盖说明始终挂上（供界面说明数据年份与滞后风险）；角度只在通过
 * 可用性门槛时才挂——“没看到”不能当作“无遮挡”。
 */
export function withLidarAngles<T extends import('./types').LocationInput>(
  input: T,
): T {
  const found = findLidarEntry(input.lat, input.lng);
  if (!found) return input;
  return {
    ...input,
    lidarCoverage: lidarCoverageFor(found.entry),
    ...(isLidarUsable(found.entry)
      ? { lidarAngles: { ...found.entry.angles } }
      : {}),
  };
}
