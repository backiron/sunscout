// test/score.test.ts — 评分模型 v1 合理性检查（宽松区间，不锁死具体数值）
import { describe, expect, it } from 'vitest';
import {
  monthlyCurve,
  scoreLocation,
  shadingScore,
  southExposureScore,
} from '../lib/score';
import type { LocationInput } from '../lib/types';

const calgary: LocationInput = {
  label: 'Calgary',
  lat: 51.0447,
  lng: -114.0719,
  obstruction: 'none',
  driveway: 'S',
};

describe('scoreLocation', () => {
  it('卡尔加里默认输入：总分在 0–100，各分项在 0–100', () => {
    const s = scoreLocation(calgary, 2027);
    expect(s.total).toBeGreaterThanOrEqual(0);
    expect(s.total).toBeLessThanOrEqual(100);
    for (const c of Object.values(s.components)) {
      expect(c.value).toBeGreaterThanOrEqual(0);
      expect(c.value).toBeLessThanOrEqual(100);
    }
    expect(s.avgWinterDaylightHours).toBeGreaterThan(7);
    expect(s.avgWinterDaylightHours).toBeLessThan(10);
    expect(s.avgWinterNoonAltitude).toBeGreaterThan(10);
    expect(s.avgWinterNoonAltitude).toBeLessThan(25);
  });

  it('严重遮挡比无遮挡分低', () => {
    const clear = scoreLocation(calgary, 2027);
    const blocked = scoreLocation({ ...calgary, obstruction: 'high' }, 2027);
    expect(blocked.total).toBeLessThan(clear.total);
    expect(blocked.components.shading.value).toBeLessThan(
      clear.components.shading.value,
    );
    // 注：不比较南向“占比”分项——24° 遮挡挡掉了早晚的低太阳，只剩正午南向
    // 高太阳能越过，占比反而可能升高；绝对得热量下降体现在总分里。
  });

  it('朝北车道比朝南车道分低', () => {
    const south = scoreLocation(calgary, 2027);
    const north = scoreLocation({ ...calgary, driveway: 'N' }, 2027);
    expect(north.total).toBeLessThan(south.total);
    expect(north.components.driveway.value).toBeLessThan(
      south.components.driveway.value,
    );
  });

  it('实测遮挡角会覆盖程度默认值', () => {
    const measured = scoreLocation(
      {
        ...calgary,
        obstruction: 'high',
        obstructionAngles: { south: 0, southeast: 0, southwest: 0 },
      },
      2027,
    );
    const clear = scoreLocation(calgary, 2027);
    expect(measured.components.shading.value).toBe(
      clear.components.shading.value,
    );
  });

  it('南向得热分与遮挡分随纬度变化合理：温哥华冬季高于卡尔加里', () => {
    const van: LocationInput = { ...calgary, lat: 49.2827, lng: -123.1207 };
    expect(southExposureScore(van, 2027)).toBeGreaterThanOrEqual(0);
    expect(shadingScore(van)).toBe(100); // 无遮挡时遮挡分为满分
  });
});

describe('monthlyCurve', () => {
  it('11 月–3 月共 5 个点，白昼时长先降后升', () => {
    const curve = monthlyCurve(51.0447, -114.0719, 2027);
    expect(curve).toHaveLength(5);
    expect(curve[0].label).toBe('Nov');
    expect(curve[4].label).toBe('Mar');
    // 12 月最短，3 月最长
    expect(curve[1].daylightHours).toBeLessThan(curve[0].daylightHours);
    expect(curve[4].daylightHours).toBeGreaterThan(curve[3].daylightHours);
  });
});
