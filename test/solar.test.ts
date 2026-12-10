// test/solar.test.ts
// 太阳位置计算验证。
// 参考值来源：sunrise-sunset.org（公开 API，实现 NOAA 算法），
// 2026-12-21 实测值（UTC）：
//   卡尔加里 (51.0447, -114.0719)：日出 15:37:14，日落 23:31:46，
//     正午 19:34:30，白昼 28472 秒
//   萨斯卡通 (52.1332, -106.6700)：日出 15:13:11，日落 22:56:35，
//     正午 19:04:53，白昼 27804 秒
// 另加天文一致性检查（春分、夏至、正午方位角等），不依赖外部数据。

import { describe, expect, it } from 'vitest';
import { getMonthStats, getSolarPosition, getSunTimes } from '../lib/solar';

const MIN = 60000;
const approxMinutes = (a: Date | null, b: string, tolMin: number) => {
  expect(a).not.toBeNull();
  const diff = Math.abs((a as Date).getTime() - Date.parse(b)) / MIN;
  expect(diff).toBeLessThanOrEqual(tolMin);
};

describe('getSunTimes vs sunrise-sunset.org (NOAA 算法)', () => {
  it('卡尔加里 2026-12-21：日出/日落/正午误差 < 3 分钟', () => {
    const t = getSunTimes(new Date(Date.UTC(2026, 11, 21)), 51.0447, -114.0719);
    approxMinutes(t.sunrise, '2026-12-21T15:37:14Z', 3);
    approxMinutes(t.sunset, '2026-12-21T23:31:46Z', 3);
    approxMinutes(t.solarNoon, '2026-12-21T19:34:30Z', 3);
    expect(t.dayLengthMinutes).not.toBeNull();
    expect(Math.abs((t.dayLengthMinutes as number) - 28472 / 60)).toBeLessThanOrEqual(5);
  });

  it('萨斯卡通 2026-12-21：日出/日落/正午误差 < 3 分钟', () => {
    const t = getSunTimes(new Date(Date.UTC(2026, 11, 21)), 52.1332, -106.67);
    approxMinutes(t.sunrise, '2026-12-21T15:13:11Z', 3);
    approxMinutes(t.sunset, '2026-12-21T22:56:35Z', 3);
    approxMinutes(t.solarNoon, '2026-12-21T19:04:53Z', 3);
    expect(t.dayLengthMinutes).not.toBeNull();
    expect(Math.abs((t.dayLengthMinutes as number) - 27804 / 60)).toBeLessThanOrEqual(5);
  });
});

describe('天文一致性', () => {
  it('春分赤道：白昼约 12 小时，正午太阳近天顶', () => {
    const t = getSunTimes(new Date(Date.UTC(2026, 2, 20)), 0, 0);
    expect(t.dayLengthMinutes).not.toBeNull();
    expect(Math.abs((t.dayLengthMinutes as number) - 720)).toBeLessThanOrEqual(10);
    const noon = getSolarPosition(t.solarNoon, 0, 0);
    expect(Math.abs(noon.altitude - 90)).toBeLessThanOrEqual(1);
    // 注：太阳近天顶时方位角在数学上无定义（对微小误差极敏感），不断言方位角。
  });

  it('夏至萨斯卡通：正午高度角约 61.4°', () => {
    const t = getSunTimes(new Date(Date.UTC(2026, 5, 21)), 52.1332, -106.67);
    const noon = getSolarPosition(t.solarNoon, 52.1332, -106.67);
    expect(Math.abs(noon.altitude - 61.4)).toBeLessThanOrEqual(1);
  });

  it('冬至卡尔加里：正午高度角约 15.5°，方位角朝正南', () => {
    const t = getSunTimes(new Date(Date.UTC(2026, 11, 21)), 51.0447, -114.0719);
    const noon = getSolarPosition(t.solarNoon, 51.0447, -114.0719);
    expect(Math.abs(noon.altitude - 15.5)).toBeLessThanOrEqual(1);
    expect(Math.abs(noon.azimuth - 180)).toBeLessThanOrEqual(2);
  });

  it('春分赤道：日出方位角约正东 90°', () => {
    const t = getSunTimes(new Date(Date.UTC(2026, 2, 20)), 0, 0);
    expect(t.sunrise).not.toBeNull();
    const pos = getSolarPosition(t.sunrise as Date, 0, 0);
    expect(Math.abs(pos.azimuth - 90)).toBeLessThanOrEqual(4);
  });

  it('北半球冬季：2 月白昼长于 12 月', () => {
    const dec = getMonthStats(51.0447, -114.0719, 2026, 11);
    const feb = getMonthStats(51.0447, -114.0719, 2027, 1);
    expect(feb.avgDaylightMinutes).toBeGreaterThan(dec.avgDaylightMinutes);
    expect(dec.avgNoonAltitude).toBeLessThan(20);
  });
});
