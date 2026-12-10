// test/explain.test.ts — what-if 改进建议与分数白话解释
import { describe, expect, it } from 'vitest';
import { explainScore, scoreLocation, whatIfImprovements } from '../lib/score';
import type { LocationInput } from '../lib/types';

const calgary: LocationInput = {
  label: 'Calgary',
  lat: 51.0447,
  lng: -114.0719,
  obstruction: 'none',
  driveway: 'S',
};

describe('whatIfImprovements', () => {
  it('朝北+严重遮挡时，给出正向改进建议且按提升排序', () => {
    const input: LocationInput = {
      ...calgary,
      obstruction: 'high',
      driveway: 'N',
    };
    const current = scoreLocation(input, 2027).total;
    const opts = whatIfImprovements(input, 2027, current);
    expect(opts.length).toBeGreaterThan(0);
    for (const o of opts) {
      expect(o.gain).toBeGreaterThan(0);
      expect(o.newTotal).toBe(current + o.gain);
    }
    // 提升最大的排第一
    for (let i = 1; i < opts.length; i++) {
      expect(opts[i - 1].gain).toBeGreaterThanOrEqual(opts[i].gain);
    }
    // 两者都改的提升 ≥ 只改一项
    const both = opts.find((o) => o.change.includes('+'));
    const single = opts.filter((o) => !o.change.includes('+'));
    if (both && single.length > 0) {
      expect(both.gain).toBeGreaterThanOrEqual(Math.max(...single.map((o) => o.gain)));
    }
  });

  it('已是最优（无遮挡+朝南）时无改进建议', () => {
    const current = scoreLocation(calgary, 2027).total;
    expect(whatIfImprovements(calgary, 2027, current)).toHaveLength(0);
  });
});

describe('explainScore', () => {
  it('四项都有白话解释，提到关键数字', () => {
    const result = scoreLocation(
      { ...calgary, obstruction: 'high', driveway: 'N' },
      2027,
    );
    const explanations = explainScore(
      { ...calgary, obstruction: 'high', driveway: 'N' },
      result,
    );
    expect(explanations).toHaveLength(4);
    const text = explanations.map((e) => e.text).join(' ');
    expect(text).toContain('daylight');
    expect(text).toContain('shading');
    expect(text).toContain('North-facing driveway');
  });
});
