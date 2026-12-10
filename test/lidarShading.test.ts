// test/lidarShading.test.ts — 激光雷达遮挡模块（纯函数 + 内置数据集一致性）
import { describe, expect, it } from 'vitest';
import {
  LIDAR_DATASET,
  angleToTop,
  findLidarEntry,
  isLidarUsable,
  lidarCoverageFor,
  mergeSectorAngles,
  sectorAnglesFromHeightSamples,
  withLidarAngles,
} from '../lib/lidarShading';
import { SAMPLE_LISTINGS } from '../data/sample-listings';

describe('angleToTop', () => {
  it('10 米高差、50 米距离 ≈ 11.3°', () => {
    expect(angleToTop(50, 1010, 1000)).toBeCloseTo(11.31, 1);
  });
  it('表面不高于眼睛时为 0', () => {
    expect(angleToTop(50, 1000, 1000)).toBe(0);
    expect(angleToTop(50, 999, 1000)).toBe(0);
    expect(angleToTop(0, 1010, 1000)).toBe(0);
  });
});

describe('sectorAnglesFromHeightSamples', () => {
  it('正南 50 米处 10 米高物体 → 南向约 11.3°，其余扇区为 0', () => {
    const eye = 1000;
    const est = sectorAnglesFromHeightSamples(
      [{ distanceM: 50, bearingDeg: 180, topElevM: 1010, objectHeightM: 10 }],
      eye,
    );
    expect(est.angles.south).toBeCloseTo(11.3, 1);
    expect(est.angles.southeast).toBe(0);
    expect(est.angles.southwest).toBe(0);
    expect(est.blockers.south?.distanceM).toBe(50);
    expect(est.blockers.south?.objectHeightM).toBe(10);
  });
  it('10 米内采样忽略（避开观测点自身屋顶），非南向方位忽略', () => {
    const eye = 1000;
    const est = sectorAnglesFromHeightSamples(
      [
        { distanceM: 5, bearingDeg: 180, topElevM: 1020, objectHeightM: 20 },
        { distanceM: 50, bearingDeg: 90, topElevM: 1020, objectHeightM: 20 },
        { distanceM: 100, bearingDeg: 135, topElevM: 1010, objectHeightM: 10 },
      ],
      eye,
    );
    expect(est.angles.south).toBe(0);
    expect(est.angles.southeast).toBeCloseTo(5.7, 1);
  });
  it('同一扇区取最大值', () => {
    const eye = 1000;
    const est = sectorAnglesFromHeightSamples(
      [
        { distanceM: 100, bearingDeg: 180, topElevM: 1005, objectHeightM: 5 },
        { distanceM: 50, bearingDeg: 180, topElevM: 1010, objectHeightM: 10 },
      ],
      eye,
    );
    expect(est.angles.south).toBeCloseTo(11.3, 1);
  });
});

describe('mergeSectorAngles', () => {
  it('各扇区取最大值并记来源', () => {
    const m = mergeSectorAngles(
      { southeast: 5, south: 12, southwest: 3 },
      { southeast: 10, south: 4, southwest: 3 },
    );
    expect(m.southeast).toEqual({ angle: 10, source: 'osm' });
    expect(m.south).toEqual({ angle: 12, source: 'lidar' });
    expect(m.southwest).toEqual({ angle: 3, source: 'lidar' });
  });
  it('只有一边有时用那一边，两边都没有时为 null', () => {
    const m = mergeSectorAngles({ south: 7 }, undefined);
    expect(m.south).toEqual({ angle: 7, source: 'lidar' });
    expect(m.southeast).toBeNull();
    expect(mergeSectorAngles(undefined, undefined).south).toBeNull();
  });
});

describe('isLidarUsable（可用性门槛）', () => {
  const base = LIDAR_DATASET.entries[0];
  it('335 Wolf River（最高物 13.4m、621 个有遮挡物采样）可用', () => {
    const e = LIDAR_DATASET.entries.find((x) =>
      x.label.includes('335 Wolf River'),
    )!;
    expect(isLidarUsable(e)).toBe(true);
  });
  it('121 Wolf Hollow（最高物 1.9m、10 个采样）与 37 Yorkstone（0.6m、0 个）不可用', () => {
    for (const label of ['121 Wolf Hollow', '37 Yorkstone']) {
      const e = LIDAR_DATASET.entries.find((x) => x.label.includes(label))!;
      expect(isLidarUsable(e)).toBe(false);
    }
    expect(base).toBeDefined();
  });
  it('边界：最高物刚好 3 米且 20 个采样才可用', () => {
    const mk = (h: number, n: number) => ({
      ...LIDAR_DATASET.entries[0],
      diagnostics: { samplesTotal: 1917, samplesValid: 1917, samplesWithObject: n, maxObjectHeightM: h },
    });
    expect(isLidarUsable(mk(3, 20))).toBe(true);
    expect(isLidarUsable(mk(2.9, 500))).toBe(false);
    expect(isLidarUsable(mk(10, 19))).toBe(false);
  });
});

describe('findLidarEntry / withLidarAngles（内置数据集）', () => {
  it('数据集有 8 条记录（5 条卡尔加里 + 3 条萨斯卡通），坐标与样本文件一致，角度在合理范围', () => {
    expect(LIDAR_DATASET.entries).toHaveLength(8);
    expect(
      LIDAR_DATASET.entries.filter((e) => e.city === 'calgary'),
    ).toHaveLength(5);
    expect(
      LIDAR_DATASET.entries.filter((e) => e.city === 'saskatoon'),
    ).toHaveLength(3);
    for (const e of LIDAR_DATASET.entries) {
      const s = SAMPLE_LISTINGS.find((x) => x.label === e.label);
      expect(s).toBeDefined();
      expect(e.lat).toBeCloseTo(s!.lat, 6);
      expect(e.lng).toBeCloseTo(s!.lng, 6);
      for (const a of Object.values(e.angles)) {
        expect(a).toBeGreaterThanOrEqual(0);
        expect(a).toBeLessThanOrEqual(90);
      }
    }
    expect(LIDAR_DATASET.acquisition.calgary.year).toBe(2020);
    expect(LIDAR_DATASET.acquisition.saskatoon.year).toBe(2022);
  });
  it('精确坐标找到实测点（距离 0）；500 米外找不到', () => {
    const e = LIDAR_DATASET.entries[0];
    const hit = findLidarEntry(e.lat, e.lng);
    expect(hit?.entry.label).toBe(e.label);
    expect(hit?.distanceM).toBeCloseTo(0, 6);
    expect(findLidarEntry(e.lat + 0.01, e.lng)).toBeNull();
  });
  it('335 挂上角度（可用），37 Yorkstone 只挂覆盖说明、不挂角度（不可用）', () => {
    const usable = LIDAR_DATASET.entries.find((x) =>
      x.label.includes('335 Wolf River'),
    )!;
    const withAngles = withLidarAngles({
      label: usable.label,
      lat: usable.lat,
      lng: usable.lng,
      obstruction: 'medium',
      driveway: 'E',
    });
    expect(withAngles.lidarAngles).toEqual(usable.angles);
    expect(withAngles.lidarCoverage?.usable).toBe(true);
    expect(withAngles.lidarCoverage?.acquisitionYear).toBe(2020);

    const stale = LIDAR_DATASET.entries.find((x) =>
      x.label.includes('37 Yorkstone'),
    )!;
    const withoutAngles = withLidarAngles({
      label: stale.label,
      lat: stale.lat,
      lng: stale.lng,
      obstruction: 'low',
      driveway: 'S',
    });
    expect(withoutAngles.lidarAngles).toBeUndefined();
    expect(withoutAngles.lidarCoverage?.usable).toBe(false);
    expect(lidarCoverageFor(stale).tile).toBe('3_3-mosaic-1m');
  });
  it('萨斯卡通 3 条记录已接进数据集：Evergreen / Stonebridge 可用挂角度，Aspen Ridge 只挂覆盖说明', () => {
    // Aspen Ridge：2022 年激光雷达采时还是空地（最高物 0.8 米、0 个有遮挡物
    // 采样），不可用——只挂覆盖说明，不挂角度。
    const aspen = LIDAR_DATASET.entries.find((x) =>
      x.label.includes('Aspen Ridge'),
    )!;
    expect(isLidarUsable(aspen)).toBe(false);
    const aspenInput = withLidarAngles({
      label: aspen.label,
      lat: aspen.lat,
      lng: aspen.lng,
      obstruction: 'low',
      driveway: 'S',
    });
    expect(aspenInput.lidarAngles).toBeUndefined();
    expect(aspenInput.lidarCoverage?.usable).toBe(false);
    expect(aspenInput.lidarCoverage?.acquisitionYear).toBe(2022);

    // Evergreen / Stonebridge：激光雷达确实看到遮挡物，可用，挂上角度。
    for (const label of ['Evergreen Boulevard', 'Stonebridge Boulevard']) {
      const e = LIDAR_DATASET.entries.find((x) => x.label.includes(label))!;
      expect(isLidarUsable(e)).toBe(true);
      const input = withLidarAngles({
        label: e.label,
        lat: e.lat,
        lng: e.lng,
        obstruction: 'medium',
        driveway: 'SE',
      });
      expect(input.lidarAngles).toEqual(e.angles);
      expect(input.lidarCoverage?.usable).toBe(true);
      expect(input.lidarCoverage?.acquisitionYear).toBe(2022);
    }
  });
});
