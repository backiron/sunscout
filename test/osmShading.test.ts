// test/osmShading.test.ts — OSM 建筑遮挡估算（含 2026-12-09 实测 fixture）
import { describe, expect, it } from 'vitest';
import {
  bearingDeg,
  distanceMeters,
  estimateBuildingHeightMeters,
  parseOverpassResponse,
  sectorAnglesFromBuildings,
} from '../lib/osmShading';
import fixture from './fixtures/overpass-wolf-hollow.json';

describe('estimateBuildingHeightMeters', () => {
  it('height 标签优先', () => {
    const e = estimateBuildingHeightMeters({ height: '9.5' });
    expect(e.heightM).toBeCloseTo(9.5);
    expect(e.source).toBe('height');
  });

  it('height 带单位也能解析', () => {
    const e = estimateBuildingHeightMeters({ height: '12 m' });
    expect(e.heightM).toBeCloseTo(12);
  });

  it('无 height 时用层数 × 3 米', () => {
    const e = estimateBuildingHeightMeters({
      building: 'house',
      'building:levels': '2',
    });
    expect(e.heightM).toBeCloseTo(6);
    expect(e.source).toBe('levels');
    expect(e.levels).toBe(2);
  });

  it('什么都没有时默认 6 米并标明', () => {
    const e = estimateBuildingHeightMeters({ building: 'house' });
    expect(e.heightM).toBe(6);
    expect(e.source).toBe('default');
  });
});

describe('distanceMeters / bearingDeg', () => {
  it('同一点距离为 0；正南方向方位角 180°', () => {
    expect(distanceMeters(51, -114, 51, -114)).toBe(0);
    expect(bearingDeg(51, -114, 50.9, -114)).toBeCloseTo(180, 0);
    expect(bearingDeg(51, -114, 51, -113.9)).toBeCloseTo(90, 0);
  });
});

describe('sectorAnglesFromBuildings（合成建筑）', () => {
  it('正南 30 米外 6 米高建筑挡约 11.3°，北边建筑不算', () => {
    const r = sectorAnglesFromBuildings(
      51.0447,
      -114.0719,
      [
        // 正南 30 米：纬度每 0.00027° ≈ 30 米
        { id: 1, lat: 51.0447 - 0.00027, lng: -114.0719, tags: { building: 'house', 'building:levels': '2' } },
        // 正北 30 米：应被忽略
        { id: 2, lat: 51.0447 + 0.00027, lng: -114.0719, tags: { building: 'house', 'building:levels': '2' } },
        // 5 米内的自家建筑：跳过
        { id: 3, lat: 51.0447, lng: -114.0719, tags: { building: 'house' } },
      ],
    );
    expect(r.angles.south).toBeGreaterThan(10);
    expect(r.angles.south).toBeLessThan(13);
    expect(r.angles.southeast).toBe(0);
    expect(r.angles.southwest).toBe(0);
    expect(r.coverage.considered).toBe(1);
  });

  it('同一扇区取最大遮挡角', () => {
    const r = sectorAnglesFromBuildings(
      51.0447,
      -114.0719,
      [
        { id: 1, lat: 51.0447 - 0.00027, lng: -114.0719, tags: { building: 'house', 'building:levels': '2' } },
        { id: 2, lat: 51.0447 - 0.00009, lng: -114.0719, tags: { building: 'house', 'building:levels': '2' } },
      ],
    );
    // 近处 10 米、6 米高：约 31°
    expect(r.angles.south).toBeGreaterThan(28);
    expect(r.blockers.south?.osmId).toBe(2);
  });
});

describe('sectorAnglesFromBuildings（真实 fixture：39 Wolf Hollow Rise SE）', () => {
  it('150 米内 21 栋建筑，南向只有 1 栋（东南扇区，约 2.6°）', () => {
    const buildings = parseOverpassResponse(fixture);
    expect(buildings).toHaveLength(21);
    const r = sectorAnglesFromBuildings(
      50.87353,
      -113.99846,
      buildings,
      150,
    );
    // 该建筑在方位角 128.8°、距离 130 米、无高度/层数 → 默认 6 米 → atan(6/130) ≈ 2.6°
    expect(r.angles.southeast).toBeGreaterThan(2);
    expect(r.angles.southeast).toBeLessThan(3.5);
    expect(r.angles.south).toBe(0);
    expect(r.angles.southwest).toBe(0);
    expect(r.coverage.fetched).toBe(21);
    expect(r.coverage.considered).toBe(1);
    expect(r.coverage.assumed).toBe(1);
    expect(r.coverage.withHeight).toBe(0);
  });
});
