// lib/types.ts — SunScout 共享类型

/** 遮挡程度（用户自报，属估算；见 README「诚实点」） */
export type ObstructionLevel = 'none' | 'low' | 'medium' | 'high';

export const OBSTRUCTION_LABELS: Record<ObstructionLevel, string> = {
  none: 'No shading',
  low: 'Light shading',
  medium: 'Moderate shading',
  high: 'Heavy shading',
};

/** 遮挡程度对应的南向地平线遮挡角（度）——估算默认值 */
export const OBSTRUCTION_ANGLES: Record<ObstructionLevel, number> = {
  none: 0,
  low: 6,
  medium: 14,
  high: 24,
};

/** 车道朝向（罗盘八向） */
export type DrivewayOrientation = 'N' | 'NE' | 'E' | 'SE' | 'S' | 'SW' | 'W' | 'NW';

export const DRIVEWAY_LABELS: Record<DrivewayOrientation, string> = {
  N: 'North-facing',
  NE: 'Northeast-facing',
  E: 'East-facing',
  SE: 'Southeast-facing',
  S: 'South-facing',
  SW: 'Southwest-facing',
  W: 'West-facing',
  NW: 'Northwest-facing',
};

export interface OsmCoverage {
  /** 半径内取回的建筑总数 */
  fetched: number;
  /** 落在南向三扇区内、参与估算的建筑数 */
  considered: number;
  /** 其中有 height 标签的 */
  withHeight: number;
  /** 其中只有层数的 */
  withLevels: number;
  /** 其中按默认高度算的 */
  assumed: number;
  /** 查询半径（米） */
  radiusM: number;
}

/** 激光雷达遮挡估算的覆盖说明（NRCan HRDem 1 米 DSM/DTM，见 lib/lidarShading.ts） */
export interface LidarCoverage {
  /** 拼接瓦片，如 3_3-mosaic-1m */
  tile: string;
  /** 拼接瓦片日期，如 2025-11-01 */
  mosaicDate: string;
  /** 激光雷达采集年份，如 2020（晚于此时建成的房屋不在数据里） */
  acquisitionYear: number;
  /** 采集项目，如 NRCAN-Calgary_West_utm11_2020-1m */
  acquisitionProject: string;
  /** 分辨率（米），1 米 */
  resolutionM: number;
  /** 射线采样半径（米），150 米 */
  radiusM: number;
  /** 1917 个采样点中有遮挡物（DSM-DTM > 1 米）的个数 */
  samplesWithObject: number;
  /** 采样点总数 */
  samplesTotal: number;
  /** 半径内最高的遮挡物高度（米） */
  maxObjectHeightM: number;
  /** 是否通过“确实看到遮挡物”门槛（最高物 ≥3 米且有遮挡物采样 ≥20）；
      不通过时角度不可用，只能说明“激光雷达没看到”，不能当作“无遮挡” */
  usable: boolean;
  source: 'lidar';
}

export interface LocationInput {
  /** 地名/房源标签，如 "Lot 1, Yorkville" */
  label: string;
  /** 纬度（北纬为正） */
  lat: number;
  /** 经度（东经为正，西经为负） */
  lng: number;
  /** 南向遮挡程度（估算） */
  obstruction: ObstructionLevel;
  /** 可选：用户实测的南向各地平线遮挡角（度）。填了就优先用它，不用程度默认值。 */
  obstructionAngles?: {
    southeast?: number;
    south?: number;
    southwest?: number;
  };
  /** 可选：OSM 建筑数据估算的南向三扇区遮挡角（度）。优先级低于用户
      实测、高于程度默认值；来源见 osmCoverage。 */
  osmAngles?: {
    southeast?: number;
    south?: number;
    southwest?: number;
  };
  /** OSM 估算的数据覆盖情况（有 osmAngles 时提供） */
  osmCoverage?: OsmCoverage;
  /** 可选：激光雷达（NRCan HRDEM 1 米 DSM/DTM）实测的南向三扇区遮挡角
      （度）。只在通过“确实看到遮挡物”门槛时才提供；与 osmAngles
      各扇区取最大值互补，优先级同样低于用户实测、高于程度默认值。 */
  lidarAngles?: {
    southeast?: number;
    south?: number;
    southwest?: number;
  };
  /** 激光雷达估算的数据覆盖情况（附近有实测点时提供；usable 为 false
      时角度不可用，只说明“激光雷达没看到”，不能当作“无遮挡”） */
  lidarCoverage?: LidarCoverage;
  /** 车道朝向 */
  driveway: DrivewayOrientation;
}

export interface ScoreComponent {
  /** 0–100 */
  value: number;
  /** 权重 */
  weight: number;
  /** 说明 */
  note: string;
  /** 是否为估算值（需在界面明标） */
  estimated: boolean;
}

export interface ScoreResult {
  /** 冬季日照总分 0–100 */
  total: number;
  /** 档位 */
  grade: 'Excellent' | 'Good' | 'Fair' | 'Poor';
  components: {
    daylight: ScoreComponent;
    south: ScoreComponent;
    shading: ScoreComponent;
    driveway: ScoreComponent;
  };
  /** 冬季（12–2 月）平均白昼时长（小时） */
  avgWinterDaylightHours: number;
  /** 冬季平均正午太阳高度角（度） */
  avgWinterNoonAltitude: number;
  /** 哪些输入是估算 */
  estimatedFlags: string[];
}

export interface MonthlyPoint {
  /** 月份 0=1 月 */
  month: number;
  /** 月名，如 "12月" */
  label: string;
  /** 平均白昼时长（小时） */
  daylightHours: number;
  /** 平均正午太阳高度角（度） */
  noonAltitude: number;
}

/** 对比表里的一条房源 */
export interface Listing extends LocationInput {
  id: string;
  score: ScoreResult | null;
  savedAt: number;
}
