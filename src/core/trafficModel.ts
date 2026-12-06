import { MAP_ZONE_MAP, TIME_PERIOD_MAP } from '../data/maps';
import type { MapZoneId, TimePeriodId } from '../types';

/** 社会车辆类型 */
export type TrafficVehicleKind = 'sedan' | 'suv' | 'ebike' | 'truck' | 'luxury' | 'taxi_npc';

export interface TrafficCarSpec {
  kind: TrafficVehicleKind;
  name: string;
  width: number;
  length: number;
  baseSpeedKmh: number;
  color: string;
  accentColor: string;
  isLuxury: boolean;
  isEbike: boolean;
}

/** 社会车辆池（包含天价金色警示豪车与灵活电瓶车） */
const NORMAL_COLORS = ['#64748b', '#94a3b8', '#3b82f6', '#10b981', '#e2e8f0', '#6366f1', '#f97316'];
const LUXURY_COLORS = ['#f59e0b', '#be123c', '#0f172a', '#d97706'];

/** 计算指定地图+时段下的动态交通参数 */
export function getTrafficProfile(zoneId: MapZoneId, periodId: TimePeriodId) {
  const zone = MAP_ZONE_MAP[zoneId];
  const period = TIME_PERIOD_MAP[periodId];

  // 车流综合密度系数（早晚高峰明显密集，午夜畅通）
  const density = zone.baseTraffic * period.trafficMultiplier;

  // 车辆生成最小时间间隔（秒），越高密度越紧凑但始终留有可穿插缝隙
  const spawnIntervalSec = Math.max(0.52, Math.min(2.1, 1.38 / density));

  // 同时存在的最大 NPC 车辆数（结合车道数）
  const maxActiveCars = Math.min(13, Math.max(4, Math.round(zone.lanes * 2.1 * density)));

  // 拥堵度描述（给 UI 显示：畅通/缓行/拥堵/爆堵）
  let congestionLabel = '畅通';
  let congestionColor = '#10b981';
  if (density >= 1.55) {
    congestionLabel = '极度拥堵';
    congestionColor = '#ef4444';
  } else if (density >= 1.25) {
    congestionLabel = '高峰缓行';
    congestionColor = '#f97316';
  } else if (density >= 0.95) {
    congestionLabel = '车流适中';
    congestionColor = '#eab308';
  }

  return {
    zone,
    period,
    density,
    spawnIntervalSec,
    maxActiveCars,
    congestionLabel,
    congestionColor,
    aggressiveLaneChangeRate: period.aggressiveTrafficRate,
    avgTrafficSpeedKmh: Math.round(zone.speedLimit * (density >= 1.45 ? 0.54 : density >= 1.1 ? 0.66 : 0.76)),
  };
}

/** 按当前区域特性随机生成一辆社会车辆规格 */
export function rollTrafficCarSpec(zoneId: MapZoneId, periodId: TimePeriodId, rng: () => number = Math.random): TrafficCarSpec {
  const zone = MAP_ZONE_MAP[zoneId];
  const profile = getTrafficProfile(zoneId, periodId);
  const r = rng();

  // 豪车（撞上天价赔偿，渲染时会有醒目的金色警示光环/标签）
  if (r < zone.luxuryCarRate) {
    return {
      kind: 'luxury',
      name: '豪车',
      width: 34,
      length: 66,
      baseSpeedKmh: Math.max(38, profile.avgTrafficSpeedKmh * (1.02 + rng() * 0.25)),
      color: LUXURY_COLORS[Math.floor(rng() * LUXURY_COLORS.length)],
      accentColor: '#fde047',
      isLuxury: true,
      isEbike: false,
    };
  }

  // 夜市/滨海高发：外卖电瓶车（窄、慢、喜欢钻缝）
  if (r < zone.luxuryCarRate + zone.hazardRate * 0.55 && zoneId !== 'viaduct' && zoneId !== 'mountain_airport') {
    return {
      kind: 'ebike',
      name: '电瓶车',
      width: 19,
      length: 34,
      baseSpeedKmh: 26 + rng() * 14,
      color: '#facc15',
      accentColor: '#38bdf8',
      isLuxury: false,
      isEbike: true,
    };
  }

  // 盘山/高架高发：重型大货车/公交（长且慢，需鸣笛或变道超车）
  if (r < zone.luxuryCarRate + zone.hazardRate * 0.85) {
    return {
      kind: 'truck',
      name: '大货车',
      width: 38,
      length: 92,
      baseSpeedKmh: Math.max(30, profile.avgTrafficSpeedKmh * 0.72),
      color: '#475569',
      accentColor: '#fb923c',
      isLuxury: false,
      isEbike: false,
    };
  }

  // 同行出租车
  if (r > 0.88) {
    return {
      kind: 'taxi_npc',
      name: '同行车',
      width: 32,
      length: 60,
      baseSpeedKmh: Math.max(36, profile.avgTrafficSpeedKmh * (0.95 + rng() * 0.2)),
      color: '#eab308',
      accentColor: '#1e293b',
      isLuxury: false,
      isEbike: false,
    };
  }

  // 普通私家车 / SUV
  const isSuv = rng() < 0.36;
  return {
    kind: isSuv ? 'suv' : 'sedan',
    name: isSuv ? 'SUV' : '私家车',
    width: isSuv ? 35 : 31,
    length: isSuv ? 66 : 58,
    baseSpeedKmh: Math.max(32, profile.avgTrafficSpeedKmh * (0.8 + rng() * 0.34)),
    color: NORMAL_COLORS[Math.floor(rng() * NORMAL_COLORS.length)],
    accentColor: '#cbd5e1',
    isLuxury: false,
    isEbike: false,
  };
}

/** 根据周期时间计算红绿灯当前状态（总周期 16 秒：绿 8.5s -> 黄 2.2s -> 红 5.3s） */
export function evaluateTrafficLightPhase(timeSec: number, phaseOffset: number): {
  state: 'green' | 'yellow' | 'red';
  countdown: number;
} {
  const cycle = 16.0;
  const greenDur = 8.5;
  const yellowDur = 2.2;
  const t = ((timeSec + phaseOffset) % cycle + cycle) % cycle;

  if (t < greenDur) {
    return { state: 'green', countdown: Math.ceil(greenDur - t) };
  }
  if (t < greenDur + yellowDur) {
    return { state: 'yellow', countdown: Math.ceil(greenDur + yellowDur - t) };
  }
  return { state: 'red', countdown: Math.ceil(cycle - t) };
}
