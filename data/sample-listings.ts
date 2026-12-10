// data/sample-listings.ts — 卡尔加里 + 萨斯卡通真实房源实测样本
// （卡尔加里 2026-12-09；萨斯卡通 2026-12-09）。
//
// SunScout 是独立参赛应用，数据路线为公开数据源
// （NRCan 激光雷达、ECCC 气候、ERA5-Land、OSM）；卡尔加里 5 套与
// 萨斯卡通 3 套均已用 NRCan HRDEM 1 米激光雷达实测遮挡角
// （data/lidar-shading.json，提取脚本 scripts/lidar-extract.mjs），
// 评分时由 lib/lidarShading 的 withLidarAngles 自动挂上——只在通过
// “确实看到遮挡物”门槛时才用其角度，否则退回 OSM/程度估算
// （卡尔加里激光雷达 2020 年、萨斯卡通 2022 年采集，均早于部分新社区
// 建成年份，“没看到”不能当作“无遮挡”，见 lib/lidarShading.ts）。
// 萨斯卡通扩展：node scripts/lidar-extract.mjs --samples=saskatoon。
//
// 来源：公开 MLS 房源信息（bestcalgaryhomes / realtor.ca 搜索结果）与
// 建筑商公开在售信息（Trico / Mattamy）；萨斯卡通三条为公开街道 /
// 社区中心点（无房源、无价格，仅供本地试用）。坐标全部由 Nominatim
// 实地地理编码得到（2026-12-09 当日查询）；匹配精度见 quality。
//
// 诚实点：
// - Wolf Willow 是 2025–2026 年的新社区，OSM 里没有门牌号，
//   Nominatim 只能匹配到街道级（街道中点附近），不是门牌号级；
// - Yorkstone Gardens SW 整条街都不在 OSM 里，用 Yorkville 社区
//   中心点代替，精度为社区级；
// - 萨斯卡通三条同样只有街道级 / 社区级精度：Aspen Ridge 是
//   新社区，街道暂不在 OSM 里，用社区中心点代替（社区级）；
//   Evergreen Boulevard 与 Stonebridge Boulevard 用门牌号查询
//   时 Nominatim 只返回街道本身（街道中点附近），不是门牌号级；
//   三条均无价格、无 MLS，仅供试用评分，不代表真实在售房源；
// - 车道朝向与遮挡程度是**假设**（公开房源页不写这两项），
//   故意取不同组合，用来校验模型分数的拉开程度与直觉是否一致；
// - 39 Wolf Hollow Rise SE 用 OSM 建筑数据实测遮挡角（fixture 见
//   test/fixtures/overpass-wolf-hollow.json），其余用程度假设。

import type { DrivewayOrientation, ObstructionLevel } from '../lib/types';
import type { GeocodeQuality } from '../lib/geocode';

export interface SampleListing {
  label: string;
  address: string;
  priceCad: number;
  details: string;
  mls?: string;
  lat: number;
  lng: number;
  geocodeQuality: GeocodeQuality;
  /** 遮挡程度假设（useOsm 为 true 时以 OSM 实测角为准） */
  obstruction: ObstructionLevel;
  /** 车道朝向假设 */
  driveway: DrivewayOrientation;
  /** 是否用 OSM 建筑数据实测遮挡角（仅 39 Wolf Hollow Rise SE） */
  useOsm?: boolean;
  /** OSM 实测遮挡角（useOsm 时提供；2026-12-09 由 Overpass 实测，
      fixture 见 test/fixtures/overpass-wolf-hollow.json） */
  osmAngles?: { southeast?: number; south?: number; southwest?: number };
  /** OSM 估算的数据覆盖情况 */
  osmCoverage?: {
    fetched: number;
    considered: number;
    withHeight: number;
    withLevels: number;
    assumed: number;
    radiusM: number;
  };
}

export const SAMPLE_LISTINGS: SampleListing[] = [
  {
    label: '121 Wolf Hollow Terrace SE (detached)',
    address: '121 Wolf Hollow Terrace SE, Calgary, AB',
    priceCad: 749900,
    details: 'Detached, 2 storeys · 4 bed 4 bath · 2,320 sq ft · built 2026',
    mls: 'A2357276',
    lat: 50.8725564,
    lng: -113.9983188,
    geocodeQuality: 'street',
    obstruction: 'medium',
    driveway: 'SE',
  },
  {
    label: '39 Wolf Hollow Rise SE (Trico Bravo Lot 46)',
    address: '39 Wolf Hollow Rise SE, Calgary, AB',
    priceCad: 0,
    details: "Trico Bravo lot · builder's publicly listed sample",
    lat: 50.8735301,
    lng: -113.9984626,
    geocodeQuality: 'street',
    obstruction: 'medium',
    driveway: 'N',
    useOsm: true,
    // 2026-12-09 Overpass 实测：150 米内 21 栋建筑，南向只有 1 栋
    // （方位角 128.7°、距离 130 米、无高度/层数，按 2 层默认 6 米，
    // 仰角 atan(6/130.1) ≈ 2.64°）。其余两扇区无南向建筑，记 0°。
    osmAngles: { southeast: 2.64, south: 0, southwest: 0 },
    osmCoverage: {
      fetched: 21,
      considered: 1,
      withHeight: 0,
      withLevels: 0,
      assumed: 1,
      radiusM: 150,
    },
  },
  {
    label: '335 Wolf River Drive SE (townhouse)',
    address: '335 Wolf River Drive SE, Calgary, AB',
    priceCad: 519896,
    details: 'Townhouse · double garage · expected possession Feb 2026 · GST included',
    mls: 'A2351099',
    lat: 50.8764148,
    lng: -113.9978535,
    geocodeQuality: 'street',
    obstruction: 'medium',
    driveway: 'E',
  },
  {
    label: '702 Wolf Willow Boulevard SE (townhouse)',
    address: '702 Wolf Willow Boulevard SE, Calgary, AB',
    priceCad: 539900,
    details: 'Townhouse · 3 bed 3 bath · 1,425 sq ft · built 2025',
    mls: 'A2351100',
    lat: 50.8755152,
    lng: -114.0038454,
    geocodeQuality: 'street',
    obstruction: 'low',
    driveway: 'SW',
  },
  {
    label: '37 Yorkstone Gardens SW (Mattamy Yorkville Starling)',
    address: '37 Yorkstone Gardens SW, Calgary, AB',
    priceCad: 515990,
    details: 'Mattamy Yorkville Starling, quick possession · coordinates are the Yorkville community centre (street not in OSM yet)',
    lat: 50.8705314,
    lng: -114.0765231,
    geocodeQuality: 'area',
    obstruction: 'low',
    driveway: 'S',
  },
  {
    label: 'Aspen Ridge (Saskatoon new community)',
    address: 'Aspen Ridge, Saskatoon, SK',
    priceCad: 0,
    details: 'Saskatoon new-community trial sample · no price, no MLS · coordinates are the Aspen Ridge community centre (community streets not in OSM yet)',
    lat: 52.1784699,
    lng: -106.5449317,
    geocodeQuality: 'area',
    obstruction: 'low',
    driveway: 'S',
  },
  {
    label: 'Evergreen Boulevard (Saskatoon Evergreen)',
    address: 'Evergreen Boulevard, Saskatoon, SK',
    priceCad: 0,
    details: 'Saskatoon Evergreen trial sample · no price, no MLS · coordinates near the street midpoint (street-number lookup returns street level only)',
    lat: 52.1669573,
    lng: -106.5758699,
    geocodeQuality: 'street',
    obstruction: 'medium',
    driveway: 'SE',
  },
  {
    label: 'Stonebridge Boulevard (Saskatoon Stonebridge)',
    address: 'Stonebridge Boulevard, Saskatoon, SK',
    priceCad: 0,
    details: 'Saskatoon Stonebridge trial sample · no price, no MLS · coordinates near the street midpoint (street-number lookup returns street level only)',
    lat: 52.0840479,
    lng: -106.6428305,
    geocodeQuality: 'street',
    obstruction: 'high',
    driveway: 'N',
  },
];
