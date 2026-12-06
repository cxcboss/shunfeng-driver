import { describe, expect, it } from 'vitest';
import {
  createInitialSave,
  loadGameState,
  resetGameState,
  sanitizeSave,
  SAVE_VERSION,
  saveGameState,
} from '../src/core/saveSystem';

/** 内存模拟 Storage */
function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
  };
}

describe('版本化存档与灾备回退系统', () => {
  it('能正常序列化保存并恢复完整游戏进度', () => {
    const store = createMemoryStorage();
    const state = createInitialSave();
    state.money = 2888;
    state.rating = 4.75;
    state.completedTrips = 7;
    state.ownedGears = ['radar_detector', 'grab_5g_rig'];

    expect(saveGameState(state, store)).toBe(true);
    const loaded = loadGameState(store);

    expect(loaded.version).toBe(SAVE_VERSION);
    expect(loaded.money).toBe(2888);
    expect(loaded.rating).toBe(4.75);
    expect(loaded.completedTrips).toBe(7);
    expect(loaded.ownedGears).toEqual(['radar_detector', 'grab_5g_rig']);
  });

  it('主存档 JSON 损坏时自动回退至备份档', () => {
    const store = createMemoryStorage();
    const s1 = createInitialSave();
    s1.money = 1234;
    saveGameState(s1, store);

    const s2 = { ...s1, money: 5678 };
    saveGameState(s2, store);

    // 破坏主档
    store.setItem('shunfeng_driver_save_v1', '{BROKEN_JSON');
    const recovered = loadGameState(store);
    expect(recovered.money).toBe(1234);
  });

  it('非法超范围字段应被安全钳制且重置后恢复默认初始档', () => {
    const weird = sanitizeSave({
      version: 1,
      money: Number.NaN,
      rating: 99,
      licensePoints: -5,
      ownedCars: ['non_existent_car'],
      currentCarId: 'unknown',
    });

    expect(weird).not.toBeNull();
    expect(weird!.rating).toBe(5);
    expect(weird!.licensePoints).toBe(0);
    expect(weird!.ownedCars).toEqual(['wuling_van']);
    expect(weird!.currentCarId).toBe('wuling_van');

    const store = createMemoryStorage();
    saveGameState(weird!, store);
    const fresh = resetGameState(store);
    expect(fresh.money).toBe(450);
    expect(fresh.licensePoints).toBe(12);
  });
});
