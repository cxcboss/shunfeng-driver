import { describe, expect, it } from 'vitest';
import { evaluateTrafficLightPhase, getTrafficProfile, rollTrafficCarSpec } from '../src/core/trafficModel';
import { pickRoadEvent } from '../src/data/events';

describe('动态交通路况、昼夜时段与趣事系统', () => {
  it('晚高峰车流密度显著高于午夜，且午夜拥堵等级更畅通', () => {
    const eveningCbd = getTrafficProfile('cbd', 'evening_rush');
    const midnightCbd = getTrafficProfile('cbd', 'midnight');

    expect(eveningCbd.density).toBeGreaterThan(midnightCbd.density * 2);
    expect(eveningCbd.spawnIntervalSec).toBeLessThan(midnightCbd.spawnIntervalSec);
    expect(eveningCbd.congestionLabel).toBe('极度拥堵');
    expect(midnightCbd.congestionLabel).toBe('畅通');
  });

  it('红绿灯周期准确在绿/黄/红之间循环并给出正确倒计时', () => {
    const g = evaluateTrafficLightPhase(0, 0);
    const y = evaluateTrafficLightPhase(9.0, 0);
    const r = evaluateTrafficLightPhase(12.0, 0);

    expect(g.state).toBe('green');
    expect(g.countdown).toBeGreaterThan(0);
    expect(y.state).toBe('yellow');
    expect(r.state).toBe('red');
  });

  it('CBD 更容易刷出豪车，老城夜市刷出电瓶车且不崩溃', () => {
    const cbdLux = rollTrafficCarSpec('cbd', 'midday', () => 0.05);
    expect(cbdLux.isLuxury).toBe(true);

    const marketEbike = rollTrafficCarSpec('night_market', 'evening_rush', () => 0.15);
    expect(marketEbike.isEbike).toBe(true);
  });

  it('趣事事件系统可不重复抽取并正常回退', () => {
    const used = new Set<string>();
    const e1 = pickRoadEvent({ zoneId: 'cbd', periodId: 'midnight', trait: 'party', usedEventIds: used, rng: () => 0 });
    expect(e1).not.toBeNull();
    used.add(e1!.id);

    const e2 = pickRoadEvent({ zoneId: 'cbd', periodId: 'midnight', trait: 'party', usedEventIds: used, rng: () => 0 });
    expect(e2).not.toBeNull();
    expect(e2!.id).not.toBe(e1!.id);
  });
});
