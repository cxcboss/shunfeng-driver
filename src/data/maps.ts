import type { MapZoneConfig, MapZoneId, TimePeriodConfig, TimePeriodId, WeatherType } from '../types';

/** 一天四个昼夜时段配置，直接影响车流量、溢价、氛围光与奇遇触发 */
export const TIME_PERIODS: TimePeriodConfig[] = [
  {
    id: 'morning_rush',
    name: '早高峰',
    clockRange: '07:30 - 09:30',
    trafficMultiplier: 1.48,
    fareMultiplier: 1.3,
    rushRate: 0.65,
    eventRateMultiplier: 1.0,
    ambientOverlay: 'rgba(255, 224, 178, 0.08)',
    isNight: false,
    aggressiveTrafficRate: 0.28,
    badgeColor: '#f59e0b',
    tip: '通勤爆堵、急单频出，车费 1.3x 溢价！小心加塞车和迟到扣款。',
  },
  {
    id: 'midday',
    name: '午间平峰',
    clockRange: '11:00 - 15:30',
    trafficMultiplier: 0.92,
    fareMultiplier: 1.0,
    rushRate: 0.25,
    eventRateMultiplier: 1.05,
    ambientOverlay: 'rgba(255, 255, 255, 0.0)',
    isNight: false,
    aggressiveTrafficRate: 0.14,
    badgeColor: '#10b981',
    tip: '路况清爽视野极佳，最适合稳健刷五星好评与跨区长途顺风单。',
  },
  {
    id: 'evening_rush',
    name: '晚高峰',
    clockRange: '17:30 - 20:00',
    trafficMultiplier: 1.62,
    fareMultiplier: 1.45,
    rushRate: 0.55,
    eventRateMultiplier: 1.2,
    ambientOverlay: 'rgba(249, 115, 22, 0.15)',
    isNight: false,
    aggressiveTrafficRate: 0.36,
    badgeColor: '#f97316',
    tip: '落日金光与车龙齐飞！车费 1.45x，但路怒变道车极多，注意保持车距。',
  },
  {
    id: 'midnight',
    name: '午夜霓虹',
    clockRange: '22:00 - 03:30',
    trafficMultiplier: 0.62,
    fareMultiplier: 1.65,
    rushRate: 0.35,
    eventRateMultiplier: 1.65,
    ambientOverlay: 'rgba(9, 14, 34, 0.44)',
    isNight: true,
    aggressiveTrafficRate: 0.22,
    badgeColor: '#8b5cf6',
    tip: '夜间车费 1.65x！车少好超车，但电子眼依然亮闪闪，深夜奇葩趣事高发！',
  },
];

export const TIME_PERIOD_MAP: Record<TimePeriodId, TimePeriodConfig> = Object.fromEntries(
  TIME_PERIODS.map((p) => [p.id, p])
) as Record<TimePeriodId, TimePeriodConfig>;

/** 五大特色城市区域地图配置 */
export const MAP_ZONES: MapZoneConfig[] = [
  {
    id: 'cbd',
    name: '星耀 CBD 金融区',
    shortName: '星耀CBD',
    icon: '🏙️',
    tagline: '四车道玻璃摩天楼，豪车云集，商务大单与测速抓拍密集',
    lanes: 4,
    speedLimit: 70,
    hasTrafficLights: true,
    cameraDensity: 0.95,
    luxuryCarRate: 0.24,
    hazardRate: 0.12,
    quietZoneRate: 0.22,
    baseTraffic: 1.05,
    palette: {
      asphalt: '#2b303c',
      asphaltAlt: '#262b36',
      shoulder: '#3f4756',
      sidewalk: '#525b6e',
      laneLine: '#e2e8f0',
      buildingPrimary: ['#1e293b', '#334155', '#1d3557', '#263859'],
      accentNeon: '#38bdf8',
    },
    unlockTrips: 0,
  },
  {
    id: 'night_market',
    name: '烟火老城夜市街',
    shortName: '老城夜市',
    icon: '🍜',
    tagline: '三车道市井老街，电瓶车穿梭、红灯频繁，趣事发生率爆表',
    lanes: 3,
    speedLimit: 50,
    hasTrafficLights: true,
    cameraDensity: 0.55,
    luxuryCarRate: 0.06,
    hazardRate: 0.42,
    quietZoneRate: 0.3,
    baseTraffic: 1.15,
    palette: {
      asphalt: '#312c30',
      asphaltAlt: '#2a2529',
      shoulder: '#4b403c',
      sidewalk: '#6b5549',
      laneLine: '#fde68a',
      buildingPrimary: ['#452727', '#4a3525', '#3d2c3e', '#523426'],
      accentNeon: '#fb7185',
    },
    unlockTrips: 0,
  },
  {
    id: 'viaduct',
    name: '跨江高架快速路',
    shortName: '跨江高架',
    icon: '🌉',
    tagline: '无红绿灯狂飙四车道，限速 95 但有高频区间电子眼测速',
    lanes: 4,
    speedLimit: 95,
    hasTrafficLights: false,
    cameraDensity: 1.15,
    luxuryCarRate: 0.16,
    hazardRate: 0.14,
    quietZoneRate: 0.0,
    baseTraffic: 0.95,
    palette: {
      asphalt: '#252c37',
      asphaltAlt: '#202731',
      shoulder: '#475569',
      sidewalk: '#334155',
      laneLine: '#f8fafc',
      buildingPrimary: ['#0f172a', '#1e293b', '#172554'],
      accentNeon: '#22d3ee',
      waterSide: '#0c4a6e',
    },
    unlockTrips: 2,
  },
  {
    id: 'coastal',
    name: '椰风滨海观光道',
    shortName: '椰风滨海',
    icon: '🌊',
    tagline: '海景度假胜地，小费极丰厚，但偶发海风阵雨让路面湿滑',
    lanes: 3,
    speedLimit: 75,
    hasTrafficLights: true,
    cameraDensity: 0.65,
    luxuryCarRate: 0.2,
    hazardRate: 0.18,
    quietZoneRate: 0.15,
    baseTraffic: 0.85,
    palette: {
      asphalt: '#2d3748',
      asphaltAlt: '#283141',
      shoulder: '#d6c6a5',
      sidewalk: '#e2d4b7',
      laneLine: '#fef08a',
      buildingPrimary: ['#134e4a', '#115e59', '#0f766e', '#1e3a5f'],
      accentNeon: '#34d399',
      waterSide: '#0284c7',
    },
    unlockTrips: 4,
  },
  {
    id: 'mountain_airport',
    name: '云雾盘山机场高速',
    shortName: '盘山机场',
    icon: '✈️',
    tagline: '远程高价天价机场单，重卡与浓雾并存，极度考验车技与大灯',
    lanes: 3,
    speedLimit: 90,
    hasTrafficLights: false,
    cameraDensity: 0.9,
    luxuryCarRate: 0.18,
    hazardRate: 0.3,
    quietZoneRate: 0.0,
    baseTraffic: 0.8,
    palette: {
      asphalt: '#262b2c',
      asphaltAlt: '#202526',
      shoulder: '#4c5749',
      sidewalk: '#364538',
      laneLine: '#fcd34d',
      buildingPrimary: ['#1f362b', '#274233', '#2e4a3b', '#1b2e26'],
      accentNeon: '#a78bfa',
      grassSide: '#1b3b2b',
    },
    unlockTrips: 6,
  },
];

export const MAP_ZONE_MAP: Record<MapZoneId, MapZoneConfig> = Object.fromEntries(
  MAP_ZONES.map((z) => [z.id, z])
) as Record<MapZoneId, MapZoneConfig>;

/** 各区域生动接地气的上下车地标库 */
export const ZONE_LANDMARKS: Record<MapZoneId, string[]> = {
  cbd: [
    '星耀金融塔 A 座',
    '熬夜软件园 3 号门',
    '国贸空中连廊',
    '证券大厦西口',
    '星辰高端写字楼',
    '中央商务地铁站 C 口',
    '瑞幸咖啡旗舰店门口',
  ],
  night_market: [
    '老王蒜蓉小龙虾摊',
    '梧桐里菜市场北门',
    '霓虹烧烤一条街',
    '红星老剧院广场',
    '阿婆豆浆油条铺',
    '城隍庙夜市牌坊',
    '胡同口修车铺旁',
  ],
  viaduct: [
    '跨江大桥北引桥口',
    '滨江科技谷匝道',
    '东环物流中心站',
    '江心洲观景出口',
    '高速收费站北广场',
    '高铁南站出发平台',
  ],
  coastal: [
    '椰风帆船俱乐部',
    '日落灯塔咖啡馆',
    '碧海温泉度假村',
    '沙滩音乐节入口',
    '海景摩天轮广场',
    '渔人码头海鲜城',
  ],
  mountain_airport: [
    'T3 国际出发 6 号门',
    '云顶观星露营基地',
    '盘山茶园服务区',
    '航空物流产业园',
    '山涧温泉民宿村',
    '机场 VIP 贵宾楼',
  ],
};

/** 按区域与时段抽取动态天气 */
export function rollWeatherForZone(zoneId: MapZoneId, periodId: TimePeriodId, rng: () => number = Math.random): WeatherType {
  const r = rng();
  if (zoneId === 'coastal') {
    if (r < 0.38) return 'rain';
    return 'clear';
  }
  if (zoneId === 'mountain_airport') {
    if (r < 0.42) return 'fog';
    if (r < 0.62) return 'rain';
    return 'clear';
  }
  if (periodId === 'midnight') {
    if (r < 0.25) return 'rain';
    if (r < 0.35) return 'fog';
    return 'clear';
  }
  if (r < 0.16) return 'rain';
  return 'clear';
}

export const WEATHER_LABELS: Record<WeatherType, { icon: string; name: string; gripPenalty: string }> = {
  clear: { icon: '☀️', name: '晴朗', gripPenalty: '抓地正常' },
  rain: { icon: '🌧️', name: '阵雨湿滑', gripPenalty: '刹车距离 +25%' },
  fog: { icon: '🌫️', name: '山路薄雾', gripPenalty: '远景能见度降低' },
};
