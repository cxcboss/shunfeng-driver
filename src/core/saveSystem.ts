import { CAR_MAP, CARS, createDefaultUpgrades } from '../data/cars';
import type { CarUpgrades, GearId, SaveState } from '../types';

export const SAVE_VERSION = 2;
const PRIMARY_KEY = 'shunfeng_driver_save_v1';
const BACKUP_KEY = 'shunfeng_driver_save_v1_bak';

/** 成就列表定义 */
export interface AchievementDef {
  id: string;
  name: string;
  icon: string;
  desc: string;
}

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'first_trip', name: '首单开张', icon: '🎉', desc: '顺利完成职业生涯第 1 笔顺风车订单' },
  { id: 'five_star_streak', name: '口碑大王', icon: '🌟', desc: '司机综合评分达到 4.80 星及以上' },
  { id: 'rich_driver', name: '万元户司机', icon: '💰', desc: '手头现金一次性突破 ¥10,000' },
  { id: 'carpool_master', name: '顺风拼单王', icon: '🤝', desc: '成功完成一单途中顺路拼车' },
  { id: 'new_car_owner', name: '喜提新车', icon: '🚗', desc: '在车行购入自己的第 2 辆座驾' },
  { id: 'supercar_legend', name: '霓虹超跑传说', icon: '🏎️', desc: '购入终极座驾「霓虹 GT 顺风超跑」' },
  { id: 'clean_cop', name: '文明标兵', icon: '👮', desc: '载着便衣交警零违章顺利送达' },
  { id: 'all_zones', name: '全城活地图', icon: '🗺️', desc: '解锁全部 5 大城市区域地图' },
];

/** 创建全新的初始存档 */
export function createInitialSave(): SaveState {
  const defaultCar = CARS[0];
  return {
    version: SAVE_VERSION,
    money: 450,
    rating: 4.2,
    ratingCount: 5,
    licensePoints: 12,
    completedTrips: 0,
    failedTrips: 0,
    totalKm: 0,
    lifetimeEarnings: 0,
    ownedCars: [defaultCar.id],
    currentCarId: defaultCar.id,
    carDurability: {
      [defaultCar.id]: defaultCar.maxDurability,
    },
    carUpgrades: {
      [defaultCar.id]: createDefaultUpgrades(),
    },
    ownedGears: [],
    day: 1,
    periodIndex: 0, // 从早高峰开始体验都市脉搏
    tripsInPeriod: 0,
    viralBoostTrips: 0,
    reviews: [],
    achievements: [],
    controlMode: 'wheel',
    cameraMode: 'chase',
    muted: false,
    reducedShake: false,
  };
}

/** 校验并修复反序列化后的存档字段，防止外部损坏导致崩溃 */
export function sanitizeSave(raw: unknown): SaveState | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const version = Number(obj.version);
  if (!Number.isFinite(version) || version < 1 || version > SAVE_VERSION) {
    return null;
  }

  const base = createInitialSave();
  const ownedCars = Array.isArray(obj.ownedCars)
    ? (obj.ownedCars.filter((id): id is string => typeof id === 'string' && Boolean(CAR_MAP[id])) as string[])
    : base.ownedCars;
  if (ownedCars.length === 0) ownedCars.push(CARS[0].id);

  const currentCarId =
    typeof obj.currentCarId === 'string' && ownedCars.includes(obj.currentCarId)
      ? obj.currentCarId
      : ownedCars[0];

  const carDurability: Record<string, number> = {};
  const carUpgrades: Record<string, CarUpgrades> = {};
  const rawDur = (obj.carDurability && typeof obj.carDurability === 'object' ? obj.carDurability : {}) as Record<string, unknown>;
  const rawUpg = (obj.carUpgrades && typeof obj.carUpgrades === 'object' ? obj.carUpgrades : {}) as Record<string, unknown>;

  for (const carId of ownedCars) {
    const def = CAR_MAP[carId];
    const u = (rawUpg[carId] && typeof rawUpg[carId] === 'object' ? rawUpg[carId] : {}) as Record<string, unknown>;
    const normalizedUpg: CarUpgrades = {
      engine: clampInt(u.engine, 0, 5, 0),
      tires: clampInt(u.tires, 0, 5, 0),
      brakes: clampInt(u.brakes, 0, 5, 0),
      bumper: clampInt(u.bumper, 0, 5, 0),
      interior: clampInt(u.interior, 0, 5, 0),
    };
    carUpgrades[carId] = normalizedUpg;
    const maxDur = def.maxDurability + normalizedUpg.bumper * 18;
    carDurability[carId] = clampNumber(rawDur[carId], 0, maxDur, maxDur);
  }

  const ownedGears = Array.isArray(obj.ownedGears)
    ? (obj.ownedGears.filter((g): g is GearId => typeof g === 'string') as GearId[])
    : [];

  return {
    version: SAVE_VERSION,
    money: Math.round(clampNumber(obj.money, -999999, 99999999, base.money)),
    rating: Number(clampNumber(obj.rating, 1.0, 5.0, base.rating).toFixed(2)),
    ratingCount: clampInt(obj.ratingCount, 1, 999999, base.ratingCount),
    licensePoints: clampInt(obj.licensePoints, 0, 12, base.licensePoints),
    completedTrips: clampInt(obj.completedTrips, 0, 999999, base.completedTrips),
    failedTrips: clampInt(obj.failedTrips, 0, 999999, base.failedTrips),
    totalKm: Number(clampNumber(obj.totalKm, 0, 9999999, base.totalKm).toFixed(2)),
    lifetimeEarnings: Math.round(clampNumber(obj.lifetimeEarnings, 0, 999999999, base.lifetimeEarnings)),
    ownedCars,
    currentCarId,
    carDurability,
    carUpgrades,
    ownedGears,
    day: clampInt(obj.day, 1, 99999, base.day),
    periodIndex: clampInt(obj.periodIndex, 0, 3, base.periodIndex),
    tripsInPeriod: clampInt(obj.tripsInPeriod, 0, 10, base.tripsInPeriod),
    viralBoostTrips: clampInt(obj.viralBoostTrips, 0, 99, base.viralBoostTrips),
    reviews: Array.isArray(obj.reviews) ? obj.reviews.slice(0, 24) : [],
    achievements: Array.isArray(obj.achievements)
      ? obj.achievements.filter((a): a is string => typeof a === 'string')
      : [],
    controlMode: obj.controlMode === 'buttons' ? 'buttons' : 'wheel',
    cameraMode: version >= 2 && obj.cameraMode === 'cockpit' ? 'cockpit' : 'chase',
    muted: Boolean(obj.muted),
    reducedShake: Boolean(obj.reducedShake),
  };
}

/** 原子双写保存至 localStorage（先备旧档再写新档） */
export function saveGameState(state: SaveState, storage?: Storage): boolean {
  const store = storage ?? getSafeStorage();
  if (!store) return false;
  try {
    const serialized = JSON.stringify({ ...state, version: SAVE_VERSION });
    const prev = store.getItem(PRIMARY_KEY);
    if (prev) {
      store.setItem(BACKUP_KEY, prev);
    }
    store.setItem(PRIMARY_KEY, serialized);
    return true;
  } catch {
    return false;
  }
}

/** 防御性读取：主档损坏时自动回退读取备份档 */
export function loadGameState(storage?: Storage): SaveState {
  const store = storage ?? getSafeStorage();
  if (!store) return createInitialSave();

  for (const key of [PRIMARY_KEY, BACKUP_KEY]) {
    try {
      const raw = store.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      const valid = sanitizeSave(parsed);
      if (valid) return valid;
    } catch {
      // 尝试下一个备份键
    }
  }
  return createInitialSave();
}

/** 清除存档并重置 */
export function resetGameState(storage?: Storage): SaveState {
  const store = storage ?? getSafeStorage();
  if (store) {
    try {
      store.removeItem(PRIMARY_KEY);
      store.removeItem(BACKUP_KEY);
    } catch {
      // 忽略无权限环境
    }
  }
  return createInitialSave();
}

function getSafeStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  return Math.round(clampNumber(value, min, max, fallback));
}
