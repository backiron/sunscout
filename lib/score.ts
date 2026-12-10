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
  if (total >= 80) return '优秀';
  if (total >= 60) return '良好';
  if (total >= 40) return '一般';
  return '较差';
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
        `遮挡角按激光雷达实测（NRCan HRDEM 1 米 DSM/DTM，${lc.acquisitionYear} 年采集，半径 ${lc.radiusM} 米内 ${lc.samplesWithObject}/${lc.samplesTotal} 个采样点有遮挡物，最高 ${lc.maxObjectHeightM} 米；含树木）${src === 'combined' ? '，与 OSM 各扇区取最大值' : ''}`,
      );
    }
    if ((src === 'osm' || src === 'combined') && input.osmCoverage) {
      const c = input.osmCoverage;
      estimatedFlags.push(
        `遮挡角按 OSM 建筑数据估算（半径 ${c.radiusM} 米内 ${c.fetched} 栋建筑，南向 ${c.considered} 栋参与估算：${c.withHeight} 栋有高度、${c.withLevels} 栋有层数、${c.assumed} 栋按 2 层默认；树木不在数据里）`,
      );
    }
    if (src === 'level') {
      estimatedFlags.push('遮挡程度为用户自报估算，未实测');
    }
    // 激光雷达在附近，但没看到够高的遮挡物：不能当作“无遮挡”——
    // 数据可能比房屋还老，已退回 OSM/程度估算，这里只作说明。
    const lc = input.lidarCoverage;
    if (lc && !lc.usable && src !== 'lidar' && src !== 'combined') {
      estimatedFlags.push(
        `激光雷达（${lc.acquisitionYear} 年采集）在此处未见高于 3 米的遮挡物；若房屋建于 ${lc.acquisitionYear} 年之后，该数据可能滞后，已按 ${src === 'osm' ? 'OSM' : '程度'}估算，未把“没看到”当成“无遮挡”`,
      );
    }
  }
  estimatedFlags.push('车道结冰风险为朝向代理指标，非实测');

  return {
    total,
    grade: gradeFor(total),
    components: {
      daylight: {
        value: Math.round(daylight),
        weight: 0.4,
        note: `12–2 月平均白昼 ${avgDaylightHours.toFixed(1)} 小时`,
        estimated: false,
      },
      south: {
        value: Math.round(south),
        weight: 0.3,
        note: '冬季有效日照中处于南向天空的加权占比',
        estimated: !measured,
      },
      shading: {
        value: Math.round(shading),
        weight: 0.2,
        note:
          src === 'measured'
            ? '按实测南向遮挡角计算'
            : src === 'lidar'
              ? '按激光雷达实测遮挡角计算'
              : src === 'combined'
                ? '按激光雷达与 OSM 各扇区最大值计算'
                : src === 'osm'
                  ? '按 OSM 建筑数据估算'
                  : '按自报遮挡程度估算',
        estimated: !measured,
      },
      driveway: {
        value: driveway,
        weight: 0.1,
        note: '车道朝向的冬季受日照代理指标',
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
      change: '南向无遮挡',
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
      change: '车道朝南',
      variant: { ...input, driveway: 'S' },
    },
    {
      change: '南向无遮挡 + 车道朝南',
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
  S: '车道朝南，冬天晒得到太阳，积雪结冰化得快。',
  SE: '车道朝东南，早上能晒到太阳，化冰较快。',
  SW: '车道朝西南，下午能晒到太阳，化冰较快。',
  E: '车道朝东，只有早上晒得到太阳，下午就晒不到了。',
  W: '车道朝西，只有下午晒得到太阳，早上化冰慢。',
  NE: '车道朝东北，冬天大部分时间晒不到太阳。',
  NW: '车道朝西北，冬天大部分时间晒不到太阳。',
  N: '车道朝北，冬天几乎晒不到太阳，积雪结冰化得最慢。',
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
      ? `实测南向平均遮挡角 ${avgAngle.toFixed(1)}°（冬季太阳正午高度约 ${result.avgWinterNoonAltitude.toFixed(0)}°，遮挡角越大，挡掉的阳光越多）。`
      : src === 'lidar'
        ? `激光雷达实测南向平均遮挡角 ${avgAngle.toFixed(1)}°（${input.lidarCoverage?.acquisitionYear ?? ''} 年采集，含树木；晚于该年建成的房屋不在数据里）。`
        : src === 'combined'
          ? `激光雷达与 OSM 各扇区取最大值，南向平均遮挡角 ${avgAngle.toFixed(1)}°（激光雷达 ${input.lidarCoverage?.acquisitionYear ?? ''} 年采集，含树木）。`
          : src === 'osm'
            ? `OSM 建筑数据估算南向平均遮挡角 ${avgAngle.toFixed(1)}°（估算值，树木不在数据里）。`
            : `按自报遮挡程度估算，折合南向平均遮挡角约 ${avgAngle.toFixed(0)}°。`;
  return [
    {
      key: 'daylight',
      text: `冬季平均白昼 ${result.avgWinterDaylightHours.toFixed(1)} 小时——由纬度 ${input.lat.toFixed(1)}° 决定，同城换房基本不变。`,
    },
    {
      key: 'south',
      text:
        result.components.south.value >= 70
          ? `南向有效日照占 ${result.components.south.value}%，冬季阳光大部分时间能照进南向房间。`
          : `南向有效日照只占 ${result.components.south.value}%——太阳低的时候，南边遮挡挡住了不少阳光。`,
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
  const labels = ['11月', '12月', '1月', '2月', '3月'];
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
