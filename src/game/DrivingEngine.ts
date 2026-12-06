import { audioEngine } from '../core/audio';
import { createPenaltyRecord, generateCarpoolOffer, settleTrip } from '../core/economy';
import { evaluateTrafficLightPhase, getTrafficProfile, rollTrafficCarSpec } from '../core/trafficModel';
import { getEffectiveCarStats } from '../data/cars';
import { pickRoadEvent } from '../data/events';
import { MAP_ZONE_MAP, rollWeatherForZone, TIME_PERIODS } from '../data/maps';
import type {
  CarpoolOffer,
  DrivingHudState,
  MapZoneConfig,
  PenaltyRecord,
  RideOrder,
  RoadEvent,
  RoadEventOption,
  SaveState,
  TimePeriodConfig,
  TripSummary,
  WeatherType,
} from '../types';
import { InputController } from './InputController';
import {
  DrivingRenderer,
  LOGICAL_WIDTH,
  PIXELS_PER_METER,
  PLAYER_SCREEN_Y,
  type RenderFloatingText,
  type RenderIntersection,
  type RenderParticle,
  type RenderQuietZone,
  type RenderSkidMark,
  type RenderSpeedCamera,
  type RenderStopMarker,
  type RenderTrafficCar,
} from './Renderer';

export interface DrivingCallbacks {
  onHudUpdate: (hud: DrivingHudState) => void;
  onToast: (text: string, tone?: 'info' | 'good' | 'warn' | 'danger') => void;
  onRoadEvent: (event: RoadEvent) => void;
  onCarpoolOffer: (offer: CarpoolOffer) => void;
  onTripComplete: (summary: TripSummary, remainingDurability: number, bonusLicense: number, viralBoost: number) => void;
}

interface InternalTraffic extends RenderTrafficCar {
  targetLane: number;
  laneChangeCooldown: number;
  nearMissed: boolean;
  hitCooldown: number;
}

/**
 * 《顺风老司机》核心 60fps 竖屏驾驶模拟引擎
 * 负责物理操控手感、AI 车流、红绿灯/电子眼/静音区交规、擦肩与撞车定损、顺路拼单与趣事触发
 */
export class DrivingEngine {
  private renderer: DrivingRenderer;
  private input: InputController;
  private callbacks: DrivingCallbacks;

  private rafId: number | null = null;
  private lastTimestamp = 0;
  private paused = false;
  private finished = false;

  // 当前单局静态上下文
  private saveState!: SaveState;
  private order!: RideOrder;
  private zone!: MapZoneConfig;
  private period!: TimePeriodConfig;
  private weather: WeatherType = 'clear';
  private stats!: ReturnType<typeof getEffectiveCarStats>;

  // 道路几何布局
  private roadLeft = 56;
  private roadWidth = 308;
  private laneWidth = 77;

  // 玩家物理状态
  private playerX = LOGICAL_WIDTH / 2;
  private playerVx = 0;
  private playerWorldY = 0;
  private playerSpeedKmh = 40;
  private playerYaw = 0;
  private durability = 100;
  private comfort = 85;
  private nitroCharge = 60;
  private nitroActive = false;
  private hornCooldown = 0;
  private hornFlash = 0;
  private hitStopTimer = 0;

  // 行程阶段与目标节点
  private phase: DrivingHudState['phase'] = 'to_pickup';
  private phaseStartY = 0;
  private phaseTargetY = 300;
  private timeRemaining = 30;
  private latePenaltyAppliedPickup = false;
  private latePenaltyAppliedDropoff = false;
  private pickupLateFailTimer = 0;
  private stopHoldTimer = 0;

  // 顺路拼单状态
  private carpoolOfferTriggered = false;
  private activeCarpool: CarpoolOffer | null = null;
  private carpoolPickedUp = false;
  private carpoolCompleted = false;
  private carpoolPickupY = 0;
  private mainDropoffY = 0;

  // 违章、事件与统计
  private penalties: PenaltyRecord[] = [];
  private eventMoneyDelta = 0;
  private eventTipBonus = 0;
  private bonusLicenseDelta = 0;
  private viralBoostGained = 0;
  private nearMissCount = 0;
  private eventsTriggered = 0;
  private usedEventIds = new Set<string>();
  private nextEventWorldY = 0;

  // 动态世界实体
  private timeSec = 0;
  private nextEntityId = 1;
  private traffic: InternalTraffic[] = [];
  private spawnTimer = 0;
  private intersections: RenderIntersection[] = [];
  private cameras: RenderSpeedCamera[] = [];
  private quietZones: RenderQuietZone[] = [];
  private particles: RenderParticle[] = [];
  private skidMarks: RenderSkidMark[] = [];
  private floatingTexts: RenderFloatingText[] = [];

  // Game Feel 反馈变量
  private trauma = 0;
  private shakeClock = 0;
  private cameraFlashAlpha = 0;
  private damageFlashAlpha = 0;
  private radarWarnedIds = new Set<number>();
  private hudEmitAccum = 0;
  private tireSoundCooldown = 0;

  constructor(canvas: HTMLCanvasElement, input: InputController, callbacks: DrivingCallbacks) {
    this.renderer = new DrivingRenderer(canvas);
    this.input = input;
    this.callbacks = callbacks;
  }

  /** 启动一局新订单驾驶 */
  public startTrip(state: SaveState, order: RideOrder): void {
    this.stop();
    this.saveState = state;
    this.order = order;
    this.zone = MAP_ZONE_MAP[order.zoneId];
    this.period = TIME_PERIODS[state.periodIndex % TIME_PERIODS.length];
    this.weather = rollWeatherForZone(order.zoneId, this.period.id);
    this.stats = getEffectiveCarStats(state.currentCarId, state.carUpgrades[state.currentCarId]);

    // 根据区域车道数自适应路面宽
    this.roadWidth = this.zone.lanes === 4 ? 308 : 264;
    this.roadLeft = Math.round((LOGICAL_WIDTH - this.roadWidth) / 2);
    this.laneWidth = this.roadWidth / this.zone.lanes;

    // 初始化玩家状态
    this.playerX = this.getLaneCenterX(Math.min(this.zone.lanes - 1, Math.floor(this.zone.lanes / 2)));
    this.playerVx = 0;
    this.playerWorldY = 0;
    this.playerSpeedKmh = Math.min(46, this.zone.speedLimit * 0.65);
    this.playerYaw = 0;
    this.durability = state.carDurability[state.currentCarId] ?? this.stats.maxDurability;
    this.comfort = Math.min(100, this.stats.comfort + (state.ownedGears.includes('mint_water_kit') ? 10 : 0));
    this.nitroCharge = state.ownedGears.includes('turbo_nitro') ? 100 : 45;
    this.nitroActive = false;
    this.hornCooldown = 0;
    this.hornFlash = 0;
    this.hitStopTimer = 0;

    // 行程节点
    this.phase = 'to_pickup';
    this.phaseStartY = 0;
    this.phaseTargetY = order.pickupDistance;
    this.mainDropoffY = order.pickupDistance + order.tripDistance;
    this.timeRemaining = order.pickupTimeLimit;
    this.latePenaltyAppliedPickup = false;
    this.latePenaltyAppliedDropoff = false;
    this.pickupLateFailTimer = 0;
    this.stopHoldTimer = 0;

    // 拼单 & 事件
    this.carpoolOfferTriggered = false;
    this.activeCarpool = null;
    this.carpoolPickedUp = false;
    this.carpoolCompleted = false;
    this.penalties = [];
    this.eventMoneyDelta = 0;
    this.eventTipBonus = 0;
    this.bonusLicenseDelta = 0;
    this.viralBoostGained = 0;
    this.nearMissCount = 0;
    this.eventsTriggered = 0;
    this.usedEventIds.clear();
    // 第一次趣事安排在接客后的 32%~55% 路程处
    this.nextEventWorldY = order.pickupDistance + order.tripDistance * (0.3 + Math.random() * 0.22);

    // 清空实体并预生成沿途红绿灯、电子眼、静音区
    this.timeSec = 0;
    this.traffic = [];
    this.particles = [];
    this.skidMarks = [];
    this.floatingTexts = [];
    this.radarWarnedIds.clear();
    this.trauma = 0;
    this.cameraFlashAlpha = 0;
    this.damageFlashAlpha = 0;
    this.paused = false;
    this.finished = false;

    this.generateRoadInfrastructure(order.pickupDistance + order.tripDistance + 700);
    this.seedInitialTraffic();
    this.input.resetAll();

    audioEngine.startEngine(this.stats.car.tier === 'electric');
    this.callbacks.onToast(
      `接单成功！前往【${order.pickupName}】接 ${order.passenger.avatar}${order.passenger.name}`,
      'good'
    );

    this.emitHud();
    this.lastTimestamp = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    if (!paused) {
      this.lastTimestamp = performance.now();
      this.input.resetAll();
    }
  }

  public stop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.finished = true;
    audioEngine.stopEngine();
  }

  /** 应用玩家在趣事事件弹窗中的抉择结果 */
  public resolveRoadEventOption(option: RoadEventOption): void {
    const out = option.outcome;
    this.eventMoneyDelta += out.moneyDelta;
    this.eventTipBonus += out.tipDelta ?? 0;
    this.comfort = Math.max(0, Math.min(100, this.comfort + out.comfortDelta));
    if (out.timeDelta) {
      this.timeRemaining = Math.max(4, this.timeRemaining + out.timeDelta);
    }
    if (out.durabilityDelta) {
      this.durability = Math.max(5, Math.min(this.stats.maxDurability, this.durability + out.durabilityDelta));
    }
    if (out.licenseDelta) {
      this.bonusLicenseDelta += out.licenseDelta;
    }
    if (out.viralBoostTrips) {
      this.viralBoostGained += out.viralBoostTrips;
    }

    const totalGain = out.moneyDelta + (out.tipDelta ?? 0);
    if (totalGain > 0) {
      audioEngine.playCashRegister();
      this.spawnFloatingText(this.playerX, PLAYER_SCREEN_Y - 56, `+¥${totalGain} 奇遇收获!`, '#4ade80', 1.15);
    } else if (totalGain < 0) {
      audioEngine.playFineAlert();
      this.spawnFloatingText(this.playerX, PLAYER_SCREEN_Y - 56, `-¥${Math.abs(totalGain)}`, '#f87171', 1.15);
    }

    this.setPaused(false);
  }

  /** 应用玩家对途中“顺路拼单”的选择 */
  public resolveCarpoolDecision(accept: boolean, offer: CarpoolOffer): void {
    if (accept) {
      this.activeCarpool = offer;
      this.carpoolPickedUp = false;
      this.carpoolPickupY = this.playerWorldY + 190;
      this.phase = 'to_carpool_pickup';
      this.phaseStartY = this.playerWorldY;
      this.phaseTargetY = this.carpoolPickupY;
      this.mainDropoffY += offer.extraDistance;
      this.timeRemaining += offer.extraTimeLimit;
      audioEngine.playGrabSuccess();
      this.callbacks.onToast(`顺路拼单成功！前方 190m 停靠接 ${offer.passenger.avatar}${offer.passenger.name}`, 'good');
      this.spawnFloatingText(this.playerX, PLAYER_SCREEN_Y - 50, `顺路拼车 +¥${offer.bonusFare}!`, '#38bdf8', 1.15);
    } else {
      this.callbacks.onToast('已婉拒顺路拼单，专心护送当前乘客！', 'info');
    }
    this.setPaused(false);
  }

  /** 主动放弃本单（例如紧急退出返回大厅） */
  public abortTrip(): void {
    if (this.finished) return;
    this.finishTrip(false, '司机主动中途取消订单');
  }

  private loop = (now: number): void => {
    if (this.finished) return;
    this.rafId = requestAnimationFrame(this.loop);

    const rawDt = Math.min(0.05, Math.max(0.001, (now - this.lastTimestamp) / 1000));
    this.lastTimestamp = now;

    if (!this.paused) {
      if (this.hitStopTimer > 0) {
        this.hitStopTimer -= rawDt;
        this.updateEffects(rawDt * 0.25);
      } else {
        this.stepSimulation(rawDt);
      }
    }

    this.renderCurrentFrame();
  };

  private stepSimulation(dt: number): void {
    this.timeSec += dt;
    const inp = this.input.sample();
    const isRain = this.weather === 'rain';
    const hasNitroGear = this.saveState.ownedGears.includes('turbo_nitro');

    // 1. 氮气超车逻辑
    const wantsNitro = inp.nitro && this.nitroCharge > 8 && (hasNitroGear || this.stats.car.tier === 'supercar');
    if (wantsNitro) {
      this.nitroActive = true;
      this.nitroCharge = Math.max(0, this.nitroCharge - dt * 36);
    } else {
      this.nitroActive = false;
      const regenRate = hasNitroGear ? 16 : 8;
      this.nitroCharge = Math.min(100, this.nitroCharge + dt * regenRate);
    }

    // 2. 纵向油门 / 刹车 / 智能舒适巡航物理
    const effectiveMaxSpeed = this.stats.maxSpeed * (this.nitroActive ? 1.24 : 1.0);
    const cruiseTarget = Math.min(this.zone.speedLimit * 0.78, this.stats.maxSpeed * 0.65);

    // 接近停靠点时如果松开油门，智能降速更容易稳稳停靠
    const distToTarget = this.phaseTargetY - this.playerWorldY;
    const inApproachZone = distToTarget > -12 && distToTarget < 42;

    if (inp.brake) {
      const rainPenalty = isRain ? 0.76 + this.saveState.carUpgrades[this.saveState.currentCarId].tires * 0.04 : 1.0;
      const decel = 96 * this.stats.braking * rainPenalty;
      const prevSpeed = this.playerSpeedKmh;
      this.playerSpeedKmh = Math.max(0, this.playerSpeedKmh - decel * dt);

      // 高速急刹影响易晕车/易碎乘客舒适度并留胎印
      if (prevSpeed > 68) {
        this.applyComfortShake(dt * (this.order.passenger.trait === 'motion_sick' || this.order.passenger.trait === 'fragile' ? 16 : 6));
        this.addSkidMarkPair(0.75);
        if (this.tireSoundCooldown <= 0) {
          audioEngine.playTireScreech();
          this.tireSoundCooldown = 0.55;
        }
      }
    } else if (inp.gas || this.nitroActive) {
      const accel = (46 * this.stats.acceleration) * (this.nitroActive ? 1.75 : 1.0);
      this.playerSpeedKmh = Math.min(effectiveMaxSpeed, this.playerSpeedKmh + accel * dt);
    } else {
      // 手机端单手丝滑巡航：未踩踏板时温和趋向舒适巡航速度（临近停靠区则自然滑行减速）
      const target = inApproachZone ? Math.min(this.playerSpeedKmh, 28) : cruiseTarget;
      const diff = target - this.playerSpeedKmh;
      this.playerSpeedKmh += diff * Math.min(1, dt * (inApproachZone ? 1.8 : 1.35));
    }

    // 3. 横向丝滑转向（同时融合单指拖动与按键）
    const handlingFactor = this.stats.handling * (isRain ? 0.86 : 1.0);
    const speedSteerScale = Math.max(0.32, Math.min(1.0, this.playerSpeedKmh / 24));
    const prevX = this.playerX;

    if (Math.abs(inp.dragDeltaNormalized) > 0.0001) {
      // 相对拖动直接转化为丝滑目标横向冲量
      const dragPx = inp.dragDeltaNormalized * this.roadWidth * (0.95 + handlingFactor * 0.14);
      this.playerX += dragPx * (0.45 + 0.55 * speedSteerScale);
      this.playerVx = (this.playerX - prevX) / Math.max(0.008, dt);
    } else {
      const targetVx = inp.steerAxis * 225 * handlingFactor * speedSteerScale;
      const smooth = 1 - Math.exp(-13 * dt);
      this.playerVx += (targetVx - this.playerVx) * smooth;
      this.playerX += this.playerVx * dt;
    }

    // 路面边界碰撞（刮护栏）
    const minX = this.roadLeft + 20;
    const maxX = this.roadLeft + this.roadWidth - 20;
    if (this.playerX < minX) {
      this.playerX = minX;
      if (this.playerVx < -140 && this.playerSpeedKmh > 30) {
        this.handleBarrierScrape();
      }
      this.playerVx = Math.max(0, this.playerVx * -0.2);
    } else if (this.playerX > maxX) {
      this.playerX = maxX;
      if (this.playerVx > 140 && this.playerSpeedKmh > 30) {
        this.handleBarrierScrape();
      }
      this.playerVx = Math.min(0, this.playerVx * -0.2);
    }

    // 车身倾角物理反馈 & 急打方向漂移感
    const targetYaw = Math.max(-0.28, Math.min(0.28, this.playerVx * 0.00115));
    this.playerYaw += (targetYaw - this.playerYaw) * Math.min(1, dt * 14);
    if (Math.abs(this.playerVx) > 250 && this.playerSpeedKmh > 55) {
      this.addSkidMarkPair(0.5);
      if (this.order.passenger.trait === 'motion_sick' || this.order.passenger.trait === 'fragile') {
        this.applyComfortShake(dt * 12);
      }
    }

    // 4. 推进世界里程
    const prevWorldY = this.playerWorldY;
    const speedMs = this.playerSpeedKmh / 3.6;
    this.playerWorldY += speedMs * dt;

    // 5. 鸣笛交互（催促前方龟速车变道 / 静音区罚款）
    if (this.hornCooldown > 0) this.hornCooldown -= dt;
    if (this.hornFlash > 0) this.hornFlash = Math.max(0, this.hornFlash - dt * 2.5);
    if (inp.hornPressed && this.hornCooldown <= 0) {
      this.triggerHorn();
    }

    // 6. 引擎音效与粒子
    audioEngine.updateEngine(this.playerSpeedKmh, this.stats.maxSpeed, this.nitroActive, this.stats.car.tier === 'electric');
    if (this.nitroActive && Math.random() < 0.7) {
      this.spawnParticle(this.playerX + (Math.random() - 0.5) * 14, PLAYER_SCREEN_Y + 34, (Math.random() - 0.5) * 20, 120, 4, '#38bdf8', 0.28);
    }

    // 7. 计时器与超时判定
    this.updateTimersAndComfort(dt);

    // 8. 红绿灯、电子眼与交规判定
    this.updateIntersectionsAndCameras(dt, prevWorldY);

    // 9. 更新 NPC 车流 AI、碰撞与惊险擦肩
    this.updateTraffic(dt);

    // 10. 停靠接客 / 送达 / 顺路拼单 / 路上趣事检测
    this.checkMilestonesAndStops(dt, distToTarget);

    // 11. 粒子/震动/飘字衰减
    this.updateEffects(dt);

    // 12. 节流刷新 DOM HUD（约 15Hz，避免每帧重排 DOM）
    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.065) {
      this.hudEmitAccum = 0;
      this.emitHud();
    }
  }

  private triggerHorn(): void {
    this.hornCooldown = 0.7;
    this.hornFlash = 1.0;
    audioEngine.playHorn();

    // 检查是否身处禁止鸣笛区域
    const inQuiet = this.isInQuietZone(this.playerWorldY);
    if (inQuiet) {
      const rec = createPenaltyRecord('horn_quiet', this.saveState.ownedGears);
      this.penalties.push(rec);
      audioEngine.playFineAlert();
      this.comfort = Math.max(0, this.comfort - 8);
      this.spawnFloatingText(this.playerX, PLAYER_SCREEN_Y - 45, `🔇 禁鸣区违章 -¥${rec.fine}`, '#f87171', 1.1);
      this.callbacks.onToast('医院/学校路段禁止鸣笛！罚款已记录', 'danger');
      return;
    }

    // 社恐乘客讨厌频繁乱按喇叭
    if (this.order.passenger.trait === 'silent') {
      this.comfort = Math.max(0, this.comfort - 5);
      this.spawnFloatingText(this.playerX, PLAYER_SCREEN_Y - 45, '🎧 乘客皱眉：别按喇叭啦', '#fbbf24', 0.95);
    }

    // 让正前方 55m 内的慢车主动打转向灯让路！
    let yielded = false;
    for (const npc of this.traffic) {
      const dy = npc.worldY - this.playerWorldY;
      const dx = Math.abs(npc.x - this.playerX);
      if (dy > 4 && dy < 56 && dx < this.laneWidth * 0.72 && npc.laneChangeCooldown <= 0) {
        const curLane = this.getNearestLaneIndex(npc.x);
        const candidates = [curLane - 1, curLane + 1].filter((l) => l >= 0 && l < this.zone.lanes);
        for (const cand of candidates) {
          if (this.isLaneClearForNpc(cand, npc.worldY, npc.id)) {
            npc.targetLane = cand;
            npc.turnSignal = cand < curLane ? -1 : 1;
            npc.laneChangeCooldown = 3.0;
            npc.honkedReactTimer = 1.2;
            yielded = true;
            break;
          }
        }
      }
    }
    if (yielded) {
      this.spawnFloatingText(this.playerX, PLAYER_SCREEN_Y - 46, '📯 嘀嘀！前车礼让变道', '#38bdf8', 1.0);
    }
  }

  private updateTimersAndComfort(dt: number): void {
    this.timeRemaining -= dt;

    // 堵车低速时轻微降低耐心（装有相声电台减少 35% 流失）
    if (this.playerSpeedKmh < 12 && this.phase !== 'to_pickup') {
      const radioMult = this.saveState.ownedGears.includes('hifi_radio') ? 0.65 : 1.0;
      const traitMult = this.order.passenger.trait === 'rush' ? 2.1 : this.order.passenger.trait === 'talkative' ? 0.45 : 1.0;
      this.comfort = Math.max(0, this.comfort - dt * 1.1 * radioMult * traitMult);
    }

    if (this.timeRemaining <= 0) {
      if (this.phase === 'to_pickup') {
        if (!this.latePenaltyAppliedPickup) {
          this.latePenaltyAppliedPickup = true;
          const rec = createPenaltyRecord('pickup_late', this.saveState.ownedGears);
          this.penalties.push(rec);
          audioEngine.playFineAlert();
          this.comfort = Math.max(0, this.comfort - 18);
          this.callbacks.onToast(`⏰ 接驾等待超时！赔付违约金 ¥${rec.fine}，快加速赶到！`, 'danger');
          this.spawnFloatingText(this.playerX, PLAYER_SCREEN_Y - 52, `⏰ 接驾超时 -¥${rec.fine}`, '#f87171', 1.15);
        }
        this.pickupLateFailTimer += dt;
        // 超过宽限 11 秒还没接到，乘客气走取消订单
        if (this.pickupLateFailTimer >= 11) {
          this.finishTrip(false, '接驾超时太久，乘客取消了顺风车订单');
        }
      } else if (!this.latePenaltyAppliedDropoff) {
        this.latePenaltyAppliedDropoff = true;
        const rec = createPenaltyRecord('dropoff_late', this.saveState.ownedGears);
        this.penalties.push(rec);
        audioEngine.playFineAlert();
        this.comfort = Math.max(0, this.comfort - 20);
        this.callbacks.onToast(`⏰ 送达已超时！扣除延误费 ¥${rec.fine}，尽快送达！`, 'danger');
        this.spawnFloatingText(this.playerX, PLAYER_SCREEN_Y - 52, `⏰ 送达超时 -¥${rec.fine}`, '#f87171', 1.15);
      }
    }
  }

  private updateIntersectionsAndCameras(dt: number, prevWorldY: number): void {
    // 红绿灯更新 + 闯红灯判定
    for (const inter of this.intersections) {
      const ph = evaluateTrafficLightPhase(this.timeSec, inter.id * 5.7);
      inter.state = ph.state;
      inter.countdown = ph.countdown;

      // 玩家跨越停止线（由小于变为大于）
      if (!inter.triggeredFine && prevWorldY <= inter.worldY && this.playerWorldY > inter.worldY) {
        if (inter.state === 'red') {
          inter.triggeredFine = true;
          const rec = createPenaltyRecord('red_light', this.saveState.ownedGears);
          this.penalties.push(rec);
          this.cameraFlashAlpha = 0.95;
          this.addTrauma(0.32);
          audioEngine.playFineAlert();
          this.comfort = Math.max(0, this.comfort - (this.order.passenger.trait === 'cop_undercover' ? 35 : 18));
          this.spawnFloatingText(
            this.playerX,
            PLAYER_SCREEN_Y - 55,
            `🚦 闯红灯抓拍 -¥${rec.fine} / -${rec.licensePoints}分`,
            '#f87171',
            1.2
          );
          this.callbacks.onToast(`咔嚓！闯红灯被高清抓拍：罚款 ¥${rec.fine}，扣 ${rec.licensePoints} 分！`, 'danger');
        }
      }
    }

    // 电子眼测速判定 + 电子狗提前 320m 提醒
    const hasRadar = this.saveState.ownedGears.includes('radar_detector');
    for (const cam of this.cameras) {
      if (cam.flashAlpha > 0) cam.flashAlpha = Math.max(0, cam.flashAlpha - dt * 2.8);

      const distAhead = cam.worldY - this.playerWorldY;
      if (hasRadar && distAhead > 10 && distAhead < 320 && !this.radarWarnedIds.has(cam.id)) {
        this.radarWarnedIds.add(cam.id);
        audioEngine.playRadarBeep();
        this.callbacks.onToast(`📡 电子狗预警：前方 ${Math.round(distAhead)}m 测速抓拍（限速 ${this.zone.speedLimit}）`, 'warn');
      }

      if (!cam.triggered && prevWorldY <= cam.worldY && this.playerWorldY > cam.worldY) {
        cam.triggered = true;
        // 5km/h 宽容余量
        if (this.playerSpeedKmh > this.zone.speedLimit + 5) {
          cam.flashAlpha = 1.0;
          this.cameraFlashAlpha = 0.85;
          const rec = createPenaltyRecord('speeding', this.saveState.ownedGears);
          this.penalties.push(rec);
          audioEngine.playFineAlert();
          this.comfort = Math.max(0, this.comfort - 10);
          this.spawnFloatingText(
            this.playerX,
            PLAYER_SCREEN_Y - 50,
            `📸 超速 ${Math.round(this.playerSpeedKmh)}km/h -¥${rec.fine}`,
            '#fb923c',
            1.15
          );
          this.callbacks.onToast(`咔嚓！电子眼拍到超速，罚款 ¥${rec.fine}、扣 ${rec.licensePoints} 分！`, 'danger');
        }
      }
    }
  }

  private updateTraffic(dt: number): void {
    const profile = getTrafficProfile(this.zone.id, this.period.id);

    // 1. 按时段车流密度动态刷车
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0 && this.traffic.length < profile.maxActiveCars) {
      this.spawnTimer = profile.spawnIntervalSec * (0.7 + Math.random() * 0.65);
      this.spawnOneTrafficCar();
    }

    // 2. 更新每辆 NPC 车辆位置与智能避障/等红灯
    const keep: InternalTraffic[] = [];
    for (const npc of this.traffic) {
      if (npc.laneChangeCooldown > 0) npc.laneChangeCooldown -= dt;
      if (npc.hitCooldown > 0) npc.hitCooldown -= dt;
      if (npc.honkedReactTimer > 0) npc.honkedReactTimer -= dt;

      let desiredSpeedMs = npc.spec.baseSpeedKmh / 3.6;
      npc.braking = false;

      // 遇红灯提前在停止线前乖乖排队停下
      for (const inter of this.intersections) {
        const d = inter.worldY - npc.worldY;
        if (d > 2 && d < 32 && (inter.state === 'red' || inter.state === 'yellow')) {
          desiredSpeedMs = Math.min(desiredSpeedMs, Math.max(0, (d - 4) * 0.55));
          npc.braking = true;
        }
      }

      // 遇同车道前车保持车距不穿模
      for (const other of this.traffic) {
        if (other.id === npc.id) continue;
        if (Math.abs(other.x - npc.x) < 28) {
          const gap = other.worldY - npc.worldY;
          if (gap > 0 && gap < 14) {
            desiredSpeedMs = Math.min(desiredSpeedMs, Math.max(0, other.speedMs * 0.85));
            npc.braking = true;
          }
        }
      }

      // 高峰期路怒司机偶尔突然变道（先打转向灯给玩家反应！）
      if (
        npc.laneChangeCooldown <= 0 &&
        npc.worldY > this.playerWorldY + 20 &&
        npc.worldY < this.playerWorldY + 75 &&
        Math.random() < profile.aggressiveLaneChangeRate * dt * 0.4
      ) {
        const curLane = this.getNearestLaneIndex(npc.x);
        const dir = Math.random() < 0.5 ? -1 : 1;
        const target = curLane + dir;
        if (target >= 0 && target < this.zone.lanes && this.isLaneClearForNpc(target, npc.worldY, npc.id)) {
          npc.targetLane = target;
          npc.turnSignal = dir as -1 | 1;
          npc.laneChangeCooldown = 4.5;
        }
      }

      npc.speedMs += (desiredSpeedMs - npc.speedMs) * Math.min(1, dt * 4.2);
      npc.worldY += npc.speedMs * dt;

      // 平滑横向变道
      const targetX = this.getLaneCenterX(npc.targetLane);
      const dx = targetX - npc.x;
      if (Math.abs(dx) > 1.2) {
        const step = Math.sign(dx) * Math.min(Math.abs(dx), 92 * dt);
        npc.x += step;
        npc.yaw = Math.sign(dx) * 0.14;
      } else {
        npc.x = targetX;
        npc.yaw *= 0.8;
        if (npc.honkedReactTimer <= 0) npc.turnSignal = 0;
      }

      // 碰撞与惊险擦肩（Near Miss）检测
      const relScreenY = PLAYER_SCREEN_Y - (npc.worldY - this.playerWorldY) * PIXELS_PER_METER;
      const distX = Math.abs(npc.x - this.playerX);
      const distY = Math.abs(relScreenY - PLAYER_SCREEN_Y);
      const hitW = (npc.spec.width + 30) * 0.45;
      const hitH = (npc.spec.length + 58) * 0.44;

      if (distX < hitW && distY < hitH && npc.hitCooldown <= 0) {
        npc.hitCooldown = 1.1;
        this.handleVehicleCollision(npc);
      } else if (
        !npc.nearMissed &&
        this.playerSpeedKmh > 62 &&
        distX < hitW + 20 &&
        distY < hitH + 8 &&
        npc.worldY < this.playerWorldY - 1
      ) {
        npc.nearMissed = true;
        this.handleNearMiss(npc);
      }

      // 离开视距后回收
      if (npc.worldY > this.playerWorldY - 35 && npc.worldY < this.playerWorldY + 135) {
        keep.push(npc);
      }
    }
    this.traffic = keep;
  }

  private handleVehicleCollision(npc: InternalTraffic): void {
    const type: PenaltyRecord['type'] = npc.spec.isLuxury
      ? 'crash_luxury'
      : npc.spec.isEbike
      ? 'crash_ebike'
      : 'crash_normal';

    const rec = createPenaltyRecord(type, this.saveState.ownedGears);
    this.penalties.push(rec);

    // 车辆耐久扣除（防撞杠减免车损）
    const baseDmg = npc.spec.kind === 'truck' ? 26 : npc.spec.isEbike ? 12 : 18;
    const realDmg = Math.max(5, Math.round(baseDmg * (1 - this.stats.damageReduction)));
    this.durability = Math.max(0, this.durability - realDmg);
    this.comfort = Math.max(0, this.comfort - (this.order.passenger.trait === 'fragile' ? 34 : 22));

    // 物理回弹与减速 + Game Feel（Hit-stop + 震动 + 火花粒子）
    const pushDir = this.playerX >= npc.x ? 1 : -1;
    this.playerVx = pushDir * 165;
    this.playerSpeedKmh = Math.max(15, this.playerSpeedKmh * 0.48);
    this.hitStopTimer = npc.spec.isLuxury ? 0.09 : 0.055;
    this.addTrauma(npc.spec.isLuxury ? 0.85 : 0.55);
    this.damageFlashAlpha = 1.0;
    audioEngine.playCrash(true);

    // 爆出碰撞火花粒子
    const midX = (this.playerX + npc.x) / 2;
    for (let i = 0; i < 18; i++) {
      const angle = Math.random() * Math.PI * 2;
      const spd = 60 + Math.random() * 160;
      this.spawnParticle(
        midX,
        PLAYER_SCREEN_Y - 12,
        Math.cos(angle) * spd,
        Math.sin(angle) * spd,
        2.5 + Math.random() * 3,
        i % 2 === 0 ? '#fde047' : '#fb923c',
        0.45
      );
    }

    const msg = npc.spec.isLuxury
      ? `💥 惨撞天价豪车！定损赔付 -¥${rec.fine}`
      : `💥 撞到${npc.spec.name}！赔偿 -¥${rec.fine}`;
    this.spawnFloatingText(this.playerX, PLAYER_SCREEN_Y - 58, msg, '#f87171', npc.spec.isLuxury ? 1.25 : 1.1);
    this.callbacks.onToast(`${rec.label}：扣除 ¥${rec.fine}`, 'danger');

    // 车辆耐久归零直接抛锚拖车
    if (this.durability <= 0) {
      this.finishTrip(false, '车辆严重撞毁抛锚，被迫呼叫拖车救援');
    }
  }

  private handleBarrierScrape(): void {
    const rec = createPenaltyRecord('crash_barrier', this.saveState.ownedGears);
    this.penalties.push(rec);
    const dmg = Math.max(4, Math.round(9 * (1 - this.stats.damageReduction)));
    this.durability = Math.max(0, this.durability - dmg);
    this.comfort = Math.max(0, this.comfort - 8);
    this.addTrauma(0.28);
    this.damageFlashAlpha = 0.55;
    audioEngine.playCrash(false);
    this.spawnFloatingText(this.playerX, PLAYER_SCREEN_Y - 40, `刮蹭护栏 -¥${rec.fine}`, '#fb923c', 1.0);
    if (this.durability <= 0) {
      this.finishTrip(false, '车身损毁抛锚，无法继续行驶');
    }
  }

  private handleNearMiss(npc: InternalTraffic): void {
    this.nearMissCount += 1;
    this.nitroCharge = Math.min(100, this.nitroCharge + 14);
    audioEngine.playNearMiss();

    if (this.order.passenger.trait === 'motion_sick' || this.order.passenger.trait === 'fragile') {
      this.comfort = Math.max(0, this.comfort - 8);
      this.spawnFloatingText(this.playerX, PLAYER_SCREEN_Y - 46, '😱 太贴近了！乘客尖叫', '#fbbf24', 1.0);
    } else {
      this.eventTipBonus += 12;
      this.spawnFloatingText(this.playerX, PLAYER_SCREEN_Y - 46, '⚡ 惊险擦肩 +¥12小费!', '#38bdf8', 1.05);
    }
  }

  private checkMilestonesAndStops(dt: number, distToTarget: number): void {
    // 1. 检查是否触发路上爆笑趣事（仅在载客中且离停靠点超过 80m 时触发）
    if (
      (this.phase === 'carrying' || this.phase === 'carrying_carpool') &&
      this.playerWorldY >= this.nextEventWorldY &&
      distToTarget > 80 &&
      this.eventsTriggered < 2
    ) {
      const ev = pickRoadEvent({
        zoneId: this.zone.id,
        periodId: this.period.id,
        trait: this.order.passenger.trait,
        usedEventIds: this.usedEventIds,
      });
      this.nextEventWorldY = this.playerWorldY + 520 + Math.random() * 280;
      if (ev) {
        this.usedEventIds.add(ev.id);
        this.eventsTriggered += 1;
        this.setPaused(true);
        audioEngine.playOrderPing();
        this.callbacks.onRoadEvent(ev);
        return;
      }
    }

    // 2. 检查是否弹出“顺路拼单”邀约（主乘客上车后 22% 路程处，按一定随机概率触发）
    if (
      this.phase === 'carrying' &&
      this.order.canCarpool &&
      !this.carpoolOfferTriggered &&
      this.playerWorldY > this.order.pickupDistance + this.order.tripDistance * 0.22 &&
      distToTarget > 320
    ) {
      this.carpoolOfferTriggered = true;
      if (Math.random() < 0.62) {
        const offer = generateCarpoolOffer(this.zone.id, this.order);
        this.setPaused(true);
        audioEngine.playOrderPing();
        this.callbacks.onCarpoolOffer(offer);
        return;
      }
    }

    // 3. 停靠上车/下车判定：进入 [-16m, +16m] 泊位区间且速度 <= 36km/h 即丝滑完成停靠；冲过头 -22m 自动补救触发急刹扣少许舒适度，绝不卡死
    const inStopWindow = Math.abs(distToTarget) <= 16;
    if (inStopWindow) {
      if (this.playerSpeedKmh <= 36) {
        this.stopHoldTimer += dt;
        // 磁吸温柔减速
        this.playerSpeedKmh = Math.max(0, this.playerSpeedKmh - 50 * dt);
        if (this.stopHoldTimer >= 0.42 || this.playerSpeedKmh < 8) {
          this.stopHoldTimer = 0;
          this.completeCurrentPhase(false);
        }
      }
    } else if (distToTarget < -20) {
      // 玩家车速太猛冲过了站点，自动倒车停靠并小扣舒适度，防止错失死循环
      this.stopHoldTimer = 0;
      this.comfort = Math.max(0, this.comfort - 8);
      this.spawnFloatingText(this.playerX, PLAYER_SCREEN_Y - 50, '冲过站了！赶紧倒回停靠', '#fbbf24', 1.0);
      this.completeCurrentPhase(true);
    } else {
      this.stopHoldTimer = 0;
    }
  }

  private completeCurrentPhase(overshot: boolean): void {
    audioEngine.playCashRegister();

    if (this.phase === 'to_pickup') {
      // 接到主乘客！
      this.phase = 'carrying';
      this.phaseStartY = this.playerWorldY;
      this.phaseTargetY = this.mainDropoffY;
      this.timeRemaining = this.order.tripTimeLimit;
      this.spawnFloatingText(
        this.playerX,
        PLAYER_SCREEN_Y - 60,
        overshot ? `${this.order.passenger.avatar} 跑着上车了` : `${this.order.passenger.avatar} 丝滑接驾成功!`,
        '#38bdf8',
        1.15
      );
      this.callbacks.onToast(`${this.order.passenger.avatar}${this.order.passenger.name}：“${this.order.passenger.greeting}”`, 'good');
      return;
    }

    if (this.phase === 'to_carpool_pickup' && this.activeCarpool) {
      this.carpoolPickedUp = true;
      this.phase = 'carrying_carpool';
      this.phaseStartY = this.playerWorldY;
      // 拼单乘客先在半路下车，再送主乘客去终点
      this.phaseTargetY = Math.min(this.mainDropoffY - 220, this.playerWorldY + Math.max(260, this.activeCarpool.extraDistance));
      this.spawnFloatingText(this.playerX, PLAYER_SCREEN_Y - 60, `${this.activeCarpool.passenger.avatar} 拼友已上车！`, '#38bdf8', 1.1);
      this.callbacks.onToast(`拼友 ${this.activeCarpool.passenger.name} 上车！双倍赚钱开启！`, 'good');
      return;
    }

    if (this.phase === 'carrying_carpool' && this.activeCarpool) {
      this.carpoolCompleted = true;
      this.phase = 'carrying';
      this.phaseStartY = this.playerWorldY;
      this.phaseTargetY = this.mainDropoffY;
      this.spawnFloatingText(
        this.playerX,
        PLAYER_SCREEN_Y - 60,
        `拼单送达 +¥${this.activeCarpool.bonusFare}!`,
        '#4ade80',
        1.2
      );
      this.callbacks.onToast(`顺路拼单已顺利送达！锁定 +¥${this.activeCarpool.bonusFare}，继续冲向主终点！`, 'good');
      return;
    }

    // 主乘客抵达终点，圆满结算！
    this.finishTrip(true);
  }

  private finishTrip(success: boolean, failReason?: string): void {
    if (this.finished) return;
    this.finished = true;
    this.stop();

    const summary = settleTrip({
      state: this.saveState,
      order: this.order,
      success,
      failReason,
      comfortScore: this.comfort,
      penalties: this.penalties,
      eventMoneyDelta: this.eventMoneyDelta,
      eventTipBonus: this.eventTipBonus,
      nearMissCount: this.nearMissCount,
      carpoolCompleted: this.carpoolCompleted,
      carpoolBonus: this.activeCarpool?.bonusFare ?? 0,
      eventsTriggered: this.eventsTriggered,
    });

    this.callbacks.onTripComplete(summary, this.durability, this.bonusLicenseDelta, this.viralBoostGained);
  }

  private generateRoadInfrastructure(totalLengthMeters: number): void {
    this.intersections = [];
    this.cameras = [];
    this.quietZones = [];

    // 红绿灯路口（每隔 260m~380m 设置一个，避免紧挨停靠点）
    if (this.zone.hasTrafficLights) {
      let y = 180 + Math.random() * 90;
      let id = 1;
      while (y < totalLengthMeters - 120) {
        if (Math.abs(y - this.order.pickupDistance) > 65 && Math.abs(y - this.mainDropoffY) > 65) {
          this.intersections.push({
            id: id++,
            worldY: Math.round(y),
            state: 'green',
            countdown: 5,
            triggeredFine: false,
          });
        }
        y += 270 + Math.random() * 140;
      }
    }

    // 测速电子眼（按区域密度分布）
    const camGap = Math.max(240, Math.round(440 / Math.max(0.4, this.zone.cameraDensity)));
    let cy = 220 + Math.random() * 120;
    let camId = 1;
    while (cy < totalLengthMeters - 100) {
      this.cameras.push({
        id: camId++,
        worldY: Math.round(cy),
        side: camId % 2 === 0 ? 'left' : 'right',
        triggered: false,
        flashAlpha: 0,
      });
      cy += camGap + Math.random() * 160;
    }

    // 禁止鸣笛区域（医院/学校门口）
    if (this.zone.quietZoneRate > 0) {
      let qy = 320 + Math.random() * 200;
      const labels = ['市第一人民医院', '实验小学门口', '图书馆静区'];
      let idx = 0;
      while (qy < totalLengthMeters - 180) {
        if (Math.random() < this.zone.quietZoneRate + 0.25) {
          this.quietZones.push({
            startY: Math.round(qy),
            endY: Math.round(qy + 115),
            label: labels[idx++ % labels.length],
          });
        }
        qy += 460 + Math.random() * 240;
      }
    }
  }

  private seedInitialTraffic(): void {
    const profile = getTrafficProfile(this.zone.id, this.period.id);
    const initialCount = Math.min(5, Math.max(2, Math.floor(profile.maxActiveCars * 0.45)));
    for (let i = 0; i < initialCount; i++) {
      this.spawnOneTrafficCar(30 + i * 22);
    }
  }

  private spawnOneTrafficCar(fixedAheadMeters?: number): void {
    const lane = Math.floor(Math.random() * this.zone.lanes);
    const worldY = this.playerWorldY + (fixedAheadMeters ?? 78 + Math.random() * 35);

    // 避免同一位置重叠生成，且保证至少有一条车道留出缝隙防止“死墙”
    const sameLaneConflict = this.traffic.some(
      (t) => Math.abs(t.x - this.getLaneCenterX(lane)) < 26 && Math.abs(t.worldY - worldY) < 22
    );
    if (sameLaneConflict) return;

    const occupiedAtBand = new Set(
      this.traffic
        .filter((t) => Math.abs(t.worldY - worldY) < 16)
        .map((t) => this.getNearestLaneIndex(t.x))
    );
    if (occupiedAtBand.size >= this.zone.lanes - 1) return;

    const spec = rollTrafficCarSpec(this.zone.id, this.period.id);
    this.traffic.push({
      id: this.nextEntityId++,
      spec,
      x: this.getLaneCenterX(lane),
      worldY,
      speedMs: spec.baseSpeedKmh / 3.6,
      yaw: 0,
      braking: false,
      turnSignal: 0,
      honkedReactTimer: 0,
      targetLane: lane,
      laneChangeCooldown: 1.5 + Math.random() * 2,
      nearMissed: false,
      hitCooldown: 0,
    });
  }

  private isLaneClearForNpc(lane: number, worldY: number, ignoreId: number): boolean {
    const lx = this.getLaneCenterX(lane);
    if (Math.abs(lx - this.playerX) < 32 && Math.abs(worldY - this.playerWorldY) < 15) return false;
    return !this.traffic.some(
      (t) => t.id !== ignoreId && Math.abs(t.x - lx) < 28 && Math.abs(t.worldY - worldY) < 18
    );
  }

  private isInQuietZone(worldY: number): boolean {
    return this.quietZones.some((q) => worldY >= q.startY && worldY <= q.endY);
  }

  private getLaneCenterX(lane: number): number {
    return this.roadLeft + (lane + 0.5) * this.laneWidth;
  }

  private getNearestLaneIndex(x: number): number {
    return Math.max(0, Math.min(this.zone.lanes - 1, Math.floor((x - this.roadLeft) / this.laneWidth)));
  }

  private applyComfortShake(amount: number): void {
    this.comfort = Math.max(0, this.comfort - amount);
  }

  private addTrauma(amount: number): void {
    const mult = this.saveState.reducedShake ? 0.25 : 1.0;
    this.trauma = Math.min(1, this.trauma + amount * mult);
  }

  private addSkidMarkPair(alpha: number): void {
    const yNow = this.playerWorldY;
    const yPrev = yNow - Math.max(0.8, (this.playerSpeedKmh / 3.6) * 0.03);
    this.skidMarks.push(
      { x1: this.playerX - 11, worldY1: yPrev, x2: this.playerX - 11, worldY2: yNow, alpha },
      { x1: this.playerX + 11, worldY1: yPrev, x2: this.playerX + 11, worldY2: yNow, alpha }
    );
    if (this.skidMarks.length > 90) {
      this.skidMarks.splice(0, 2);
    }
  }

  private spawnParticle(x: number, y: number, vx: number, vy: number, size: number, color: string, life: number): void {
    this.particles.push({ x, y, vx, vy, size, color, life, maxLife: life, alpha: 0.9 });
  }

  private spawnFloatingText(x: number, y: number, text: string, color: string, scale = 1): void {
    this.floatingTexts.push({
      x: Math.max(85, Math.min(LOGICAL_WIDTH - 85, x)),
      y,
      text,
      color,
      life: 1.35,
      maxLife: 1.35,
      scale,
    });
  }

  private updateEffects(dt: number): void {
    if (this.trauma > 0) this.trauma = Math.max(0, this.trauma - dt * 1.45);
    this.shakeClock += dt * 34;
    if (this.cameraFlashAlpha > 0) this.cameraFlashAlpha = Math.max(0, this.cameraFlashAlpha - dt * 2.4);
    if (this.damageFlashAlpha > 0) this.damageFlashAlpha = Math.max(0, this.damageFlashAlpha - dt * 2.6);
    if (this.tireSoundCooldown > 0) this.tireSoundCooldown -= dt;

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) this.particles.splice(i, 1);
    }

    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.y -= 42 * dt;
      ft.life -= dt;
      if (ft.life <= 0) this.floatingTexts.splice(i, 1);
    }
  }

  private renderCurrentFrame(): void {
    const shake = this.trauma * this.trauma;
    const shakeOffsetX = shake * 13 * Math.sin(this.shakeClock * 1.7);
    const shakeOffsetY = shake * 9 * Math.sin(this.shakeClock * 2.3);
    const shakeRoll = shake * 0.045 * Math.sin(this.shakeClock * 1.1);

    const stopMarker = this.buildCurrentStopMarker();
    const inp = { brake: this.playerSpeedKmh > 3 && this.skidMarks.length > 0 };

    this.renderer.render({
      zone: this.zone,
      period: this.period,
      weather: this.weather,
      carDef: this.stats.car,
      timeSec: this.timeSec,
      playerX: this.playerX,
      playerWorldY: this.playerWorldY,
      playerSpeedKmh: this.playerSpeedKmh,
      playerYaw: this.playerYaw,
      playerBraking: this.playerSpeedKmh < 18 || inp.brake && this.tireSoundCooldown > 0.35,
      playerNitro: this.nitroActive,
      playerHornFlash: this.hornFlash,
      roadLeft: this.roadLeft,
      roadWidth: this.roadWidth,
      laneWidth: this.laneWidth,
      traffic: this.traffic,
      intersections: this.intersections,
      cameras: this.cameras,
      quietZones: this.quietZones,
      stopMarker,
      particles: this.particles,
      skidMarks: this.skidMarks,
      floatingTexts: this.floatingTexts,
      shakeOffsetX,
      shakeOffsetY,
      shakeRoll,
      cameraFlashAlpha: this.cameraFlashAlpha,
      damageFlashAlpha: this.damageFlashAlpha,
    });
  }

  private buildCurrentStopMarker(): RenderStopMarker | null {
    if (this.phase === 'to_pickup') {
      return {
        worldY: this.phaseTargetY,
        kind: 'pickup',
        label: this.order.pickupName,
        avatar: this.order.passenger.avatar,
      };
    }
    if (this.phase === 'to_carpool_pickup' && this.activeCarpool) {
      return {
        worldY: this.phaseTargetY,
        kind: 'carpool_pickup',
        label: `接拼友 ${this.activeCarpool.passenger.name}`,
        avatar: this.activeCarpool.passenger.avatar,
      };
    }
    if (this.phase === 'carrying_carpool' && this.activeCarpool) {
      return {
        worldY: this.phaseTargetY,
        kind: 'carpool_dropoff',
        label: this.activeCarpool.dropoffName,
        avatar: this.activeCarpool.passenger.avatar,
      };
    }
    return {
      worldY: this.phaseTargetY,
      kind: 'dropoff',
      label: this.order.dropoffName,
      avatar: '🏁',
    };
  }

  private emitHud(): void {
    const distRem = Math.max(0, Math.round(this.phaseTargetY - this.playerWorldY));
    const totalPhaseDist = Math.max(1, Math.round(this.phaseTargetY - this.phaseStartY));

    // 查找最近的前方红绿灯与电子眼预警
    let lightWarn: DrivingHudState['trafficLightWarning'];
    for (const inter of this.intersections) {
      const d = inter.worldY - this.playerWorldY;
      if (d > -2 && d < 145) {
        lightWarn = { state: inter.state, distance: Math.max(0, Math.round(d)), countdown: inter.countdown };
        break;
      }
    }

    let radarWarn: string | undefined;
    if (this.saveState.ownedGears.includes('radar_detector')) {
      for (const cam of this.cameras) {
        const d = cam.worldY - this.playerWorldY;
        if (d > 0 && d < 320) {
          radarWarn = `前方 ${Math.round(d)}m 电子眼测速 · 限速 ${this.zone.speedLimit}`;
          break;
        }
      }
    }

    const targetLabel =
      this.phase === 'to_pickup'
        ? `前往接驾：${this.order.pickupName}`
        : this.phase === 'to_carpool_pickup' && this.activeCarpool
        ? `顺路接拼友：${this.activeCarpool.passenger.name}`
        : this.phase === 'carrying_carpool' && this.activeCarpool
        ? `送拼友至：${this.activeCarpool.dropoffName}`
        : `护送至终点：${this.order.dropoffName}`;

    this.callbacks.onHudUpdate({
      phase: this.phase,
      speedKmh: Math.round(this.playerSpeedKmh),
      maxSpeedKmh: this.stats.maxSpeed,
      speedLimitKmh: this.zone.speedLimit,
      isSpeeding: this.playerSpeedKmh > this.zone.speedLimit + 5,
      distanceRemaining: distRem,
      totalPhaseDistance: totalPhaseDist,
      timeRemaining: Math.round(this.timeRemaining),
      comfort: Math.round(this.comfort),
      durability: Math.round(this.durability),
      maxDurability: this.stats.maxDurability,
      nitroCharge: Math.round(this.nitroCharge),
      nitroActive: this.nitroActive,
      radarWarning: radarWarn,
      quietZoneActive: this.isInQuietZone(this.playerWorldY),
      trafficLightWarning: lightWarn,
      inStopZone: Math.abs(this.phaseTargetY - this.playerWorldY) <= 18,
      zoneName: this.zone.name,
      weather: this.weather,
      targetLabel,
      passengerName: this.order.passenger.name,
      passengerAvatar: this.order.passenger.avatar,
      hasCarpool: this.carpoolPickedUp && !this.carpoolCompleted,
      totalFinesThisTrip: this.penalties.reduce((s, p) => s + p.fine, 0),
      totalEventDelta: this.eventMoneyDelta + this.eventTipBonus,
    });
  }
}
