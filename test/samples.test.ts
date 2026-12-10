// test/samples.test.ts — 卡尔加里 + 萨斯卡通真实房源实测：跑通“地址→出分→对比”，
// 校验分数是否合理（宽松区间 + 排序直觉，不锁死具体数值）。
import { describe, expect, it } from 'vitest';
import { scoreLocation } from '../lib/score';
import {
  parseOverpassResponse,
  sectorAnglesFromBuildings,
} from '../lib/osmShading';
import { withLidarAngles } from '../lib/lidarShading';
import { SAMPLE_LISTINGS } from '../data/sample-listings';
import type { LocationInput } from '../lib/types';
import fixture from './fixtures/overpass-wolf-hollow.json';

const WINTER_YEAR = 2027;

function toInput(
  s: (typeof SAMPLE_LISTINGS)[number],
): LocationInput {
  const input: LocationInput = {
    label: s.label,
    lat: s.lat,
    lng: s.lng,
    obstruction: s.obstruction,
    driveway: s.driveway,
  };
  if (s.useOsm && s.osmAngles && s.osmCoverage) {
    input.osmAngles = s.osmAngles;
    input.osmCoverage = s.osmCoverage;
  }
  // 激光雷达：100 米内有实测点就自动挂上（角度只在通过可用性门槛时才挂）。
  return withLidarAngles(input);
}

/** 不挂激光雷达的对照输入（升级前：只有 OSM/程度估算）。 */
function toInputWithoutLidar(
  s: (typeof SAMPLE_LISTINGS)[number],
): LocationInput {
  const input: LocationInput = {
    label: s.label,
    lat: s.lat,
    lng: s.lng,
    obstruction: s.obstruction,
    driveway: s.driveway,
  };
  if (s.useOsm && s.osmAngles && s.osmCoverage) {
    input.osmAngles = s.osmAngles;
    input.osmCoverage = s.osmCoverage;
  }
  return input;
}

describe('卡尔加里 + 萨斯卡通真实房源实测', () => {
  it('8 套房源全部出分，分档合理、排序符合直觉', () => {
    const rows = SAMPLE_LISTINGS.map((s) => {
      const input = toInput(s);
      const score = scoreLocation(input, WINTER_YEAR);
      return { sample: s, score };
    });

    // 打印实测表（npm test 输出里可见）
    console.log(
      rows
        .map(
          (r) =>
            `${r.sample.label}: ${r.score.total} 分（${r.score.grade}）` +
            ` 日照 ${r.score.components.daylight.value} / 南向 ${r.score.components.south.value}` +
            ` / 遮挡 ${r.score.components.shading.value} / 车道 ${r.score.components.driveway.value}` +
            ` [${r.sample.geocodeQuality}]`,
        )
        .join('\n'),
    );

    for (const r of rows) {
      // 同城同纬度，冬季白昼分基本一致，分数应在 40–95 之间
      expect(r.score.total).toBeGreaterThanOrEqual(40);
      expect(r.score.total).toBeLessThanOrEqual(95);
      expect(r.score.avgWinterDaylightHours).toBeGreaterThan(7.5);
      // 卡尔加里三月均值约 8.8h；萨斯卡通纬度更高（52.1–52.2°），
      // 三月均值约 8.6h，仍在 7.5–9.5h 区间内
      expect(r.score.avgWinterDaylightHours).toBeLessThan(9.5);
    }

    const byLabel = new Map(rows.map((r) => [r.sample.label, r.score.total]));
    const yorkville = byLabel.get(
      '37 Yorkstone Gardens SW (Mattamy Yorkville Starling)',
    )!;
    const wolfTerrace = byLabel.get('121 Wolf Hollow Terrace SE (detached)')!;
    const wolfRiver = byLabel.get('335 Wolf River Drive SE (townhouse)')!;
    // 朝南+低遮挡的 Yorkville 应为最高；朝东+中度遮挡的 Wolf River 应为最低
    expect(yorkville).toBeGreaterThanOrEqual(wolfTerrace);
    expect(yorkville).toBeGreaterThanOrEqual(wolfRiver);
    expect(wolfRiver).toBeLessThanOrEqual(wolfTerrace);

    // 萨斯卡通三条：朝南+低遮挡的 Aspen Ridge 应为最高，
    // 朝北+严重遮挡的 Stonebridge 应为最低，Evergreen 居中
    const aspenRidge = byLabel.get('Aspen Ridge (Saskatoon new community)')!;
    const evergreen = byLabel.get(
      'Evergreen Boulevard (Saskatoon Evergreen)',
    )!;
    const stonebridge = byLabel.get(
      'Stonebridge Boulevard (Saskatoon Stonebridge)',
    )!;
    expect(aspenRidge).toBeGreaterThanOrEqual(evergreen);
    expect(evergreen).toBeGreaterThanOrEqual(stonebridge);
  });

  it('样本文件里的 OSM 实测角与 fixture 重算结果一致（防漂移）', () => {
    const s = SAMPLE_LISTINGS.find((x) => x.useOsm)!;
    const buildings = parseOverpassResponse(fixture);
    const est = sectorAnglesFromBuildings(s.lat, s.lng, buildings, 150);
    expect(s.osmAngles!.southeast).toBeCloseTo(est.angles.southeast, 1);
    expect(s.osmAngles!.south).toBeCloseTo(est.angles.south, 1);
    expect(s.osmAngles!.southwest).toBeCloseTo(est.angles.southwest, 1);
    expect(s.osmCoverage).toEqual(est.coverage);
  });

  it('OSM 实测的 39 Wolf Hollow Rise SE：遮挡分接近满分（南向几乎无遮挡）', () => {
    const s = SAMPLE_LISTINGS.find((x) => x.useOsm)!;
    const score = scoreLocation(toInput(s), WINTER_YEAR);
    expect(score.components.shading.value).toBeGreaterThan(85);
    // 但车道朝北拖了总分：应低于朝南车道的 Yorkville
    const yorkville = SAMPLE_LISTINGS.find((x) =>
      x.label.includes('Yorkstone'),
    )!;
    expect(score.total).toBeLessThan(
      scoreLocation(toInput(yorkville), WINTER_YEAR).total,
    );
  });

  it('激光雷达升级前后对比（5 套卡尔加里样本）：变准了 2 套，3 套正确地没变', () => {
    const calgary = SAMPLE_LISTINGS.filter((s) => s.priceCad > 0 || s.useOsm);
    expect(calgary).toHaveLength(5);
    const rows = calgary.map((s) => {
      const before = scoreLocation(toInputWithoutLidar(s), WINTER_YEAR);
      const after = scoreLocation(toInput(s), WINTER_YEAR);
      return { sample: s, before, after };
    });

    console.log(
      '激光雷达升级前后（遮挡分 / 总分）：\n' +
        rows
          .map(
            (r) =>
              `${r.sample.label}：遮挡 ${r.before.components.shading.value} → ${r.after.components.shading.value}` +
              `，总分 ${r.before.total} → ${r.after.total}`,
          )
          .join('\n'),
    );

    const byLabel = new Map(rows.map((r) => [r.sample.label, r]));

    // 335 Wolf River：激光雷达在 2020 年就量到南向 25–28° 的高遮挡
    // （10–14 米外 7–8 米高的建筑/树木），遮挡分应大幅下降。
    const river = byLabel.get('335 Wolf River Drive SE (townhouse)')!;
    expect(
      river.before.components.shading.value -
        river.after.components.shading.value,
    ).toBeGreaterThanOrEqual(30);
    expect(river.after.total).toBeLessThan(river.before.total);

    // 702 Wolf Willow：激光雷达找到西南 11.7° 的遮挡（2020 年的树/建筑），
    // 只是小幅修正，遮挡分变化不超过 10 分。
    const willow = byLabel.get('702 Wolf Willow Boulevard SE (townhouse)')!;
    expect(
      Math.abs(
        willow.after.components.shading.value -
          willow.before.components.shading.value,
      ),
    ).toBeLessThanOrEqual(10);

    // 121 / 39 / 37：激光雷达是 2020 年的，采的时候还是空地，
    // “没看到”不能当作“无遮挡”，应正确地退回 OSM/程度估算——分数不变。
    for (const label of [
      '121 Wolf Hollow Terrace SE (detached)',
      '39 Wolf Hollow Rise SE (Trico Bravo Lot 46)',
      '37 Yorkstone Gardens SW (Mattamy Yorkville Starling)',
    ]) {
      const r = byLabel.get(label)!;
      expect(r.after.components.shading.value).toBe(
        r.before.components.shading.value,
      );
      expect(r.after.total).toBe(r.before.total);
      // 但覆盖说明挂上了：界面会明说激光雷达可能滞后。
      expect(toInput(r.sample).lidarCoverage?.usable).toBe(false);
    }

    for (const r of rows) {
      expect(r.after.total).toBeGreaterThanOrEqual(40);
      expect(r.after.total).toBeLessThanOrEqual(95);
    }
  });

  it('激光雷达升级前后对比（3 套萨斯卡通样本）：Stonebridge 大幅修正，Evergreen 小幅确认，Aspen Ridge 正确地没变', () => {
    const saskatoon = SAMPLE_LISTINGS.filter((s) =>
      ['Aspen Ridge', 'Evergreen Boulevard', 'Stonebridge Boulevard'].some(
        (k) => s.label.includes(k),
      ),
    );
    expect(saskatoon).toHaveLength(3);
    const rows = saskatoon.map((s) => {
      const before = scoreLocation(toInputWithoutLidar(s), WINTER_YEAR);
      const after = scoreLocation(toInput(s), WINTER_YEAR);
      return { sample: s, before, after };
    });

    console.log(
      '激光雷达升级前后（萨斯卡通，遮挡分 / 总分）：\n' +
        rows
          .map(
            (r) =>
              `${r.sample.label}：遮挡 ${r.before.components.shading.value} → ${r.after.components.shading.value}` +
              `，总分 ${r.before.total} → ${r.after.total}`,
          )
          .join('\n'),
    );

    const byLabel = new Map(rows.map((r) => [r.sample.label, r]));

    // Stonebridge：程度假设“严重”（24°/扇区）高估了遮挡；激光雷达 2022 年
    // 实测南向只有 6.6–10.6°，遮挡分应大幅上升，总分随之上升。
    const stone = byLabel.get(
      'Stonebridge Boulevard (Saskatoon Stonebridge)',
    )!;
    expect(
      stone.after.components.shading.value -
        stone.before.components.shading.value,
    ).toBeGreaterThanOrEqual(50);
    expect(stone.after.total).toBeGreaterThan(stone.before.total);

    // Evergreen：激光雷达实测东南 20.5° / 正南 10.9° / 西南 9.6°，
    // 三扇区平均与“中度”假设（14°）接近，只是小幅修正。
    const ever = byLabel.get(
      'Evergreen Boulevard (Saskatoon Evergreen)',
    )!;
    expect(
      Math.abs(
        ever.after.components.shading.value -
          ever.before.components.shading.value,
      ),
    ).toBeLessThanOrEqual(5);
    expect(ever.after.total).toBe(ever.before.total);

    // Aspen Ridge：2022 年激光雷达采时还是空地（最高物 0.8 米、
    // 0 个有遮挡物采样），“没看到”不能当作“无遮挡”，应正确地退回
    // 程度估算——分数不变。
    const aspen = byLabel.get('Aspen Ridge (Saskatoon new community)')!;
    expect(aspen.after.components.shading.value).toBe(
      aspen.before.components.shading.value,
    );
    expect(aspen.after.total).toBe(aspen.before.total);
    // 但覆盖说明挂上了：界面会明说激光雷达可能滞后。
    expect(toInput(aspen.sample).lidarCoverage?.usable).toBe(false);

    for (const r of rows) {
      expect(r.after.total).toBeGreaterThanOrEqual(40);
      expect(r.after.total).toBeLessThanOrEqual(95);
    }
  });
});
