// lib/score.ts
// SunScout 冬季日照评分模型 v1。
//
// 诚实前提：太阳位置是确定性天文计算（精度 < 1 分钟）；遮挡是估算，
// 除非用户实测了各地平线遮挡角。所有估算输入都在结果里明标。
// 车道结冰风险是代理指标（朝向 → 冬季受日照程度），不是实测结冰数据。
//
// 总分 = 0.40 × 日照时长分 + 0.30 × 南向得热分
//      + 0.20 × 遮挡分 + 0.10 × 车道分（0–100）

import { getMonthStats, getSolarPosition, getSunTimes } from './solar';
import { mergeSectorAngles } from './lidarShading';
import {
  OBSTRUCTION_ANGLES,
  type DrivewayOrientation,
  type LocationInput,
  type MonthlyPoint,
  type ScoreResult,
} from './types';

const clamp = (v: number, lo: number, hi: number): number =>
  Math.min(hi, Math.max(lo, v));

/** 车道朝向 → 结冰风险代理分（朝南的车道冬天晒得到太阳，冰化得快）。 */
export const DRIVEWAY_SCORES: Record<DrivewayOrientation, number> = {
  S: 100,
  SE: 90,
  SW: 90,
  E: 60,
  W: 60,
  NE: 40,
  NW: 40,
  N: 25,
};

export const SOUTH_SECTORS = [
  { from: 112.5, to: 157.5, key: 'southeast' as const },
  { from: 157.5, to: 202.5, key: 'south' as const },
  { from: 202.5, to: 247.5, key: 'southwest' as const },
];

/** 某方位角方向的地平线遮挡角（度）。
 * 优先级：用户实测 > 激光雷达/OSM 各扇区最大值 > 程度默认值。
 * 激光雷达与 OSM 互补：谁在该扇区看到更高的遮挡就信谁——
 * 激光雷达量的是真实表面高度（含树木），但采集年份可能早于房屋
 * 建成年份；OSM 有最新建筑轮廓，但高度常是假设。 */
export function obstructionAngleForAzimuth(
  azimuth: number,
  input: LocationInput,
): number {
  const sector = SOUTH_SECTORS.find(
    (s) => azimuth >= s.from && azimuth < s.to,
  );
  if (sector) {
    const measured = input.obstructionAngles?.[sector.key];
    if (measured !== undefined) return measured;
    const merged = mergeSectorAngles(input.lidarAngles, input.osmAngles);
    const m = merged[sector.key];
    if (m) return m.angle;
  }
  return OBSTRUCTION_ANGLES[input.obstruction];
}

/** 该房源遮挡角的整体来源：实测 / 激光雷达 / OSM / 两者合并 / 程度估算。 */
export function obstructionSource(
  input: LocationInput,
): 'measured' | 'lidar' | 'osm' | 'combined' | 'level' {
  const a = input.obstructionAngles;
  const allMeasured =
    a &&
    a.south !== undefined &&
    a.southeast !== undefined &&
    a.southwest !== undefined;
  if (allMeasured) return 'measured';
  const hasLidar =
    input.lidarAngles &&
    (input.lidarAngles.south !== undefined ||
      input.lidarAngles.southeast !== undefined ||
      input.lidarAngles.southwest !== undefined);
  const o = input.osmAngles;
  const hasOsm =
    o &&
    (o.south !== undefined ||
      o.southeast !== undefined ||
      o.southwest !== undefined);
  if (hasLidar && hasOsm) return 'combined';
  if (hasLidar) return 'lidar';
  if (hasOsm) return 'osm';
  return 'level';
}

/** 三扇区平均遮挡角（度），供解释文字使用。 */
export function avgObstructionAngle(input: LocationInput): number {
  const angles = SOUTH_SECTORS.map((s) =>
    obstructionAngleForAzimuth((s.from + s.to) / 2, input),
  );
  return angles.reduce((a, b) => a + b, 0) / angles.length;
}

/**
 * 南向得热分：冬季白天里，太阳处于南向天空（方位角 135°–225°）
 * 且高于遮挡角的时间占比，按太阳高度加权（高度越高，能量越大）。
 * 采样：12 月 1 日–2 月 28 日每 3 天，白天每 15 分钟。
 */
export function southExposureScore(
  input: LocationInput,
  year: number,
): number {
  let weightedTotal = 0;
  let weightedSouth = 0;
  const winter = [
    { month: 11, days: 31 },
    { month: 0, days: 31 },
    { month: 1, days: 28 },
  ];
  for (const { month, days } of winter) {
    const y = month === 11 ? year - 1 : year;
    for (let d = 1; d <= days; d += 3) {
      const date = new Date(Date.UTC(y, month, d));
      const times = getSunTimes(date, input.lat, input.lng);
      if (!times.sunrise || !times.sunset) continue;
      for (
        let t = times.sunrise.getTime();
        t <= times.sunset.getTime();
        t += 15 * 60000
      ) {
        const pos = getSolarPosition(new Date(t), input.lat, input.lng);
        if (pos.altitude <= 0) continue;
        const blocked =
          pos.altitude <= obstructionAngleForAzimuth(pos.azimuth, input);
        const w = Math.sin((pos.altitude * Math.PI) / 180);
        if (blocked) continue;
        weightedTotal += w;
        if (pos.azimuth >= 135 && pos.azimuth <= 225) weightedSouth += w;
      }
    }
  }
  if (weightedTotal <= 0) return 0;
  return clamp((weightedSouth / weightedTotal) * 100, 0, 100);
}

/** 遮挡分：南向三扇区的平均遮挡角越大，分越低。冬季太阳正午高度在卡尔加里约 15°，25° 以上的南向遮挡基本挡掉全部冬季直射阳光。 */
export function shadingScore(input: LocationInput): number {
  const angles = SOUTH_SECTORS.map((s) =>
    obstructionAngleForAzimuth((s.from + s.to) / 2, input),
  );
  const avg = angles.reduce((a, b) => a + b, 0) / angles.length;
  return clamp(100 - (avg / 25) * 100, 0, 100);
}

export function gradeFor(total: number): ScoreResult['grade'] {
  if (total >= 80) return 'Excellent';
  if (total >= 60) return 'Good';
  if (total >= 40) return 'Fair';
  return 'Poor';
}

/** 冬季日照总分 v1。year：冬季所属年份（12 月用 year-1，1–2 月用 year）。 */
export function scoreLocation(
  input: LocationInput,
  year: number,
): ScoreResult {
  const dec = getMonthStats(input.lat, input.lng, year - 1, 11);
  const jan = getMonthStats(input.lat, input.lng, year, 0);
  const feb = getMonthStats(input.lat, input.lng, year, 1);
  const avgDaylightMin =
    (dec.avgDaylightMinutes + jan.avgDaylightMinutes + feb.avgDaylightMinutes) /
    3;
  const avgDaylightHours = avgDaylightMin / 60;
  const avgNoonAlt =
    (dec.avgNoonAltitude + jan.avgNoonAltitude + feb.avgNoonAltitude) / 3;

  const daylight = clamp((avgDaylightHours / 12) * 100, 0, 100);
  const south = southExposureScore(input, year);
  const shading = shadingScore(input);
  const driveway = DRIVEWAY_SCORES[input.driveway];

  const total = Math.round(
    0.4 * daylight + 0.3 * south + 0.2 * shading + 0.1 * driveway,
  );

  const src = obstructionSource(input);
  const measured = src === 'measured';
  const estimatedFlags: string[] = [];
  if (measured) {
    // 实测：遮挡项不标估算
  } else {
    if ((src === 'lidar' || src === 'combined') && input.lidarCoverage) {
      const lc = input.lidarCoverage;
      estimatedFlags.push(
        `Shading angles from lidar measurements (NRCan HRDEM 1 m DSM/DTM, surveyed ${lc.acquisitionYear}, ${lc.samplesWithObject}/${lc.samplesTotal} sample points within ${lc.radiusM} m have an obstruction, tallest ${lc.maxObjectHeightM} m; includes trees)${src === 'combined' ? ', per-sector maximum with OSM' : ''}`,
      );
    }
    if ((src === 'osm' || src === 'combined') && input.osmCoverage) {
      const c = input.osmCoverage;
      estimatedFlags.push(
        `Shading angles estimated from OSM building data (${c.fetched} buildings within ${c.radiusM} m, ${c.considered} to the south used in the estimate: ${c.withHeight} with height, ${c.withLevels} with floor count, ${c.assumed} assumed 2 storeys; trees are not in the data)`,
      );
    }
    if (src === 'level') {
      estimatedFlags.push('Shading level is a self-reported estimate, not measured');
    }
    // 激光雷达在附近，但没看到够高的遮挡物：不能当作“无遮挡”——
    // 数据可能比房屋还老，已退回 OSM/程度估算，这里只作说明。
    const lc = input.lidarCoverage;
    if (lc && !lc.usable && src !== 'lidar' && src !== 'combined') {
      estimatedFlags.push(
        `Lidar (surveyed ${lc.acquisitionYear}) saw no obstruction taller than 3 m here; if the house was built after ${lc.acquisitionYear}, this data may be out of date, so the estimate uses ${src === 'osm' ? 'OSM' : 'the level'} instead — "not seen" was not treated as "no shading"`,
      );
    }
  }
  estimatedFlags.push('Driveway ice risk is an orientation proxy, not measured');

  return {
    total,
    grade: gradeFor(total),
    components: {
      daylight: {
        value: Math.round(daylight),
        weight: 0.4,
        note: `Dec–Feb average daylight ${avgDaylightHours.toFixed(1)} hours`,
        estimated: false,
      },
      south: {
        value: Math.round(south),
        weight: 0.3,
        note: 'Weighted share of effective winter daylight with the sun in the southern sky',
        estimated: !measured,
      },
      shading: {
        value: Math.round(shading),
        weight: 0.2,
        note:
          src === 'measured'
            ? 'Calculated from measured southern shading angles'
            : src === 'lidar'
              ? 'Calculated from lidar-measured shading angles'
              : src === 'combined'
                ? 'Calculated from the per-sector maximum of lidar and OSM'
                : src === 'osm'
                  ? 'Estimated from OSM building data'
                  : 'Estimated from self-reported shading level',
        estimated: !measured,
      },
      driveway: {
        value: driveway,
        weight: 0.1,
        note: 'Orientation proxy for winter sun on the driveway',
        estimated: true,
      },
    },
    avgWinterDaylightHours: avgDaylightHours,
    avgWinterNoonAltitude: avgNoonAlt,
    estimatedFlags,
  };
}

/** “如果改了 X，分数会变成多少”——换房选房时最直接的参考。 */
export interface WhatIfOption {
  /** 改动描述，如“南向无遮挡” */
  change: string;
  /** 改动后的总分 */
  newTotal: number;
  /** 相对当前总分的提升 */
  gain: number;
}

export function whatIfImprovements(
  input: LocationInput,
  year: number,
  currentTotal: number,
): WhatIfOption[] {
  const variants: Array<{ change: string; variant: LocationInput }> = [
    {
      change: 'No southern shading',
      variant: {
        ...input,
        obstruction: 'none',
        obstructionAngles: undefined,
        osmAngles: undefined,
        osmCoverage: undefined,
        lidarAngles: undefined,
        lidarCoverage: undefined,
      },
    },
    {
      change: 'South-facing driveway',
      variant: { ...input, driveway: 'S' },
    },
    {
      change: 'No southern shading + south-facing driveway',
      variant: {
        ...input,
        obstruction: 'none',
        obstructionAngles: undefined,
        osmAngles: undefined,
        osmCoverage: undefined,
        lidarAngles: undefined,
        lidarCoverage: undefined,
        driveway: 'S',
      },
    },
  ];
  const out: WhatIfOption[] = [];
  for (const { change, variant } of variants) {
    const total = scoreLocation(variant, year).total;
    const gain = total - currentTotal;
    if (gain > 0) out.push({ change, newTotal: total, gain });
  }
  return out.sort((a, b) => b.gain - a.gain);
}

const DRIVEWAY_EXPLAIN: Record<DrivewayOrientation, string> = {
  S: 'South-facing driveway — gets winter sun, snow and ice melt fast.',
  SE: 'Southeast-facing driveway — catches morning sun, ice melts fairly fast.',
  SW: 'Southwest-facing driveway — catches afternoon sun, ice melts fairly fast.',
  E: 'East-facing driveway — morning sun only, none in the afternoon.',
  W: 'West-facing driveway — afternoon sun only, slow to thaw in the morning.',
  NE: 'Northeast-facing driveway — gets almost no sun in winter.',
  NW: 'Northwest-facing driveway — gets almost no sun in winter.',
  N: 'North-facing driveway — gets almost no winter sun; snow and ice melt slowest.',
};

/** 每项分数“为什么是这个数”——给用户的白话解释。 */
export function explainScore(
  input: LocationInput,
  result: ScoreResult,
): Array<{ key: keyof ScoreResult['components']; text: string }> {
  const avgAngle = avgObstructionAngle(input);
  const src = obstructionSource(input);
  const shadingText =
    src === 'measured'
      ? `Measured average southern shading angle ${avgAngle.toFixed(1)}° (winter sun peaks around ${result.avgWinterNoonAltitude.toFixed(0)}° at noon; the higher the angle, the more sun is blocked).`
      : src === 'lidar'
        ? `Lidar-measured average southern shading angle ${avgAngle.toFixed(1)}° (surveyed ${input.lidarCoverage?.acquisitionYear ?? ''}, includes trees; homes built after that year are not in the data).`
        : src === 'combined'
          ? `Lidar and OSM take the per-sector maximum; average southern shading angle ${avgAngle.toFixed(1)}° (lidar surveyed ${input.lidarCoverage?.acquisitionYear ?? ''}, includes trees).`
          : src === 'osm'
            ? `OSM building data estimates the average southern shading angle at ${avgAngle.toFixed(1)}° (estimate; trees are not in the data).`
            : `Estimated from the self-reported shading level, about ${avgAngle.toFixed(0)}° average southern shading angle.`;
  return [
    {
      key: 'daylight',
      text: `Average winter daylight ${result.avgWinterDaylightHours.toFixed(1)} hours — set by latitude ${input.lat.toFixed(1)}°, barely changes if you move within the same city.`,
    },
    {
      key: 'south',
      text:
        result.components.south.value >= 70
          ? `South-facing effective sun is ${result.components.south.value}% — winter sun reaches south-facing rooms most of the time.`
          : `South-facing effective sun is only ${result.components.south.value}% — when the sun is low, southern shading blocks a good share of it.`,
    },
    { key: 'shading', text: shadingText },
    { key: 'driveway', text: DRIVEWAY_EXPLAIN[input.driveway] },
  ];
}

/** 11 月–3 月逐月曲线数据（白昼时长 + 正午高度角）。 */
export function monthlyCurve(
  lat: number,
  lng: number,
  year: number,
): MonthlyPoint[] {
  const labels = ['Nov', 'Dec', 'Jan', 'Feb', 'Mar'];
  const months: Array<{ y: number; m: number }> = [
    { y: year - 1, m: 10 },
    { y: year - 1, m: 11 },
    { y: year, m: 0 },
    { y: year, m: 1 },
    { y: year, m: 2 },
  ];
  return months.map(({ y, m }, i) => {
    const s = getMonthStats(lat, lng, y, m);
    return {
      month: m,
      label: labels[i],
      daylightHours: s.avgDaylightMinutes / 60,
      noonAltitude: s.avgNoonAltitude,
    };
  });
}

export interface SunPathPoint {
  /** 时刻（UTC） */
  time: Date;
  azimuth: number;
  altitude: number;
}

/** 某日白天每 30 分钟的太阳位置（供地图绘制日照路径）。 */
export function sunPathForDate(
  date: Date,
  lat: number,
  lng: number,
): SunPathPoint[] {
  const times = getSunTimes(date, lat, lng);
  if (!times.sunrise || !times.sunset) return [];
  const points: SunPathPoint[] = [];
  for (
    let t = times.sunrise.getTime();
    t <= times.sunset.getTime();
    t += 30 * 60000
  ) {
    const time = new Date(t);
    const pos = getSolarPosition(time, lat, lng);
    points.push({ time, azimuth: pos.azimuth, altitude: pos.altitude });
  }
  return points;
}
