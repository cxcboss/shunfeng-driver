import { CAR_MAP, getDriverRank, getEffectiveCarStats, UPGRADE_MAP } from '../data/cars';
import { MAP_ZONE_MAP, MAP_ZONES, TIME_PERIODS, ZONE_LANDMARKS } from '../data/maps';
import { generateReviewComment, PASSENGERS, RIVAL_DRIVER_NAMES } from '../data/passengers';
import type {
  CarpoolOffer,
  CarTier,
  MapZoneId,
  PassengerArchetype,
  PenaltyRecord,
  RideOrder,
  SaveState,
  TripSummary,
  UpgradeSlotId,
} from '../types';

const TIER_ORDER: CarTier[] = ['economy', 'comfort', 'electric', 'taxi', 'luxury', 'supercar'];

/** 判断车辆档次是否满足乘客最低要求 */
export function meetsCarTier(carTier: CarTier, required?: CarTier): boolean {
  if (!required) return true;
  return TIER_ORDER.indexOf(carTier) >= TIER_ORDER.indexOf(required);
}

/** 获取当前已解锁的城市地图区域 */
export function getUnlockedZones(completedTrips: number) {
  return MAP_ZONES.filter((z) => completedTrips >= z.unlockTrips);
}

/** 计算升级某改装件所需费用 */
export function getUpgradeCost(slotId: UpgradeSlotId, currentLevel: number): number {
  const def = UPGRADE_MAP[slotId];
  if (currentLevel >= def.maxLevel) return 0;
  return Math.round(def.baseCost * Math.pow(def.costMultiplier, currentLevel));
}

/** 计算修车补满耐久的费用 */
export function getRepairCost(state: SaveState, carId = state.currentCarId): number {
  const car = CAR_MAP[carId];
  const upgrades = state.carUpgrades[carId];
  const stats = getEffectiveCarStats(carId, upgrades);
  const currentDur = state.carDurability[carId] ?? stats.maxDurability;
  const missing = Math.max(0, stats.maxDurability - currentDur);
  if (missing <= 0) return 0;
  // 豪车修车贵，五菱极便宜
  const tierFactor = 0.7 + TIER_ORDER.indexOf(car.tier) * 0.38;
  return Math.max(25, Math.round(missing * 2.1 * tierFactor));
}

/**
 * 计算抢单成功率（核心玩法：评分越高、车越好、带抢单装备越稳，
 * 但高价爆单竞争极其激烈，存在真实随机性，好单不一定抢得到！）
 */
export function computeGrabChance(state: SaveState, order: RideOrder): number {
  const car = CAR_MAP[state.currentCarId];
  const rank = getDriverRank(state.completedTrips, state.rating);

  // 不同竞争热度的基础成功率
  let chance = order.competitionHeat === 1 ? 0.86 : order.competitionHeat === 2 ? 0.61 : 0.36;

  // 评分影响：相比订单推荐评分高出越多，派单权重越大；低于推荐评分则大打折扣
  const ratingDiff = state.rating - order.recommendedRating;
  chance += ratingDiff * 0.22;

  // 车辆档次 + 司机段位加权
  chance += car.grabBonus * 0.85;
  chance += rank.grabBonus;

  // 5G 抢单外挂支架加成
  if (state.ownedGears.includes('grab_5g_rig')) {
    chance += 0.22;
  }

  // 网红直播带货热度期间大幅提升抢单权重
  if (state.viralBoostTrips > 0) {
    chance += 0.14;
  }

  // 即使是顶级配置，爆单神单也保留至少 6% 被卷王截胡的刺激随机性
  const maxCap = order.competitionHeat === 3 ? 0.92 : order.competitionHeat === 2 ? 0.96 : 0.99;
  return Number(Math.max(0.12, Math.min(maxCap, chance)).toFixed(3));
}

/** 执行一次抢单判定（含手速脉冲奖励 timingBonus: -0.05..+0.12） */
export function attemptGrabOrder(
  state: SaveState,
  order: RideOrder,
  timingBonus = 0,
  rng: () => number = Math.random
): {
  success: boolean;
  chance: number;
  rivalName?: string;
  reason?: string;
} {
  const baseChance = computeGrabChance(state, order);
  const finalChance = Math.max(0.08, Math.min(0.98, baseChance + timingBonus));
  const roll = rng();

  if (roll <= finalChance) {
    return { success: true, chance: finalChance };
  }

  const rivalName = RIVAL_DRIVER_NAMES[Math.floor(rng() * RIVAL_DRIVER_NAMES.length)];
  const reason =
    state.rating < order.recommendedRating
      ? `评分低于推荐值 (${order.recommendedRating.toFixed(1)}⭐)，平台优先派给了【${rivalName}】！`
      : `手慢 0.03 秒！该神单已被同行卷王【${rivalName}】闪电抢走！`;

  return {
    success: false,
    chance: finalChance,
    rivalName,
    reason,
  };
}

/** 生成抢单大厅的一个实时顺风车订单 */
export function generateRideOrder(
  state: SaveState,
  nowMs: number,
  forceZoneId?: MapZoneId,
  rng: () => number = Math.random
): RideOrder {
  const unlockedZones = getUnlockedZones(state.completedTrips);
  const zone = forceZoneId
    ? MAP_ZONE_MAP[forceZoneId]
    : unlockedZones[Math.floor(rng() * unlockedZones.length)];
  const period = TIME_PERIODS[state.periodIndex % TIME_PERIODS.length];
  const car = CAR_MAP[state.currentCarId];

  // 挑选符合条件且偏向当前时段的乘客
  const eligible = PASSENGERS.filter((p) => meetsCarTier(car.tier, p.minCarTier));
  const preferred = eligible.filter(
    (p) => !p.preferredPeriods || p.preferredPeriods.includes(period.id)
  );
  const pool = preferred.length > 0 && rng() < 0.72 ? preferred : eligible;
  const passenger: PassengerArchetype = pool[Math.floor(rng() * pool.length)];

  // 起点与终点地标
  const landmarks = ZONE_LANDMARKS[zone.id];
  const pickupIdx = Math.floor(rng() * landmarks.length);
  let dropoffIdx = Math.floor(rng() * landmarks.length);
  if (dropoffIdx === pickupIdx) {
    dropoffIdx = (pickupIdx + 1) % landmarks.length;
  }

  // 距离与限时设计（单局驾驶约 40-75 秒，手机碎片节奏极佳）
  const isLongZone = zone.id === 'mountain_airport' || zone.id === 'viaduct';
  const pickupDistance = Math.round((260 + rng() * 240) / 10) * 10; // 260m - 500m
  const tripDistance = Math.round(((isLongZone ? 1150 : 760) + rng() * (isLongZone ? 650 : 480)) / 10) * 10;

  // 是否是高价神单 / 爆单
  const isPremium =
    passenger.tipPotential === 'whale' ||
    passenger.trait === 'vip_picky' ||
    zone.id === 'mountain_airport' ||
    rng() < 0.24;

  // 竞争热度
  let competitionHeat: 1 | 2 | 3 = 1;
  if (isPremium) {
    competitionHeat = rng() < 0.72 ? 3 : 2;
  } else if (period.fareMultiplier >= 1.3 || rng() < 0.42) {
    competitionHeat = 2;
  }

  // 推荐评分
  const recommendedRating =
    competitionHeat === 3
      ? Number((4.35 + rng() * 0.45).toFixed(1))
      : competitionHeat === 2
      ? Number((3.85 + rng() * 0.45).toFixed(1))
      : Number((3.2 + rng() * 0.5).toFixed(1));

  // 基础车费计算
  const distFactor = (pickupDistance * 0.35 + tripDistance) / 1000;
  const zoneBonus =
    zone.id === 'mountain_airport'
      ? 1.48
      : zone.id === 'cbd'
      ? 1.25
      : zone.id === 'coastal'
      ? 1.22
      : zone.id === 'viaduct'
      ? 1.18
      : 1.0;
  const premiumBonus = isPremium ? 1.38 : 1.0;
  const baseFare = Math.round((42 + distFactor * 88) * zoneBonus * premiumBonus);

  // 溢价倍率
  const surgeMultiplier = Number((period.fareMultiplier * (isPremium ? 1.12 : 1.0)).toFixed(2));
  const estimatedFare = Math.round(baseFare * surgeMultiplier);

  // 计算合理且带紧迫感的限时（考虑区域平均限速与是否急单）
  const avgSpeedMs = (zone.speedLimit * 0.62) / 3.6;
  const rushFactor = passenger.trait === 'rush' ? 0.84 : 1.06;
  const radioBonus = state.ownedGears.includes('hifi_radio') ? 1.08 : 1.0;

  const pickupTimeLimit = Math.max(18, Math.round((pickupDistance / avgSpeedMs) * 1.45 * rushFactor));
  const tripTimeLimit = Math.max(30, Math.round((tripDistance / avgSpeedMs) * 1.42 * rushFactor * radioBonus));

  // 订单标签
  const tags: string[] = [];
  if (competitionHeat === 3) tags.push('🔥 爆单神价');
  else if (competitionHeat === 2) tags.push('⚡ 热门抢手');
  else tags.push('🟢 顺路好单');

  if (period.fareMultiplier > 1.0) {
    tags.push(`${period.name} ${period.fareMultiplier.toFixed(1)}x`);
  }
  if (passenger.trait === 'rush') tags.push('⏱️ 急单');
  if (isPremium) tags.push('💎 高打赏潜质');

  // 订单在抢单大厅停留 10~20 秒，模拟真实手慢无
  const lifeSeconds = competitionHeat === 3 ? 9 + rng() * 5 : competitionHeat === 2 ? 13 + rng() * 6 : 18 + rng() * 8;

  return {
    id: `ord_${nowMs}_${Math.floor(rng() * 100000)}`,
    zoneId: zone.id,
    pickupName: landmarks[pickupIdx],
    dropoffName: landmarks[dropoffIdx],
    passenger,
    pickupDistance,
    tripDistance,
    pickupTimeLimit,
    tripTimeLimit,
    baseFare,
    surgeMultiplier,
    estimatedFare,
    competitionHeat,
    recommendedRating,
    createdAt: nowMs,
    expiresAt: nowMs + Math.round(lifeSeconds * 1000),
    tags,
    isPremium,
    canCarpool: passenger.trait !== 'vip_picky' && passenger.trait !== 'cop_undercover',
  };
}

/** 生成途中“顺路拼单”邀约 */
export function generateCarpoolOffer(zoneId: MapZoneId, mainOrder: RideOrder, rng: () => number = Math.random): CarpoolOffer {
  const landmarks = ZONE_LANDMARKS[zoneId];
  const dropoffName = landmarks[Math.floor(rng() * landmarks.length)];
  const candidates = PASSENGERS.filter(
    (p) => p.id !== mainOrder.passenger.id && p.trait !== 'cop_undercover' && p.trait !== 'vip_picky'
  );
  const passenger = candidates[Math.floor(rng() * candidates.length)];
  const extraDistance = Math.round((320 + rng() * 240) / 10) * 10;
  const bonusFare = Math.round(78 + (extraDistance / 1000) * 115);

  return {
    id: `cp_${Date.now()}_${Math.floor(rng() * 9999)}`,
    passenger,
    dropoffName,
    extraDistance,
    bonusFare,
    extraTimeLimit: 24,
    ttl: 8,
  };
}

/** 计算一次违章或撞车的赔付金额与扣分（自动应用百万商业险减免） */
export function createPenaltyRecord(
  type: PenaltyRecord['type'],
  ownedGears: SaveState['ownedGears'],
  timestamp = Date.now()
): PenaltyRecord {
  const hasInsurance = ownedGears.includes('insurance_pro');
  const insuranceMult = hasInsurance ? 0.4 : 1.0;

  switch (type) {
    case 'red_light':
      return { type, label: '闯红灯抓拍', fine: 200, licensePoints: 6, timestamp };
    case 'speeding':
      return { type, label: '电子眼超速抓拍', fine: 160, licensePoints: 3, timestamp };
    case 'horn_quiet':
      return { type, label: '禁鸣区乱按喇叭', fine: 80, licensePoints: 1, timestamp };
    case 'pickup_late':
      return { type, label: '接驾等待超时违约', fine: 90, licensePoints: 0, timestamp };
    case 'dropoff_late':
      return { type, label: '送达超时延误赔付', fine: 110, licensePoints: 0, timestamp };
    case 'crash_barrier':
      return {
        type,
        label: '刮蹭市政护栏赔付',
        fine: Math.round(95 * insuranceMult),
        licensePoints: 0,
        timestamp,
      };
    case 'crash_normal':
      return {
        type,
        label: hasInsurance ? '刮蹭私家车(商业险减免60%)' : '追尾/刮蹭私家车定责赔偿',
        fine: Math.round(280 * insuranceMult),
        licensePoints: 1,
        timestamp,
      };
    case 'crash_ebike':
      return {
        type,
        label: hasInsurance ? '剐蹭电瓶车(商业险减免60%)' : '剐蹭外卖电瓶车赔偿+餐损',
        fine: Math.round(380 * insuranceMult),
        licensePoints: 2,
        timestamp,
      };
    case 'crash_luxury':
      return {
        type,
        label: hasInsurance ? '撞上天价豪车(商业险救命减免60%!)' : '惨撞天价豪车！定损天价赔付',
        fine: Math.round(1280 * insuranceMult),
        licensePoints: 2,
        timestamp,
      };
  }
}

/** 结算完整一趟行程的财务、星级、评价与彩蛋 */
export function settleTrip(params: {
  state: SaveState;
  order: RideOrder;
  success: boolean;
  failReason?: string;
  comfortScore: number;
  penalties: PenaltyRecord[];
  eventMoneyDelta: number;
  eventTipBonus: number;
  nearMissCount: number;
  carpoolCompleted: boolean;
  carpoolBonus: number;
  eventsTriggered: number;
  rng?: () => number;
}): TripSummary {
  const {
    state,
    order,
    success,
    failReason,
    comfortScore,
    penalties,
    eventMoneyDelta,
    eventTipBonus,
    nearMissCount,
    carpoolCompleted,
    carpoolBonus,
    eventsTriggered,
    rng = Math.random,
  } = params;

  const stats = getEffectiveCarStats(state.currentCarId, state.carUpgrades[state.currentCarId]);
  const totalFines = penalties.reduce((sum, p) => sum + p.fine, 0);
  const totalLicenseLost = penalties.reduce((sum, p) => sum + p.licensePoints, 0);
  const totalKm = (order.pickupDistance + order.tripDistance + (carpoolCompleted ? 350 : 0)) / 1000;
  const fuelCost = Math.round(totalKm * 14 * stats.car.fuelCostFactor);

  const hadRedLight = penalties.some((p) => p.type === 'red_light');
  const hadSpeeding = penalties.some((p) => p.type === 'speeding');
  const hadCrash = penalties.some((p) => p.type.startsWith('crash_'));
  const hadLate = penalties.some((p) => p.type === 'pickup_late' || p.type === 'dropoff_late');

  if (!success) {
    const netProfit = eventMoneyDelta - totalFines - fuelCost;
    return {
      order,
      carpoolCompleted: false,
      carpoolBonus: 0,
      success: false,
      failReason: failReason ?? '行程被迫中断',
      baseFare: 0,
      surgeBonus: 0,
      tipAmount: 0,
      eventMoneyDelta,
      fuelCost,
      penalties,
      totalFines,
      totalLicenseLost,
      netProfit,
      stars: 1,
      comfortScore: Math.max(0, Math.round(comfortScore)),
      reviewComment: failReason ? `【行程中断】${failReason}，乘客气冲冲转乘了别人的车。` : '订单未能完成，差评！',
      dashcamSavedRating: false,
      nearMissCount,
      eventsTriggered,
    };
  }

  // 计算评价星级 (1-5)
  let rawStars = 5.0;
  if (comfortScore < 85) rawStars -= (85 - comfortScore) / 28;
  if (hadRedLight) rawStars -= 1.2;
  if (hadSpeeding) rawStars -= 0.5;
  if (hadCrash) rawStars -= 1.5;
  if (hadLate) rawStars -= 0.9;
  if (order.passenger.trait === 'vip_picky' && stats.comfort < 75) rawStars -= 0.5;

  let stars = Math.max(1, Math.min(5, Math.round(rawStars)));

  // 4K 行车记录仪防恶意低评保护：在没有发生撞车和闯红灯的情况下，若意外掉到 3 星及以下，可触发申诉保护！
  let dashcamSavedRating = false;
  if (stars <= 3 && !hadCrash && !hadRedLight && state.ownedGears.includes('dashcam_4k') && rng() < 0.75) {
    stars = 5;
    dashcamSavedRating = true;
  }

  // 便衣交警彩蛋奖励 / 惩罚
  let undercoverCopBonus = 0;
  if (order.passenger.trait === 'cop_undercover') {
    if (!hadRedLight && !hadSpeeding && !hadCrash) {
      undercoverCopBonus = 220;
      stars = 5;
    } else {
      stars = 1;
    }
  }

  // 计算小费打赏
  const baseFare = order.baseFare;
  const surgeBonus = Math.max(0, order.estimatedFare - baseFare);
  let tipAmount = eventTipBonus + undercoverCopBonus;

  if (stars >= 4) {
    const potentialBase =
      order.passenger.tipPotential === 'whale'
        ? 110
        : order.passenger.tipPotential === 'high'
        ? 60
        : order.passenger.tipPotential === 'medium'
        ? 28
        : 12;

    const luxuryMult =
      stats.car.tier === 'supercar' ? 1.8 : stats.car.tier === 'luxury' ? 1.55 : stats.car.tier === 'taxi' ? 1.15 : 1.0;
    const viralMult = state.viralBoostTrips > 0 ? 1.5 : 1.0;
    const tipChance = Math.min(0.95, (stars === 5 ? 0.65 : 0.3) + stats.tipBonusRate);

    if (rng() < tipChance) {
      tipAmount += Math.round(potentialBase * luxuryMult * viralMult * (0.8 + rng() * 0.5));
    }
  }

  const netProfit =
    baseFare +
    surgeBonus +
    (carpoolCompleted ? carpoolBonus : 0) +
    tipAmount +
    eventMoneyDelta -
    fuelCost -
    totalFines;

  const reviewComment = generateReviewComment({
    stars,
    trait: order.passenger.trait,
    hadRedLight,
    hadSpeeding,
    hadCrash,
    nearMissCount,
    carpoolCompleted,
    dashcamSaved: dashcamSavedRating,
  });

  return {
    order,
    carpoolCompleted,
    carpoolBonus: carpoolCompleted ? carpoolBonus : 0,
    success: true,
    baseFare,
    surgeBonus,
    tipAmount,
    eventMoneyDelta,
    fuelCost,
    penalties,
    totalFines,
    totalLicenseLost,
    netProfit,
    stars,
    comfortScore: Math.max(0, Math.min(100, Math.round(comfortScore))),
    reviewComment,
    dashcamSavedRating,
    nearMissCount,
    eventsTriggered,
    undercoverCopBonus: undercoverCopBonus > 0 ? undercoverCopBonus : undefined,
  };
}

/** 将结算结果写回玩家存档（含推进昼夜时段、评价墙与成就解锁） */
export function applyTripSummaryToSave(
  state: SaveState,
  summary: TripSummary,
  remainingDurability: number,
  bonusLicenseDelta = 0,
  viralBoostGained = 0
): { nextState: SaveState; newlyUnlockedAchievements: string[] } {
  const period = TIME_PERIODS[state.periodIndex % TIME_PERIODS.length];
  const zone = MAP_ZONE_MAP[summary.order.zoneId];

  // 平滑更新综合评分（最近单权重略高，让玩家有明确反馈）
  const effectiveWindow = Math.min(state.ratingCount, 14);
  const newRating = Number(
    ((state.rating * effectiveWindow + summary.stars) / (effectiveWindow + 1)).toFixed(2)
  );

  // 更新昼夜进度：每完成或尝试 2 单推进到下个时段，形成早高峰->平峰->晚高峰->午夜的真实一天循环
  let tripsInPeriod = state.tripsInPeriod + 1;
  let periodIndex = state.periodIndex;
  let day = state.day;
  if (tripsInPeriod >= 2) {
    tripsInPeriod = 0;
    periodIndex = (periodIndex + 1) % TIME_PERIODS.length;
    if (periodIndex === 0) {
      day += 1;
    }
  }

  const tripKm =
    (summary.order.pickupDistance + summary.order.tripDistance + (summary.carpoolCompleted ? 350 : 0)) / 1000;

  const newReview = {
    id: `rev_${Date.now()}`,
    passengerName: summary.order.passenger.name,
    passengerAvatar: summary.order.passenger.avatar,
    passengerRole: summary.order.passenger.role,
    stars: summary.stars,
    comment: summary.reviewComment,
    zoneName: zone.name,
    netProfit: summary.netProfit,
    day: state.day,
    periodName: period.name,
  };

  const nextLicense = Math.max(0, Math.min(12, state.licensePoints - summary.totalLicenseLost + bonusLicenseDelta));
  const nextMoney = state.money + summary.netProfit;
  const nextCompleted = state.completedTrips + (summary.success ? 1 : 0);

  const nextState: SaveState = {
    ...state,
    money: nextMoney,
    rating: Math.max(1.0, Math.min(5.0, newRating)),
    ratingCount: state.ratingCount + 1,
    licensePoints: nextLicense,
    completedTrips: nextCompleted,
    failedTrips: state.failedTrips + (summary.success ? 0 : 1),
    totalKm: Number((state.totalKm + tripKm).toFixed(2)),
    lifetimeEarnings: state.lifetimeEarnings + Math.max(0, summary.netProfit),
    carDurability: {
      ...state.carDurability,
      [state.currentCarId]: Math.max(5, Math.round(remainingDurability)),
    },
    day,
    periodIndex,
    tripsInPeriod,
    viralBoostTrips: Math.max(0, state.viralBoostTrips - 1) + viralBoostGained,
    reviews: [newReview, ...state.reviews].slice(0, 20),
    achievements: [...state.achievements],
  };

  // 成就检测
  const newlyUnlockedAchievements: string[] = [];
  const unlock = (id: string) => {
    if (!nextState.achievements.includes(id)) {
      nextState.achievements.push(id);
      newlyUnlockedAchievements.push(id);
    }
  };

  if (nextCompleted >= 1) unlock('first_trip');
  if (nextState.rating >= 4.8) unlock('five_star_streak');
  if (nextState.money >= 10000) unlock('rich_driver');
  if (summary.carpoolCompleted) unlock('carpool_master');
  if (nextState.ownedCars.length >= 2) unlock('new_car_owner');
  if (nextState.ownedCars.includes('neon_gt')) unlock('supercar_legend');
  if (summary.undercoverCopBonus && summary.undercoverCopBonus > 0) unlock('clean_cop');
  if (getUnlockedZones(nextCompleted).length >= MAP_ZONES.length) unlock('all_zones');

  return { nextState, newlyUnlockedAchievements };
}
