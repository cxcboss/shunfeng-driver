import { describe, expect, it } from 'vitest';
import {
  applyTripSummaryToSave,
  attemptGrabOrder,
  computeGrabChance,
  createPenaltyRecord,
  generateRideOrder,
  getRepairCost,
  getUpgradeCost,
  settleTrip,
} from '../src/core/economy';
import { createInitialSave } from '../src/core/saveSystem';

describe('经济系统与抢单博弈算法', () => {
  it('高评分+好车+5G抢单神装应显著提升抢单成功率，但爆单仍保留随机性', () => {
    const baseState = createInitialSave();
    const order = generateRideOrder(baseState, 1000, 'cbd', () => 0.1);
    order.competitionHeat = 3;
    order.recommendedRating = 4.6;

    const lowChance = computeGrabChance(baseState, order);

    const proState = {
      ...baseState,
      rating: 4.95,
      completedTrips: 26,
      currentCarId: 'neon_gt',
      ownedCars: ['wuling_van', 'neon_gt'],
      ownedGears: ['grab_5g_rig'] as SaveStateGears,
      viralBoostTrips: 2,
    };
    const highChance = computeGrabChance(proState, order);

    expect(highChance).toBeGreaterThan(lowChance + 0.35);
    expect(highChance).toBeLessThanOrEqual(0.92);

    // 验证极端随机值下好单依然可能被截胡
    const missed = attemptGrabOrder(proState, order, 0, () => 0.99);
    expect(missed.success).toBe(false);
    expect(missed.rivalName).toBeTruthy();

    const won = attemptGrabOrder(proState, order, 0, () => 0.05);
    expect(won.success).toBe(true);
  });

  it('百万商业险应将撞车与刮蹭赔付减免 60%，但红灯超速违章不减免', () => {
    const luxuryRaw = createPenaltyRecord('crash_luxury', []);
    const luxuryInsured = createPenaltyRecord('crash_luxury', ['insurance_pro']);
    expect(luxuryRaw.fine).toBe(1280);
    expect(luxuryInsured.fine).toBe(Math.round(1280 * 0.4));

    const redRaw = createPenaltyRecord('red_light', []);
    const redInsured = createPenaltyRecord('red_light', ['insurance_pro']);
    expect(redRaw.fine).toBe(200);
    expect(redInsured.fine).toBe(200);
    expect(redRaw.licensePoints).toBe(6);
  });

  it('完整结算应正确计算拼单、小费、油费、罚款与评分变化，并推进时段与成就', () => {
    const state = createInitialSave();
    const order = generateRideOrder(state, 5000, 'night_market', () => 0.3);
    const fine = createPenaltyRecord('speeding', []);

    const summary = settleTrip({
      state,
      order,
      success: true,
      comfortScore: 92,
      penalties: [fine],
      eventMoneyDelta: 60,
      eventTipBonus: 40,
      nearMissCount: 2,
      carpoolCompleted: true,
      carpoolBonus: 120,
      eventsTriggered: 1,
      rng: () => 0.1,
    });

    expect(summary.success).toBe(true);
    expect(summary.totalFines).toBe(160);
    expect(summary.totalLicenseLost).toBe(3);
    expect(summary.carpoolBonus).toBe(120);
    expect(summary.netProfit).toBe(
      summary.baseFare +
        summary.surgeBonus +
        summary.carpoolBonus +
        summary.tipAmount +
        summary.eventMoneyDelta -
        summary.fuelCost -
        summary.totalFines
    );

    const { nextState, newlyUnlockedAchievements } = applyTripSummaryToSave(state, summary, 90, 0, 2);
    expect(nextState.completedTrips).toBe(1);
    expect(nextState.licensePoints).toBe(9);
    expect(nextState.viralBoostTrips).toBe(2);
    expect(newlyUnlockedAchievements).toContain('first_trip');
    expect(newlyUnlockedAchievements).toContain('carpool_master');
  });

  it('改装与修车费用曲线计算正确', () => {
    const lv0 = getUpgradeCost('engine', 0);
    const lv1 = getUpgradeCost('engine', 1);
    const lvMax = getUpgradeCost('engine', 5);
    expect(lv1).toBeGreaterThan(lv0);
    expect(lvMax).toBe(0);

    const state = createInitialSave();
    expect(getRepairCost(state)).toBe(0);
    state.carDurability[state.currentCarId] = 50;
    expect(getRepairCost(state)).toBeGreaterThan(0);
  });
});

type SaveStateGears = ReturnType<typeof createInitialSave>['ownedGears'];
