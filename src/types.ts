/**
 * 《顺风老司机》核心领域类型定义
 */

/** 一天内的四个昼夜时段 */
export type TimePeriodId = 'morning_rush' | 'midday' | 'evening_rush' | 'midnight';

/** 区域地图 ID */
export type MapZoneId = 'cbd' | 'night_market' | 'viaduct' | 'coastal' | 'mountain_airport';

/** 天气状态 */
export type WeatherType = 'clear' | 'rain' | 'fog';

/** 车辆档次分类 */
export type CarTier = 'economy' | 'comfort' | 'electric' | 'taxi' | 'luxury' | 'supercar';

/** 车辆改装部件 ID */
export type UpgradeSlotId = 'engine' | 'tires' | 'brakes' | 'bumper' | 'interior';

/** 车载装备 ID */
export type GearId =
  | 'radar_detector'
  | 'grab_5g_rig'
  | 'mint_water_kit'
  | 'insurance_pro'
  | 'dashcam_4k'
  | 'hifi_radio'
  | 'heatmap_nav'
  | 'turbo_nitro';

/** 乘客性格/隐藏偏好 */
export type PassengerTrait =
  | 'rush'       // 赶时间：喜欢快，讨厌等和慢
  | 'motion_sick'// 易晕车：极度厌恶猛拐、急刹、擦肩，喜欢平稳
  | 'vip_picky'  // 挑剔贵宾：看重车辆舒适度与零违章，小费超高
  | 'talkative'  // 话痨社牛：容忍堵车，喜欢幽默互动
  | 'silent'     // 社恐安静：讨厌乱按喇叭，平稳即五星
  | 'party'      // 深夜嗨咖/醉汉：容易出状况，但开心了狂打赏
  | 'cop_undercover' // 便衣交警：零违章巨额奖励，违章双倍惩罚
  | 'fragile';   // 易碎品护送（蛋糕/古董）：不能碰撞和急刹

/** 车辆改装等级映射 */
export type CarUpgrades = Record<UpgradeSlotId, number>;

/** 车辆配置原型 */
export interface CarDefinition {
  id: string;
  name: string;
  subtitle: string;
  tier: CarTier;
  price: number;
  unlockRating: number;
  /** 基础最高速度 (km/h) */
  maxSpeed: number;
  /** 加速度系数 (1.0 - 2.0) */
  acceleration: number;
  /** 转向灵敏与抓地力 (1.0 - 2.0) */
  handling: number;
  /** 刹车力度 (1.0 - 2.0) */
  braking: number;
  /** 最大车体耐久 */
  maxDurability: number;
  /** 舒适度基础分 (0 - 100) */
  comfort: number;
  /** 抢单档次加权 (0 - 0.25) */
  grabBonus: number;
  /** 燃油/电耗倍率（越低越省钱） */
  fuelCostFactor: number;
  /** 车身主色 */
  bodyColor: string;
  /** 车顶/条纹强调色 */
  accentColor: string;
  /** 是否有出租车顶灯或超跑尾翼等视觉标识 */
  styleTag: 'van' | 'sedan' | 'ev' | 'taxi' | 'luxury' | 'supercar';
  /** 简介特色 */
  perkText: string;
}

/** 改装项元数据 */
export interface UpgradeDefinition {
  id: UpgradeSlotId;
  name: string;
  icon: string;
  description: string;
  maxLevel: number;
  baseCost: number;
  costMultiplier: number;
}

/** 车载装备定义 */
export interface GearDefinition {
  id: GearId;
  name: string;
  icon: string;
  price: number;
  summary: string;
  detail: string;
  tag: string;
}

/** 时段配置 */
export interface TimePeriodConfig {
  id: TimePeriodId;
  name: string;
  clockRange: string;
  /** 车流密度倍率 */
  trafficMultiplier: number;
  /** 溢价倍率 */
  fareMultiplier: number;
  /** 急单占比加成 */
  rushRate: number;
  /** 趣事触发率倍率 */
  eventRateMultiplier: number;
  /** 画面环境遮罩色 */
  ambientOverlay: string;
  /** 是否开启车灯与霓虹 */
  isNight: boolean;
  /** 路怒变道概率 */
  aggressiveTrafficRate: number;
  badgeColor: string;
  tip: string;
}

/** 地图区域配置 */
export interface MapZoneConfig {
  id: MapZoneId;
  name: string;
  shortName: string;
  icon: string;
  tagline: string;
  /** 车道数（2/3/4） */
  lanes: number;
  /** 默认限速 (km/h) */
  speedLimit: number;
  /** 是否有红绿灯路口 */
  hasTrafficLights: boolean;
  /** 电子眼密度 (每公里期望数) */
  cameraDensity: number;
  /** 豪车出没率 (0-1) */
  luxuryCarRate: number;
  /** 电瓶车/违停/特殊干扰密度 (0-1) */
  hazardRate: number;
  /** 禁止鸣笛区域（如医院/学校）出现率 */
  quietZoneRate: number;
  /** 基础车流密度 */
  baseTraffic: number;
  /** 视觉配色主题 */
  palette: {
    asphalt: string;
    asphaltAlt: string;
    shoulder: string;
    sidewalk: string;
    laneLine: string;
    buildingPrimary: string[];
    accentNeon: string;
    waterSide?: string;
    grassSide?: string;
  };
  /** 区域解锁所需的最低累计单数 */
  unlockTrips: number;
}

/** 乘客角色原型 */
export interface PassengerArchetype {
  id: string;
  name: string;
  avatar: string;
  role: string;
  trait: PassengerTrait;
  traitLabel: string;
  greeting: string;
  tipPotential: 'low' | 'medium' | 'high' | 'whale';
  preferredPeriods?: TimePeriodId[];
  minCarTier?: CarTier;
}

/** 抢单池中的实时顺风车订单 */
export interface RideOrder {
  id: string;
  zoneId: MapZoneId;
  pickupName: string;
  dropoffName: string;
  passenger: PassengerArchetype;
  /** 接驾距离 (米) */
  pickupDistance: number;
  /** 送达里程 (米) */
  tripDistance: number;
  /** 接驾限时 (秒) */
  pickupTimeLimit: number;
  /** 送达限时 (秒) */
  tripTimeLimit: number;
  /** 基础车费 (不含溢价和小费) */
  baseFare: number;
  /** 时段溢价倍率 */
  surgeMultiplier: number;
  /** 预估总收入（含溢价） */
  estimatedFare: number;
  /** 竞争热度 1-3 (3=爆单极难抢) */
  competitionHeat: 1 | 2 | 3;
  /** 最低推荐评分 */
  recommendedRating: number;
  /** 订单在抢单大厅剩余可抢秒数 */
  expiresAt: number;
  /** 创建时间 */
  createdAt: number;
  /** 订单标签 */
  tags: string[];
  /** 是否是高价值 VIP/精选神单 */
  isPremium: boolean;
  /** 是否允许途中触发顺路拼单 */
  canCarpool: boolean;
}

/** 途中顺路拼单信息 */
export interface CarpoolOffer {
  id: string;
  passenger: PassengerArchetype;
  dropoffName: string;
  extraDistance: number;
  bonusFare: number;
  extraTimeLimit: number;
  /** 剩余决策秒数 */
  ttl: number;
}

/** 路上趣事事件的选项 */
export interface RoadEventOption {
  id: string;
  label: string;
  sublabel?: string;
  /** 需要某装备才显示的特殊优解 */
  requiredGear?: GearId;
  /** 结果计算 */
  outcome: {
    text: string;
    moneyDelta: number;
    tipDelta?: number;
    comfortDelta: number;
    timeDelta?: number;
    durabilityDelta?: number;
    licenseDelta?: number;
    viralBoostTrips?: number;
  };
}

/** 路上趣事随机事件 */
export interface RoadEvent {
  id: string;
  title: string;
  badge: string;
  icon: string;
  description: string;
  /** 限定触发的时段（可选） */
  periods?: TimePeriodId[];
  /** 限定触发的地图（可选） */
  zones?: MapZoneId[];
  /** 限定乘客特质（可选） */
  traits?: PassengerTrait[];
  options: RoadEventOption[];
}

/** 违章与赔付明细项 */
export interface PenaltyRecord {
  type: 'red_light' | 'speeding' | 'crash_normal' | 'crash_ebike' | 'crash_luxury' | 'crash_barrier' | 'horn_quiet' | 'pickup_late' | 'dropoff_late';
  label: string;
  fine: number;
  licensePoints: number;
  timestamp: number;
}

/** 乘客历史评价记录 */
export interface ReviewEntry {
  id: string;
  passengerName: string;
  passengerAvatar: string;
  passengerRole: string;
  stars: number;
  comment: string;
  zoneName: string;
  netProfit: number;
  day: number;
  periodName: string;
}

/** 单趟行程结算账单 */
export interface TripSummary {
  order: RideOrder;
  carpoolCompleted: boolean;
  carpoolBonus: number;
  success: boolean;
  failReason?: string;
  baseFare: number;
  surgeBonus: number;
  tipAmount: number;
  eventMoneyDelta: number;
  fuelCost: number;
  penalties: PenaltyRecord[];
  totalFines: number;
  totalLicenseLost: number;
  netProfit: number;
  stars: number;
  comfortScore: number;
  reviewComment: string;
  dashcamSavedRating: boolean;
  nearMissCount: number;
  eventsTriggered: number;
  undercoverCopBonus?: number;
}

/** 摄像机视角模式：第一人称驾驶舱 / 第三人称车外追尾 */
export type CameraViewMode = 'cockpit' | 'chase';

/** 汽车档位：驻车 / 倒车 / 前进 */
export type GearShift = 'P' | 'R' | 'D';

/** 乘客上下车流程状态 */
export type BoardingStatus =
  | 'driving'           // 正常行驶中
  | 'need_stop'         // 已进站，请踩刹车停稳
  | 'need_unlock'       // 已停稳，请按解锁键让乘客上/下车！
  | 'boarding_anim'     // 3D 乘客正在跑向车门并开关门上/下车
  | 'need_lock_hint';   // 乘客已坐好，建议锁好车门挂 D 档发车

/** 玩家完整存档状态 */
export interface SaveState {
  version: number;
  money: number;
  /** 综合评分 1.00 - 5.00 */
  rating: number;
  /** 累计评分次数（平滑评分波动） */
  ratingCount: number;
  /** 驾照剩余分 0 - 12 */
  licensePoints: number;
  /** 累计完成单数 */
  completedTrips: number;
  /** 累计失败/取消单数 */
  failedTrips: number;
  /** 累计总里程 (km) */
  totalKm: number;
  /** 累计收入 */
  lifetimeEarnings: number;
  /** 当前拥有车辆 ID 列表 */
  ownedCars: string[];
  /** 当前驾驶车辆 ID */
  currentCarId: string;
  /** 每辆车的耐久度 (carId -> 0..maxDurability) */
  carDurability: Record<string, number>;
  /** 每辆车的改装等级 */
  carUpgrades: Record<string, CarUpgrades>;
  /** 已购永久装备 */
  ownedGears: GearId[];
  /** 当前天数 */
  day: number;
  /** 当前时段索引 0..3 */
  periodIndex: number;
  /** 本时段已跑单数（跑满2单自动推进到下个时段） */
  tripsInPeriod: number;
  /** 网红带货/好评连击热度剩余单数 */
  viralBoostTrips: number;
  /** 最近评价墙（最多保留 20 条） */
  reviews: ReviewEntry[];
  /** 已解锁成就 ID */
  achievements: string[];
  /** 偏好操控方式：方向盘搓动 / 左右按钮 */
  controlMode: 'wheel' | 'buttons';
  /** 默认驾驶视角：第一人称车内 / 第三人称车外 */
  cameraMode: CameraViewMode;
  /** 静音开关 */
  muted: boolean;
  /** 减少屏幕震动辅助选项 */
  reducedShake: boolean;
}

/** 驾驶实时 HUD 快照 */
export interface DrivingHudState {
  phase: 'to_pickup' | 'carrying' | 'to_carpool_pickup' | 'carrying_carpool';
  cameraMode: CameraViewMode;
  gear: GearShift;
  doorsLocked: boolean;
  doorOpen: boolean;
  wipersOn: boolean;
  hornActive: boolean;
  navTurnType: 'straight' | 'left' | 'right' | 'arrive' | 'uturn';
  navText: string;
  boardingStatus: BoardingStatus;
  boardingPrompt?: string;
  steerAngleRad: number; // 方向盘视觉转角
  speedKmh: number;
  signedSpeedKmh: number;
  maxSpeedKmh: number;
  speedLimitKmh: number;
  isSpeeding: boolean;
  distanceRemaining: number;
  totalPhaseDistance: number;
  timeRemaining: number;
  comfort: number;
  durability: number;
  maxDurability: number;
  nitroCharge: number; // 0..100
  nitroActive: boolean;
  radarWarning?: string;
  quietZoneActive: boolean;
  trafficLightWarning?: { state: 'green' | 'yellow' | 'red'; distance: number; countdown: number };
  inStopZone: boolean;
  zoneName: string;
  weather: WeatherType;
  targetLabel: string;
  passengerName: string;
  passengerAvatar: string;
  passengerMood: string;
  hasCarpool: boolean;
  totalFinesThisTrip: number;
  totalEventDelta: number;
}
