import type { CarDefinition, CarUpgrades, GearDefinition, GearId, UpgradeDefinition, UpgradeSlotId } from '../types';

/** 6 款阶梯感十足、造型与物理手感鲜明的顺风车/出租车座驾 */
export const CARS: CarDefinition[] = [
  {
    id: 'wuling_van',
    name: '五菱顺风宏光',
    subtitle: '一代神车 · 皮实耐造',
    tier: 'economy',
    price: 0,
    unlockRating: 0,
    maxSpeed: 102,
    acceleration: 1.0,
    handling: 1.0,
    braking: 1.0,
    maxDurability: 110,
    comfort: 58,
    grabBonus: 0,
    fuelCostFactor: 0.75,
    bodyColor: '#d87839',
    accentColor: '#ef4444',
    styleTag: 'van',
    perkText: '维修与油耗极省，最适合新手稳步攒第一桶金。',
  },
  {
    id: 'sylphy_pro',
    name: '轩逸网约战神',
    subtitle: '移动大沙发 · 省油标杆',
    tier: 'comfort',
    price: 1600,
    unlockRating: 0,
    maxSpeed: 116,
    acceleration: 1.15,
    handling: 1.18,
    braking: 1.14,
    maxDurability: 125,
    comfort: 74,
    grabBonus: 0.06,
    fuelCostFactor: 0.65,
    bodyColor: '#f8fafc',
    accentColor: '#3b82f6',
    styleTag: 'sedan',
    perkText: '乘坐舒适度大幅提升，晕车乘客不易差评，极度省油。',
  },
  {
    id: 'aurora_ev',
    name: '极光 EV 静音电车',
    subtitle: '零百推背 · 绿色快车',
    tier: 'electric',
    price: 4200,
    unlockRating: 3.8,
    maxSpeed: 132,
    acceleration: 1.42,
    handling: 1.32,
    braking: 1.26,
    maxDurability: 135,
    comfort: 82,
    grabBonus: 0.11,
    fuelCostFactor: 0.35,
    bodyColor: '#06b6d4',
    accentColor: '#e0f2fe',
    styleTag: 'ev',
    perkText: '电费成本几乎为零，起步加速凌厉，社恐/白领乘客极爱。',
  },
  {
    id: 'metro_taxi',
    name: '都市猎手 · 经典出租',
    subtitle: '街头王者 · 顶灯开道',
    tier: 'taxi',
    price: 8200,
    unlockRating: 4.1,
    maxSpeed: 144,
    acceleration: 1.52,
    handling: 1.56,
    braking: 1.45,
    maxDurability: 155,
    comfort: 80,
    grabBonus: 0.15,
    fuelCostFactor: 0.85,
    bodyColor: '#facc15',
    accentColor: '#111827',
    styleTag: 'taxi',
    perkText: '神级穿插操控与高耐久，抢单速度快且老城/高架如鱼得水。',
  },
  {
    id: 'maizun_s',
    name: '迈尊 S 行政座驾',
    subtitle: '豪华商务 · 贵宾专享',
    tier: 'luxury',
    price: 16800,
    unlockRating: 4.4,
    maxSpeed: 158,
    acceleration: 1.64,
    handling: 1.52,
    braking: 1.58,
    maxDurability: 175,
    comfort: 95,
    grabBonus: 0.21,
    fuelCostFactor: 1.1,
    bodyColor: '#1e293b',
    accentColor: '#fbbf24',
    styleTag: 'luxury',
    perkText: '解锁高端 VIP 豪单权限，土豪与商务老板打赏翻倍！',
  },
  {
    id: 'neon_gt',
    name: '霓虹 GT 顺风超跑',
    subtitle: '回头率 200% · 传奇座驾',
    tier: 'supercar',
    price: 34000,
    unlockRating: 4.6,
    maxSpeed: 185,
    acceleration: 1.95,
    handling: 1.88,
    braking: 1.85,
    maxDurability: 165,
    comfort: 92,
    grabBonus: 0.26,
    fuelCostFactor: 1.25,
    bodyColor: '#f43f5e',
    accentColor: '#38bdf8',
    styleTag: 'supercar',
    perkText: '街头焦点！自带氮气蓝焰尾迹，网红与豪客必给五星巨额打赏！',
  },
];

export const CAR_MAP: Record<string, CarDefinition> = Object.fromEntries(
  CARS.map((c) => [c.id, c])
);

/** 5 大核心车辆改装项目 */
export const UPGRADES: UpgradeDefinition[] = [
  {
    id: 'engine',
    name: '涡轮增压引擎',
    icon: '⚡',
    description: '每级 +8% 极速与 +10% 加速度，爬坡超车更凌厉',
    maxLevel: 5,
    baseCost: 420,
    costMultiplier: 1.65,
  },
  {
    id: 'tires',
    name: '热熔静音轮胎',
    icon: '🛞',
    description: '每级 +10% 转向灵敏度，显著降低雨天打滑与变道颠簸',
    maxLevel: 5,
    baseCost: 360,
    costMultiplier: 1.6,
  },
  {
    id: 'brakes',
    name: '碳陶通风刹车',
    icon: '🛑',
    description: '每级 +12% 制动力，红绿灯停止线前极限刹停绝不越线',
    maxLevel: 5,
    baseCost: 350,
    costMultiplier: 1.6,
  },
  {
    id: 'bumper',
    name: '钛合金防撞杠',
    icon: '🛡️',
    description: '每级 +18 最大耐久并减少 10% 刮蹭车损与撞击震动',
    maxLevel: 5,
    baseCost: 400,
    costMultiplier: 1.62,
  },
  {
    id: 'interior',
    name: '头等舱航空座椅',
    icon: '💺',
    description: '每级 +6 基础舒适度与 +12% 小费触发概率',
    maxLevel: 5,
    baseCost: 460,
    costMultiplier: 1.68,
  },
];

export const UPGRADE_MAP: Record<UpgradeSlotId, UpgradeDefinition> = Object.fromEntries(
  UPGRADES.map((u) => [u.id, u])
) as Record<UpgradeSlotId, UpgradeDefinition>;

/** 8 款实用又接地气的网约车“老司机神级装备” */
export const GEARS: GearDefinition[] = [
  {
    id: 'mint_water_kit',
    name: '车载冰泉水 + 薄荷香薰',
    icon: '🧴',
    price: 480,
    summary: '乘客上车舒适度 +10%，解锁醉汉/晕车专属神级解围选项',
    detail: '拉满服务细节！进车一阵薄荷清香，晕车大妈和深夜醉汉都能稳稳拿捏。',
    tag: '好评神器',
  },
  {
    id: 'hifi_radio',
    name: '车载相声电台 + Hi-Fi 音响',
    icon: '📻',
    price: 620,
    summary: '堵车等待时乘客不耐烦掉分速度 -35%，送达限时 +8%',
    detail: '堵在早晚高峰也不慌，一曲郭德纲相声让乘客笑到忘记看手表。',
    tag: '抗堵神装',
  },
  {
    id: 'radar_detector',
    name: '全频段电子狗测速雷达',
    icon: '📡',
    price: 780,
    summary: '提前 320 米声光播报前方电子眼与限速提醒',
    detail: '“前方 300 米拍照测速，限速 70！”保住驾照分与钱包的第一神装。',
    tag: '防罚必备',
  },
  {
    id: 'dashcam_4k',
    name: '4K 夜视行车记录仪',
    icon: '📹',
    price: 920,
    summary: '自动申诉一次恶意差评保住五星，且完美反杀碰瓷事件',
    detail: '清者自清！路边大爷假摔碰瓷？无理乘客乱给差评？高清录像直接打脸。',
    tag: '防坑护盾',
  },
  {
    id: 'grab_5g_rig',
    name: '5G 千兆双机抢单外挂架',
    icon: '📱',
    price: 1150,
    summary: '抢单综合竞争力 +22%，大幅提升抢走“爆单神单”的成功率',
    detail: '千兆专线加物理电容触控辅助，别人还在转圈加载，你已稳稳接单！',
    tag: '抢单神器',
  },
  {
    id: 'heatmap_nav',
    name: 'AI 热力透视导航仪',
    icon: '🗺️',
    price: 1380,
    summary: '接单大厅直接透视乘客隐藏性格与土豪小费星级',
    detail: '接单前就能看穿谁是便衣交警、谁是隐形富豪，选单稳赚不亏！',
    tag: '情报透视',
  },
  {
    id: 'turbo_nitro',
    name: '合法轻混超车弹射模块',
    icon: '🔥',
    price: 1650,
    summary: '解锁并加速充能“涡轮超车”按键，短时爆发极致推背感',
    detail: '赶飞机、甩前任、高架超车必备，按下瞬间蓝焰喷射（小心别在电子眼前开！）。',
    tag: '极速推背',
  },
  {
    id: 'insurance_pro',
    name: '百万三者不计免赔商业险',
    icon: '💎',
    price: 2200,
    summary: '撞车赔付费用直接减免 60%（撞豪车再也不至于倾家荡产）',
    detail: 'CBD 满街劳斯莱斯保时捷？买了百万三者险，哪怕不小心刮蹭也能稳住心态！',
    tag: '防破产',
  },
];

export const GEAR_MAP: Record<GearId, GearDefinition> = Object.fromEntries(
  GEARS.map((g) => [g.id, g])
) as Record<GearId, GearDefinition>;

/** 默认初始改装等级 */
export function createDefaultUpgrades(): CarUpgrades {
  return {
    engine: 0,
    tires: 0,
    brakes: 0,
    bumper: 0,
    interior: 0,
  };
}

/** 计算当前车辆叠加改装后的真实性能指标 */
export function getEffectiveCarStats(carId: string, upgrades: CarUpgrades) {
  const car = CAR_MAP[carId] ?? CARS[0];
  return {
    car,
    maxSpeed: Math.round(car.maxSpeed * (1 + upgrades.engine * 0.08)),
    acceleration: car.acceleration * (1 + upgrades.engine * 0.1),
    handling: car.handling * (1 + upgrades.tires * 0.1),
    braking: car.braking * (1 + upgrades.brakes * 0.12),
    maxDurability: Math.round(car.maxDurability + upgrades.bumper * 18),
    damageReduction: Math.min(0.55, upgrades.bumper * 0.1),
    comfort: Math.min(100, car.comfort + upgrades.interior * 6),
    tipBonusRate: upgrades.interior * 0.12,
  };
}

/** 司机段位阶梯 */
export interface DriverRank {
  title: string;
  badge: string;
  minTrips: number;
  minRating: number;
  grabBonus: number;
}

export const DRIVER_RANKS: DriverRank[] = [
  { title: '实习顺风新手', badge: '🌱', minTrips: 0, minRating: 0, grabBonus: 0 },
  { title: '熟练快车师傅', badge: '🚕', minTrips: 3, minRating: 3.5, grabBonus: 0.04 },
  { title: '城市活地图', badge: '🧭', minTrips: 8, minRating: 4.0, grabBonus: 0.08 },
  { title: '五星金牌老司机', badge: '⭐', minTrips: 15, minRating: 4.4, grabBonus: 0.12 },
  { title: '都市传奇车神', badge: '👑', minTrips: 25, minRating: 4.7, grabBonus: 0.16 },
];

export function getDriverRank(completedTrips: number, rating: number): DriverRank {
  let current = DRIVER_RANKS[0];
  for (const rank of DRIVER_RANKS) {
    if (completedTrips >= rank.minTrips && rating >= rank.minRating) {
      current = rank;
    }
  }
  return current;
}
