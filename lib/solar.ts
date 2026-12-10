// lib/solar.ts
// 确定性太阳位置计算 —— 实现 NOAA Solar Calculator 的算法
// （Jean Meeus《Astronomical Algorithms》/ Reda & Andreas 太阳位置算法，
// 与 NOAA 在线太阳计算器同款）。纯函数、无依赖，全部时间均为 UTC。
//
// 角度单位：度。方位角以正北为 0°、顺时针（0=N，90=E，180=S，270=W）。
// 高度角为视高度角（含大气折射修正），与 NOAA 计算器口径一致。

export interface SolarPosition {
  /** 视太阳高度角（度），含折射修正；地平线以下为负值 */
  altitude: number;
  /** 太阳方位角（度），正北 0° 顺时针 */
  azimuth: number;
  /** 太阳赤纬（度） */
  declination: number;
  /** 时角（度） */
  hourAngle: number;
}

export interface SunTimes {
  /** 日出时刻（UTC），极夜时为 null */
  sunrise: Date | null;
  /** 日落时刻（UTC），极昼时为 null */
  sunset: Date | null;
  /** 太阳正午时刻（UTC） */
  solarNoon: Date;
  /** 白昼时长（分钟），极昼/极夜时为 null */
  dayLengthMinutes: number | null;
  /** 当日太阳赤纬（度） */
  declination: number;
  /** 均时差（分钟） */
  equationOfTime: number;
}

const rad = (deg: number): number => (deg * Math.PI) / 180;
const deg = (r: number): number => (r * 180) / Math.PI;
const clamp = (v: number, lo: number, hi: number): number =>
  Math.min(hi, Math.max(lo, v));

/** 儒略日：Date -> JD（UTC） */
export function julianDay(date: Date): number {
  return date.getTime() / 86400000 + 2440587.5;
}

/** 儒略世纪 */
export function julianCentury(jd: number): number {
  return (jd - 2451545) / 36525;
}

function geomMeanLongSun(t: number): number {
  let l0 = 280.46646 + t * (36000.76983 + t * 0.0003032);
  l0 = l0 % 360;
  return l0 < 0 ? l0 + 360 : l0;
}

function geomMeanAnomSun(t: number): number {
  return 357.52911 + t * (35999.05029 - 0.0001537 * t);
}

function eccentEarthOrbit(t: number): number {
  return 0.016708634 - t * (0.000042037 + 0.0000001267 * t);
}

function sunEqOfCtr(t: number): number {
  const m = geomMeanAnomSun(t);
  return (
    Math.sin(rad(m)) * (1.914602 - t * (0.004817 + 0.000014 * t)) +
    Math.sin(rad(2 * m)) * (0.019993 - 0.000101 * t) +
    Math.sin(rad(3 * m)) * 0.000289
  );
}

function sunTrueLong(t: number): number {
  return geomMeanLongSun(t) + sunEqOfCtr(t);
}

function sunAppLong(t: number): number {
  return (
    sunTrueLong(t) - 0.00569 - 0.00478 * Math.sin(rad(125.04 - 1934.136 * t))
  );
}

function meanObliqEcliptic(t: number): number {
  return (
    23 +
    (26 + (21.448 - t * (46.815 + t * (0.00059 - t * 0.001813))) / 60) / 60
  );
}

function obliqCorr(t: number): number {
  return (
    meanObliqEcliptic(t) + 0.00256 * Math.cos(rad(125.04 - 1934.136 * t))
  );
}

function sunDeclination(t: number): number {
  return deg(
    Math.asin(
      Math.sin(rad(obliqCorr(t))) * Math.sin(rad(sunAppLong(t))),
    ),
  );
}

function varY(t: number): number {
  const x = Math.tan(rad(obliqCorr(t) / 2));
  return x * x;
}

function eqOfTime(t: number): number {
  const l0 = geomMeanLongSun(t);
  const e = eccentEarthOrbit(t);
  const m = geomMeanAnomSun(t);
  const y = varY(t);
  return (
    4 *
    deg(
      y * Math.sin(2 * rad(l0)) -
        2 * e * Math.sin(rad(m)) +
        4 * e * y * Math.sin(rad(m)) * Math.cos(2 * rad(l0)) -
        0.5 * y * y * Math.sin(4 * rad(l0)) -
        1.25 * e * e * Math.sin(2 * rad(m)),
    )
  );
}

/** 日出/日落时角（度）。cos 参数超出 [-1, 1] 时返回 null（极昼/极夜）。 */
function hourAngleSunrise(lat: number, decl: number): number | null {
  const cosArg =
    Math.cos(rad(90.833)) / (Math.cos(rad(lat)) * Math.cos(rad(decl))) -
    Math.tan(rad(lat)) * Math.tan(rad(decl));
  if (cosArg > 1 || cosArg < -1) return null;
  return deg(Math.acos(cosArg));
}

/** 大气折射修正（角秒），NOAA 公式；返回修正后的视高度角（度）。 */
function applyRefraction(altitude: number): number {
  let corr: number;
  if (altitude > 85) {
    corr = 0;
  } else if (altitude > 5) {
    const tan = Math.tan(rad(altitude));
    corr =
      58.1 / tan - 0.07 / Math.pow(tan, 3) + 0.000086 / Math.pow(tan, 5);
  } else if (altitude > -0.575) {
    corr =
      1735 +
      altitude *
        (-518.2 +
          altitude * (103.4 + altitude * (-12.79 + altitude * 0.711)));
  } else {
    corr = -20.772 / Math.tan(rad(altitude));
  }
  return altitude + corr / 3600;
}

/**
 * 某日的日出/日落/正午。`date` 取其 UTC 年月日（忽略时分秒）。
 * 经度 lng：东经为正，西经为负。
 */
export function getSunTimes(date: Date, lat: number, lng: number): SunTimes {
  const y = date.getUTCFullYear();
  const m = date.getUTCMonth();
  const d = date.getUTCDate();
  const dayStartUtc = Date.UTC(y, m, d);
  const t = julianCentury(julianDay(new Date(dayStartUtc)));
  const decl = sunDeclination(t);
  const eqTime = eqOfTime(t);

  const solarNoonMin = 720 - 4 * lng - eqTime;
  const ha = hourAngleSunrise(lat, decl);

  const solarNoon = new Date(dayStartUtc + solarNoonMin * 60000);
  if (ha === null) {
    // 极昼（太阳整日不落）或极夜（整日不出）：以正午高度角判断。
    const noonPos = getSolarPosition(solarNoon, lat, lng);
    const isPolarDay = noonPos.altitude > 0;
    return {
      sunrise: null,
      sunset: null,
      solarNoon,
      dayLengthMinutes: isPolarDay ? 1440 : 0,
      declination: decl,
      equationOfTime: eqTime,
    };
  }
  const sunrise = new Date(dayStartUtc + (solarNoonMin - ha * 4) * 60000);
  const sunset = new Date(dayStartUtc + (solarNoonMin + ha * 4) * 60000);
  return {
    sunrise,
    sunset,
    solarNoon,
    dayLengthMinutes: ha * 8,
    declination: decl,
    equationOfTime: eqTime,
  };
}

/** 任意时刻的太阳位置。`date` 为绝对时刻（UTC）。 */
export function getSolarPosition(
  date: Date,
  lat: number,
  lng: number,
): SolarPosition {
  const t = julianCentury(julianDay(date));
  const decl = sunDeclination(t);
  const eqTime = eqOfTime(t);

  const minutesSinceMidnight =
    date.getUTCHours() * 60 +
    date.getUTCMinutes() +
    date.getUTCSeconds() / 60;
  const timeOffset = eqTime + 4 * lng;
  let tst = (minutesSinceMidnight + timeOffset) % 1440;
  if (tst < 0) tst += 1440;
  let ha = tst / 4 - 180;
  if (ha < -180) ha += 360;

  const cosZenith =
    Math.sin(rad(lat)) * Math.sin(rad(decl)) +
    Math.cos(rad(lat)) * Math.cos(rad(decl)) * Math.cos(rad(ha));
  const zenith = deg(Math.acos(clamp(cosZenith, -1, 1)));
  const altitude = applyRefraction(90 - zenith);

  let azimuth =
    deg(
      Math.atan2(
        Math.sin(rad(ha)),
        Math.cos(rad(ha)) * Math.sin(rad(lat)) -
          Math.tan(rad(decl)) * Math.cos(rad(lat)),
      ),
    ) + 180;
  azimuth = ((azimuth % 360) + 360) % 360;

  return { altitude, azimuth, declination: decl, hourAngle: ha };
}

/** 某月逐日白昼时长（分钟）与正午高度角均值。month: 0=1 月。 */
export function getMonthStats(
  lat: number,
  lng: number,
  year: number,
  month: number,
): { avgDaylightMinutes: number; avgNoonAltitude: number; days: number } {
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  let daylightSum = 0;
  let noonAltSum = 0;
  let counted = 0;
  for (let d = 1; d <= daysInMonth; d++) {
    const date = new Date(Date.UTC(year, month, d));
    const times = getSunTimes(date, lat, lng);
    if (times.dayLengthMinutes === null) continue;
    daylightSum += times.dayLengthMinutes;
    noonAltSum += getSolarPosition(times.solarNoon, lat, lng).altitude;
    counted++;
  }
  return {
    avgDaylightMinutes: counted ? daylightSum / counted : 0,
    avgNoonAltitude: counted ? noonAltSum / counted : 0,
    days: counted,
  };
}
