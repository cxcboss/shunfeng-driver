import { audioEngine } from '../core/audio';
import { createPenaltyRecord, generateCarpoolOffer, settleTrip } from '../core/economy';
import { evaluateTrafficLightPhase, getTrafficProfile, rollTrafficCarSpec } from '../core/trafficModel';
import { getEffectiveCarStats } from '../data/cars';
import { pickRoadEvent } from '../data/events';
import { MAP_ZONE_MAP, rollWeatherForZone, TIME_PERIODS } from '../data/maps';
import type {
  BoardingStatus,
  CameraViewMode,
  CarpoolOffer,
  DrivingHudState,
  GearShift,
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
  DrivingRenderer3D,
  type RenderCamera3D,
  type RenderIntersection3D,
  type RenderStop3D,
  type RenderTraffic3D,
} from './Renderer3D';

export interface DrivingCallbacks {
  onHudUpdate: (hud: DrivingHudState) => void;
  onToast: (text: string, tone?: 'info' | 'good' | 'warn' | 'danger') => void;
  onCameraModeChange: (mode: CameraViewMode) => void;
  onRoadEvent: (event: RoadEvent) => void;
  onCarpoolOffer: (offer: CarpoolOffer) => void;
  onTripComplete: (summary: TripSummary, remainingDurability: number, bonusLicense: number, viralBoost: number) => void;
}

interface InternalTraffic3D extends RenderTraffic3D {
  speedMs: number;
  targetLane: number;
  laneChangeCooldown: number;
  nearMissed: boolean;
  hitCooldown: number;
  honkedReactTimer: number;
}

interface InternalIntersection3D extends RenderIntersection3D {
  triggeredFine: boolean;
}

interface InternalCamera3D extends RenderCamera3D {
  triggered: boolean;
}

interface QuietZoneSpan {
  startMeters: number;
  endMeters: number;
  label: string;
}

/** 每条标准车道宽度（米） */
const LANE_WIDTH_METERS = 3.5;

/**
 * 《顺风老司机 3D》核心 60fps 真实驾驶模拟引擎
 * 完整支持：
 * - 第一人称驾驶舱 / 第三人称车外双视角无缝切换
 * - 拟真方向盘转向 + P/R/D 挂档（含真实倒车！）+ 车门开锁/落锁放乘客上下车完整交互
 * - 动态车流、3D 豪车天价赔付、红绿灯、电子眼、禁鸣区、顺路拼单与 20+ 路上趣事
 */
export class DrivingEngine {
  private renderer3d: DrivingRenderer3D;
  private input: InputController;
  private callbacks: DrivingCallbacks;

  private rafId: number | null = null;
  private lastTimestamp = 0;
  private paused = false;
  private finished = false;

  // 单局上下文
  private saveState!: SaveState;
  private order!: RideOrder;
  private zone!: MapZoneConfig;
  private period!: TimePeriodConfig;
  private weather: WeatherType = 'clear';
  private stats!: ReturnType<typeof getEffectiveCarStats>;
  private roadWidthMeters = 14.0;

  // 玩家 3D 物理与座舱机械状态
  private cameraMode: CameraViewMode = 'cockpit';
  private gear: GearShift = 'D';
  private doorsLocked = true;
  private doorOpenAmount = 0; // 0 = 关闭，1 = 完全敞开
  private doorTargetOpen = 0;
  private wipersOn = false;
  private unlockedDriveWarned = false;

  private playerXMeters = 1.75;
  private playerVx = 0;
  private playerWorldMeters = 0;
  /** 有符号车速：正值为前进，负值为 R 档倒车 (km/h) */
  private signedSpeedKmh = 0;
  private steerAngleRad = 0;
  private playerYaw = 0;
  private playerPitch = 0;
  private playerRoll = 0;

  private durability = 100;
  private comfort = 88;
  private nitroCharge = 60;
  private nitroActive = false;
  private brakingVisual = false;
  private hornCooldown = 0;
  private hitStopTimer = 0;

  // 行程阶段与“停车 -> 解锁 -> 3D乘客跑上/下车 -> 关门”仪式感状态机
  private phase: DrivingHudState['phase'] = 'to_pickup';
  private phaseStartMeters = 0;
  private phaseTargetMeters = 280;
  private mainDropoffMeters = 1050;
  private timeRemaining = 36;
  private latePenaltyAppliedPickup = false;
  private latePenaltyAppliedDropoff = false;
  private pickupLateFailTimer = 0;

  private boardingStatus: BoardingStatus = 'driving';
  private boardingAnimTimer = 0;
  private passengerWalkProgress = 0; // 0=路边挥手, 1=车门旁
  private knockReminderCooldown = 0;
  private lockReminderTimer = 0;

  // 顺路拼单
  private carpoolOfferTriggered = false;
  private activeCarpool: CarpoolOffer | null = null;
  private carpoolPickedUp = false;
  private carpoolCompleted = false;

  // 罚单、事件与统计
  private penalties: PenaltyRecord[] = [];
  private eventMoneyDelta = 0;
  private eventTipBonus = 0;
  private bonusLicenseDelta = 0;
  private viralBoostGained = 0;
  private nearMissCount = 0;
  private eventsTriggered = 0;
  private usedEventIds = new Set<string>();
  private nextEventWorldMeters = 0;

  // 动态 3D 世界实体
  private timeSec = 0;
  private nextEntityId = 1;
  private traffic: InternalTraffic3D[] = [];
  private spawnTimer = 0;
  private intersections: InternalIntersection3D[] = [];
  private cameras: InternalCamera3D[] = [];
  private quietZones: QuietZoneSpan[] = [];

  // Game Feel 镜头震动与反馈
  private trauma = 0;
  private shakeClock = 0;
  private cameraFlashAlpha = 0;
  private damageFlashAlpha = 0;
  private radarWarnedIds = new Set<number>();
  private hudEmitAccum = 0;
  private tireSoundCooldown = 0;

  constructor(canvas: HTMLCanvasElement, input: InputController, callbacks: DrivingCallbacks) {
    this.renderer3d = new DrivingRenderer3D(canvas);
    this.input = input;
    this.callbacks = callbacks;
    window.addEventListener('resize', () => this.renderer3d.resize());
  }

  public startTrip(state: SaveState, order: RideOrder): void {
    this.stop();
    this.saveState = state;
    this.order = order;
    this.zone = MAP_ZONE_MAP[order.zoneId];
    this.period = TIME_PERIODS[state.periodIndex % TIME_PERIODS.length];
    this.weather = rollWeatherForZone(order.zoneId, this.period.id);
    this.stats = getEffectiveCarStats(state.currentCarId, state.carUpgrades[state.currentCarId]);

    this.roadWidthMeters = this.zone.lanes * LANE_WIDTH_METERS;
    this.cameraMode = state.cameraMode ?? 'cockpit';
    this.gear = 'D';
    this.doorsLocked = true;
    this.doorOpenAmount = 0;
    this.doorTargetOpen = 0;
    this.wipersOn = this.weather === 'rain';
    this.unlockedDriveWarned = false;

    // 起始位置放在偏右车道，方便进站接驾
    this.playerXMeters = this.getLaneCenterX(Math.min(this.zone.lanes - 1, Math.floor(this.zone.lanes / 2)));
    this.playerVx = 0;
    this.playerWorldMeters = 0;
    this.signedSpeedKmh = 28; // 平顺发车初速度
    this.steerAngleRad = 0;
    this.playerYaw = 0;
    this.playerPitch = 0;
    this.playerRoll = 0;

    this.durability = state.carDurability[state.currentCarId] ?? this.stats.maxDurability;
    this.comfort = Math.min(100, this.stats.comfort + (state.ownedGears.includes('mint_water_kit') ? 10 : 0));
    this.nitroCharge = state.ownedGears.includes('turbo_nitro') ? 100 : 50;
    this.nitroActive = false;
    this.brakingVisual = false;
    this.hornCooldown = 0;
    this.hitStopTimer = 0;

    // 适当精炼单趟 3D 距离，让每一段既充实又节奏紧凑爽快
    this.phase = 'to_pickup';
    this.phaseStartMeters = 0;
    this.phaseTargetMeters = Math.max(190, Math.round(order.pickupDistance * 0.72));
    this.mainDropoffMeters = this.phaseTargetMeters + Math.max(460, Math.round(order.tripDistance * 0.74));
    this.timeRemaining = order.pickupTimeLimit + 10;
    this.latePenaltyAppliedPickup = false;
    this.latePenaltyAppliedDropoff = false;
    this.pickupLateFailTimer = 0;

    this.boardingStatus = 'driving';
    this.boardingAnimTimer = 0;
    this.passengerWalkProgress = 0;
    this.knockReminderCooldown = 0;
    this.lockReminderTimer = 0;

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
    this.nextEventWorldMeters = this.phaseTargetMeters + (this.mainDropoffMeters - this.phaseTargetMeters) * (0.32 + Math.random() * 0.2);

    this.timeSec = 0;
    this.traffic = [];
    this.radarWarnedIds.clear();
    this.trauma = 0;
    this.cameraFlashAlpha = 0;
    this.damageFlashAlpha = 0;
    this.paused = false;
    this.finished = false;

    this.generateRoadInfrastructure(this.mainDropoffMeters + 500);
    this.renderer3d.setupTripScene(this.zone, this.period, this.weather, this.stats.car, this.roadWidthMeters);
    this.seedInitialTraffic();
    this.input.resetAll();

    audioEngine.startEngine(this.stats.car.tier === 'electric');
    this.callbacks.onToast(
      `已进入 3D 驾驶舱！前往蓝色光柱停稳并按 🔓 解锁接 ${order.passenger.avatar}${order.passenger.name}`,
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

  public resolveRoadEventOption(option: RoadEventOption): void {
    const out = option.outcome;
    this.eventMoneyDelta += out.moneyDelta;
    this.eventTipBonus += out.tipDelta ?? 0;
    this.comfort = Math.max(0, Math.min(100, this.comfort + out.comfortDelta));
    if (out.timeDelta) this.timeRemaining = Math.max(5, this.timeRemaining + out.timeDelta);
    if (out.durabilityDelta) {
      this.durability = Math.max(5, Math.min(this.stats.maxDurability, this.durability + out.durabilityDelta));
    }
    if (out.licenseDelta) this.bonusLicenseDelta += out.licenseDelta;
    if (out.viralBoostTrips) this.viralBoostGained += out.viralBoostTrips;

    const totalGain = out.moneyDelta + (out.tipDelta ?? 0);
    if (totalGain > 0) audioEngine.playCashRegister();
    else if (totalGain < 0) audioEngine.playFineAlert();

    this.setPaused(false);
  }

  public resolveCarpoolDecision(accept: boolean, offer: CarpoolOffer): void {
    if (accept) {
      this.activeCarpool = offer;
      this.carpoolPickedUp = false;
      this.phase = 'to_carpool_pickup';
      this.phaseStartMeters = this.playerWorldMeters;
      this.phaseTargetMeters = this.playerWorldMeters + 165;
      this.mainDropoffMeters += Math.round(offer.extraDistance * 0.72);
      this.timeRemaining += offer.extraTimeLimit + 8;
      this.passengerWalkProgress = 0;
      audioEngine.playGrabSuccess();
      this.callbacks.onToast(`顺路拼单成功！前方 165m 蓝色光柱停车解锁接 ${offer.passenger.name}`, 'good');
    } else {
      this.callbacks.onToast('已婉拒顺路拼单，专心护送当前乘客！', 'info');
    }
    this.setPaused(false);
  }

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

    this.renderCurrent3DFrame();
  };

  private stepSimulation(dt: number): void {
    this.timeSec += dt;
    const inp = this.input.sample(dt);
    const isRain = this.weather === 'rain';
    const hasNitroGear = this.saveState.ownedGears.includes('turbo_nitro');

    // 1. 视角切换（第一人称驾驶舱 ↔ 第三人称车外）
    if (inp.toggleCameraPressed) {
      this.cameraMode = this.cameraMode === 'cockpit' ? 'chase' : 'cockpit';
      this.callbacks.onCameraModeChange(this.cameraMode);
      audioEngine.playGearShift();
      this.callbacks.onToast(
        this.cameraMode === 'cockpit' ? '🎥 已切换：第一人称沉浸驾驶舱视角' : '🎥 已切换：第三人称车外追尾视角',
        'info'
      );
    }

    // 2. 雨刮开关
    if (inp.toggleWipersPressed) {
      this.wipersOn = !this.wipersOn;
      audioEngine.playGearShift();
      this.callbacks.onToast(this.wipersOn ? '🌧️ 前挡风玻璃雨刮已开启' : '🌧️ 雨刮已关闭', 'info');
    }

    // 3. 档位切换 P / R / D
    if (inp.requestedGear && inp.requestedGear !== this.gear) {
      const absSpd = Math.abs(this.signedSpeedKmh);
      if (absSpd > 14 && (inp.requestedGear === 'P' || inp.requestedGear === 'R')) {
        this.callbacks.onToast('⚠️ 请先踩刹车减速后再挂入 P / R 档！', 'warn');
      } else {
        this.gear = inp.requestedGear;
        audioEngine.playGearShift();
        if (this.gear === 'P') {
          this.signedSpeedKmh = 0;
        }
        const gearLabels: Record<GearShift, string> = {
          P: '🅿️ 已挂入 P 档（驻车）',
          R: '🔄 已挂入 R 档（倒车）踩油门即可后退',
          D: '▶️ 已挂入 D 档（前进）',
        };
        this.callbacks.onToast(gearLabels[this.gear], 'info');
      }
    }

    // 4. 车门开锁 / 落锁操作（抖音爆款网约车模拟器灵魂交互！）
    if (inp.toggleLockPressed) {
      this.handleToggleDoorLock();
    }

    // 5. 如果正在播放 3D 乘客跑上/下车开关门动画，则锁定车体等待动画完成（约 1.55 秒）
    if (this.boardingStatus === 'boarding_anim') {
      this.signedSpeedKmh = 0;
      this.brakingVisual = true;
      this.boardingAnimTimer += dt;
      const isPickupPhase = this.phase === 'to_pickup' || this.phase === 'to_carpool_pickup';

      if (isPickupPhase) {
        // 乘客从路边跑向车门 -> 上车消失 -> 车门“砰”合上
        this.passengerWalkProgress = Math.min(1, this.boardingAnimTimer / 0.95);
        this.doorTargetOpen = this.boardingAnimTimer < 1.15 ? 1 : 0;
      } else {
        // 下车：车门打开 -> 乘客从车门走向路边挥手 -> 关门
        this.passengerWalkProgress = Math.max(0, 1 - this.boardingAnimTimer / 1.05);
        this.doorTargetOpen = this.boardingAnimTimer < 1.15 ? 1 : 0;
      }

      if (this.boardingAnimTimer >= 1.45) {
        audioEngine.playDoorOpenClose(false);
        this.doorTargetOpen = 0;
        this.boardingStatus = 'driving';
        this.completeCurrentPhase();
      }

      this.doorOpenAmount += (this.doorTargetOpen - this.doorOpenAmount) * Math.min(1, dt * 8);
      this.updateTraffic(dt);
      this.updateIntersectionsAndCameras(dt, this.playerWorldMeters);
      this.updateEffects(dt);
      this.emitHud();
      return;
    }

    // 6. 氮气超车（仅 D 档生效）
    const wantsNitro =
      inp.nitro && this.gear === 'D' && this.nitroCharge > 8 && (hasNitroGear || this.stats.car.tier === 'supercar');
    if (wantsNitro) {
      this.nitroActive = true;
      this.nitroCharge = Math.max(0, this.nitroCharge - dt * 36);
    } else {
      this.nitroActive = false;
      this.nitroCharge = Math.min(100, this.nitroCharge + dt * (hasNitroGear ? 16 : 8));
    }

    // 7. 真实纵向加减速物理（支持 P 档驻车、R 档倒车、D 档加速与柔和滑行）
    const prevSpeed = this.signedSpeedKmh;
    const effectiveMaxSpeed = this.stats.maxSpeed * (this.nitroActive ? 1.24 : 1.0);
    this.brakingVisual = inp.brake || this.gear === 'P';

    if (this.gear === 'P') {
      // 驻车档强锁定
      this.signedSpeedKmh *= Math.exp(-16 * dt);
      if (Math.abs(this.signedSpeedKmh) < 0.5) this.signedSpeedKmh = 0;
      if (inp.gas) {
        // 贴心人性化：若玩家在 P 档猛踩油门且乘客已上车，提示挂 D 档
        if (this.lockReminderTimer <= 0) {
          this.lockReminderTimer = 2.0;
          this.callbacks.onToast('🅿️ 当前在驻车 P 档！请先点击【D 档】再踩油门发车！', 'warn');
        }
      }
    } else if (inp.brake) {
      const rainPenalty = isRain ? 0.78 + this.saveState.carUpgrades[this.saveState.currentCarId].tires * 0.04 : 1.0;
      const decel = 92 * this.stats.braking * rainPenalty;
      if (this.signedSpeedKmh > 0) {
        this.signedSpeedKmh = Math.max(0, this.signedSpeedKmh - decel * dt);
      } else if (this.signedSpeedKmh < 0) {
        this.signedSpeedKmh = Math.min(0, this.signedSpeedKmh + decel * dt);
      }
      if (Math.abs(prevSpeed) > 66) {
        this.comfort = Math.max(
          0,
          this.comfort - dt * (this.order.passenger.trait === 'motion_sick' || this.order.passenger.trait === 'fragile' ? 15 : 5)
        );
        if (this.tireSoundCooldown <= 0) {
          audioEngine.playTireScreech();
          this.tireSoundCooldown = 0.55;
        }
      }
    } else if (this.gear === 'D') {
      if (inp.gas || this.nitroActive) {
        const accel = 44 * this.stats.acceleration * (this.nitroActive ? 1.75 : 1.0);
        this.signedSpeedKmh = Math.min(effectiveMaxSpeed, this.signedSpeedKmh + accel * dt);
      } else {
        // 真实自动挡缓慢滑行阻力（比 2D 更可控，靠近停靠区轻松刹停！）
        const coastDrag = this.signedSpeedKmh > 18 ? 11.5 : 6.0;
        this.signedSpeedKmh = Math.max(0, this.signedSpeedKmh - coastDrag * dt);
      }
    } else if (this.gear === 'R') {
      // R 档真实倒车（最高倒车时速 28 km/h）
      if (inp.gas) {
        this.signedSpeedKmh = Math.max(-28, this.signedSpeedKmh - 26 * dt);
      } else {
        this.signedSpeedKmh = Math.min(0, this.signedSpeedKmh + 14 * dt);
      }
    }

    // 没锁车门就飙车的安全提醒！
    if (!this.doorsLocked && Math.abs(this.signedSpeedKmh) > 42 && !this.unlockedDriveWarned && this.phase !== 'to_pickup') {
      this.unlockedDriveWarned = true;
      this.comfort = Math.max(0, this.comfort - 7);
      this.callbacks.onToast('⚠️ 乘客惊呼：“师傅车门还没落锁呢！快按 🔒 锁门！”', 'warn');
    }

    // 车身俯仰（加速微微抬头，急刹明显点头，极具 3D 驾驶舱真实悬架感！）
    const accelRate = (this.signedSpeedKmh - prevSpeed) / Math.max(0.01, dt);
    const targetPitch = Math.max(-0.045, Math.min(0.05, accelRate * 0.00055));
    this.playerPitch += (targetPitch - this.playerPitch) * Math.min(1, dt * 8);

    // 8. 方向盘连续转向物理（R 档倒车转向方向反转，拟真！）
    this.steerAngleRad += (inp.steerValue * 2.8 - this.steerAngleRad) * Math.min(1, dt * 14);
    const handlingFactor = this.stats.handling * (isRain ? 0.86 : 1.0);
    const absSpd = Math.abs(this.signedSpeedKmh);
    const speedFactor = Math.min(1.0, absSpd / 20);
    const reverseSign = this.signedSpeedKmh < -0.5 ? -1 : 1;

    const targetVx = inp.steerValue * 7.8 * handlingFactor * speedFactor * reverseSign;
    this.playerVx += (targetVx - this.playerVx) * (1 - Math.exp(-11 * dt));
    this.playerXMeters += this.playerVx * dt;

    // 护栏边界限位
    const halfLimit = this.roadWidthMeters / 2 - 1.15;
    if (this.playerXMeters < -halfLimit) {
      this.playerXMeters = -halfLimit;
      if (this.playerVx < -3.8 && absSpd > 28) this.handleBarrierScrape();
      this.playerVx = Math.max(0, this.playerVx * -0.2);
    } else if (this.playerXMeters > halfLimit) {
      this.playerXMeters = halfLimit;
      if (this.playerVx > 3.8 && absSpd > 28) this.handleBarrierScrape();
      this.playerVx = Math.min(0, this.playerVx * -0.2);
    }

    // 车身偏航角与过弯侧倾（3D 驾驶舱视觉灵魂！）
    const targetYaw = Math.max(-0.22, Math.min(0.22, this.playerVx * 0.028));
    this.playerYaw += (targetYaw - this.playerYaw) * Math.min(1, dt * 10);
    const targetRoll = Math.max(-0.05, Math.min(0.05, -this.playerVx * 0.0065));
    this.playerRoll += (targetRoll - this.playerRoll) * Math.min(1, dt * 9);

    // 9. 推进世界里程
    const prevWorldMeters = this.playerWorldMeters;
    this.playerWorldMeters = Math.max(0, this.playerWorldMeters + (this.signedSpeedKmh / 3.6) * dt);

    // 10. 鸣笛交互
    if (this.hornCooldown > 0) this.hornCooldown -= dt;
    if (this.lockReminderTimer > 0) this.lockReminderTimer -= dt;
    if (this.knockReminderCooldown > 0) this.knockReminderCooldown -= dt;
    if (inp.hornPressed && this.hornCooldown <= 0) {
      this.triggerHorn();
    }

    // 11. 引擎音效与车门平滑开合
    audioEngine.updateEngine(absSpd, this.stats.maxSpeed, this.nitroActive, this.stats.car.tier === 'electric');
    this.doorOpenAmount += (this.doorTargetOpen - this.doorOpenAmount) * Math.min(1, dt * 8);

    // 12. 倒计时、红绿灯/电子眼交规、NPC 车流、停靠解锁判定与奇遇
    this.updateTimersAndComfort(dt);
    this.updateIntersectionsAndCameras(dt, prevWorldMeters);
    this.updateTraffic(dt);
    this.checkMilestonesAndBoarding(dt);
    this.updateEffects(dt);

    // 13. 节流推送 HUD
    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.065) {
      this.hudEmitAccum = 0;
      this.emitHud();
    }
  }

  /** 处理玩家点击「🔓 开锁 / 🔒 锁门」按钮 */
  private handleToggleDoorLock(): void {
    const absSpd = Math.abs(this.signedSpeedKmh);
    const dist = this.phaseTargetMeters - this.playerWorldMeters;
    const inStopZone = Math.abs(dist) <= 15;

    if (this.doorsLocked) {
      // 准备解锁车门
      if (absSpd > 10) {
        this.callbacks.onToast('⚠️ 车速太快！请先踩刹车停稳再解锁车门！', 'warn');
        return;
      }
      this.doorsLocked = false;
      this.unlockedDriveWarned = false;
      audioEngine.playDoorLock(false);

      // 若正停在发光接送区，立刻触发 3D 开门 + 乘客小跑上下车动画！
      if (inStopZone) {
        this.beginBoardingSequence();
      } else {
        this.callbacks.onToast('🔓 中控车门已解锁（到达蓝/绿光柱停稳即可上下客）', 'info');
      }
    } else {
      // 准备落锁车门
      this.doorsLocked = true;
      this.doorTargetOpen = 0;
      audioEngine.playDoorLock(true);
      if (this.boardingStatus === 'need_lock_hint') {
        this.boardingStatus = 'driving';
        this.comfort = Math.min(100, this.comfort + 4);
        this.callbacks.onToast('🔒 车门已安全落锁！乘客赞赏你的细致规范 (+4 满意度)', 'good');
      } else {
        this.callbacks.onToast('🔒 车门已落锁，安全出发！', 'info');
      }
    }
    this.emitHud();
  }

  /** 启动 3D 乘客跑上车 / 跑下车的仪式感动画 */
  private beginBoardingSequence(): void {
    this.boardingStatus = 'boarding_anim';
    this.boardingAnimTimer = 0;
    this.doorTargetOpen = 1;
    audioEngine.playDoorOpenClose(true);

    // 停稳前贴心挂入 P 档有额外规范加分
    if (this.gear === 'P') {
      this.comfort = Math.min(100, this.comfort + 6);
      this.callbacks.onToast('🅿️ 规范挂 P 档停稳开门！乘客好感 +6！', 'good');
    } else {
      const isPickup = this.phase === 'to_pickup' || this.phase === 'to_carpool_pickup';
      this.callbacks.onToast(
        isPickup ? '🚪 车门已开！乘客正跑上车…' : '🚪 车门已开！乘客正在安全下车…',
        'good'
      );
    }
  }

  private checkMilestonesAndBoarding(dt: number): void {
    const dist = this.phaseTargetMeters - this.playerWorldMeters;
    const absSpd = Math.abs(this.signedSpeedKmh);

    // 1. 检查路上爆笑趣事事件
    if (
      (this.phase === 'carrying' || this.phase === 'carrying_carpool') &&
      this.playerWorldMeters >= this.nextEventWorldMeters &&
      dist > 70 &&
      this.eventsTriggered < 2
    ) {
      const ev = pickRoadEvent({
        zoneId: this.zone.id,
        periodId: this.period.id,
        trait: this.order.passenger.trait,
        usedEventIds: this.usedEventIds,
      });
      this.nextEventWorldMeters = this.playerWorldMeters + 400 + Math.random() * 200;
      if (ev) {
        this.usedEventIds.add(ev.id);
        this.eventsTriggered += 1;
        this.setPaused(true);
        audioEngine.playOrderPing();
        this.callbacks.onRoadEvent(ev);
        return;
      }
    }

    // 2. 检查途中“顺路拼单”弹窗
    if (
      this.phase === 'carrying' &&
      this.order.canCarpool &&
      !this.carpoolOfferTriggered &&
      this.playerWorldMeters > this.phaseStartMeters + (this.mainDropoffMeters - this.phaseStartMeters) * 0.25 &&
      dist > 230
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

    // 3. 进站停靠 + 解锁开门上下客判定！
    const inStopZone = Math.abs(dist) <= 15;
    if (inStopZone) {
      if (absSpd > 8) {
        this.boardingStatus = 'need_stop';
      } else if (this.doorsLocked) {
        this.boardingStatus = 'need_unlock';
        // 乘客在车窗外敲玻璃提醒解锁！
        if (this.knockReminderCooldown <= 0) {
          this.knockReminderCooldown = 3.2;
          audioEngine.playPassengerKnock();
          const isPickup = this.phase === 'to_pickup' || this.phase === 'to_carpool_pickup';
          this.callbacks.onToast(
            isPickup
              ? `✊ ${this.order.passenger.avatar} 敲敲车窗：“师傅门锁着呢，快按 🔓 解锁开门呀！”`
              : `✊ 乘客提醒：“师傅到啦！请按 🔓 解锁车门放我下车~”`,
            'warn'
          );
        }
      } else {
        // 车停稳且门已解锁，直接触发 3D 上下客动画！
        this.beginBoardingSequence();
      }
    } else if (dist < -16) {
      // 冲过站台提示：可以挂 R 档真实倒车回到光柱！
      this.boardingStatus = 'need_stop';
      if (this.lockReminderTimer <= 0) {
        this.lockReminderTimer = 2.6;
        this.callbacks.onToast('🔄 冲过站台了！踩刹车停稳，挂【R 倒车档】倒回发光区吧！', 'warn');
      }
    } else if (this.boardingStatus !== 'need_lock_hint') {
      this.boardingStatus = 'driving';
    }
  }

  private completeCurrentPhase(): void {
    audioEngine.playCashRegister();

    if (this.phase === 'to_pickup') {
      this.phase = 'carrying';
      this.phaseStartMeters = this.playerWorldMeters;
      this.phaseTargetMeters = this.mainDropoffMeters;
      this.timeRemaining = this.order.tripTimeLimit + 10;
      this.boardingStatus = 'need_lock_hint';
      this.passengerWalkProgress = 1;
      this.callbacks.onToast(
        `${this.order.passenger.avatar}${this.order.passenger.name}已上车：“${this.order.passenger.greeting}” 记得按 🔒 锁门挂 D 档出发！`,
        'good'
      );
      return;
    }

    if (this.phase === 'to_carpool_pickup' && this.activeCarpool) {
      this.carpoolPickedUp = true;
      this.phase = 'carrying_carpool';
      this.phaseStartMeters = this.playerWorldMeters;
      this.phaseTargetMeters = Math.min(
        this.mainDropoffMeters - 170,
        this.playerWorldMeters + Math.max(210, Math.round(this.activeCarpool.extraDistance * 0.72))
      );
      this.boardingStatus = 'need_lock_hint';
      this.callbacks.onToast(`拼友 ${this.activeCarpool.passenger.name} 上车落座！锁门挂 D 档双倍赚钱！`, 'good');
      return;
    }

    if (this.phase === 'carrying_carpool' && this.activeCarpool) {
      this.carpoolCompleted = true;
      this.phase = 'carrying';
      this.phaseStartMeters = this.playerWorldMeters;
      this.phaseTargetMeters = this.mainDropoffMeters;
      this.boardingStatus = 'need_lock_hint';
      this.callbacks.onToast(`拼单送达 +¥${this.activeCarpool.bonusFare}！锁好门继续送主乘客至终点！`, 'good');
      return;
    }

    this.finishTrip(true);
  }

  private triggerHorn(): void {
    this.hornCooldown = 0.7;
    audioEngine.playHorn();

    if (this.isInQuietZone(this.playerWorldMeters)) {
      const rec = createPenaltyRecord('horn_quiet', this.saveState.ownedGears);
      this.penalties.push(rec);
      audioEngine.playFineAlert();
      this.comfort = Math.max(0, this.comfort - 8);
      this.callbacks.onToast(`🔇 医院/学校禁鸣区按喇叭！罚款 -¥${rec.fine}`, 'danger');
      return;
    }

    if (this.order.passenger.trait === 'silent') {
      this.comfort = Math.max(0, this.comfort - 5);
    }

    let yielded = false;
    for (const npc of this.traffic) {
      const dy = npc.worldMeters - this.playerWorldMeters;
      const dx = Math.abs(npc.xMeters - this.playerXMeters);
      if (dy > 4 && dy < 55 && dx < LANE_WIDTH_METERS * 0.75 && npc.laneChangeCooldown <= 0) {
        const curLane = this.getNearestLaneIndex(npc.xMeters);
        const candidates = [curLane - 1, curLane + 1].filter((l) => l >= 0 && l < this.zone.lanes);
        for (const cand of candidates) {
          if (this.isLaneClearForNpc(cand, npc.worldMeters, npc.id)) {
            npc.targetLane = cand;
            npc.turnSignal = cand < curLane ? -1 : 1;
            npc.laneChangeCooldown = 3.0;
            npc.honkedReactTimer = 1.3;
            yielded = true;
            break;
          }
        }
      }
    }
    if (yielded) {
      this.callbacks.onToast('📯 嘀嘀！前方慢车打转向灯为你让道！', 'info');
    }
  }

  private updateTimersAndComfort(dt: number): void {
    this.timeRemaining -= dt;
    if (Math.abs(this.signedSpeedKmh) < 8 && this.phase !== 'to_pickup' && this.boardingStatus === 'driving') {
      const radioMult = this.saveState.ownedGears.includes('hifi_radio') ? 0.65 : 1.0;
      const traitMult = this.order.passenger.trait === 'rush' ? 1.8 : this.order.passenger.trait === 'talkative' ? 0.45 : 1.0;
      this.comfort = Math.max(0, this.comfort - dt * 0.85 * radioMult * traitMult);
    }

    if (this.timeRemaining <= 0) {
      if (this.phase === 'to_pickup') {
        if (!this.latePenaltyAppliedPickup) {
          this.latePenaltyAppliedPickup = true;
          const rec = createPenaltyRecord('pickup_late', this.saveState.ownedGears);
          this.penalties.push(rec);
          audioEngine.playFineAlert();
          this.comfort = Math.max(0, this.comfort - 18);
          this.callbacks.onToast(`⏰ 接驾等待超时！扣违约金 ¥${rec.fine}，快赶到解锁接人！`, 'danger');
        }
        this.pickupLateFailTimer += dt;
        if (this.pickupLateFailTimer >= 14) {
          this.finishTrip(false, '接驾等待超时太久，乘客取消了顺风车订单');
        }
      } else if (!this.latePenaltyAppliedDropoff) {
        this.latePenaltyAppliedDropoff = true;
        const rec = createPenaltyRecord('dropoff_late', this.saveState.ownedGears);
        this.penalties.push(rec);
        audioEngine.playFineAlert();
        this.comfort = Math.max(0, this.comfort - 20);
        this.callbacks.onToast(`⏰ 送达超时！扣延误费 ¥${rec.fine}，尽快送达！`, 'danger');
      }
    }
  }

  private updateIntersectionsAndCameras(dt: number, prevWorldMeters: number): void {
    for (const inter of this.intersections) {
      const ph = evaluateTrafficLightPhase(this.timeSec, inter.id * 5.7);
      inter.state = ph.state;
      inter.countdown = ph.countdown;

      if (!inter.triggeredFine && prevWorldMeters <= inter.worldMeters && this.playerWorldMeters > inter.worldMeters) {
        if (inter.state === 'red') {
          inter.triggeredFine = true;
          const rec = createPenaltyRecord('red_light', this.saveState.ownedGears);
          this.penalties.push(rec);
          this.cameraFlashAlpha = 0.95;
          this.addTrauma(0.35);
          audioEngine.playFineAlert();
          this.comfort = Math.max(0, this.comfort - (this.order.passenger.trait === 'cop_undercover' ? 35 : 18));
          this.callbacks.onToast(`🚦 咔嚓！闯红灯高清抓拍：罚款 ¥${rec.fine}，驾照扣 ${rec.licensePoints} 分！`, 'danger');
        }
      }
    }

    const hasRadar = this.saveState.ownedGears.includes('radar_detector');
    for (const cam of this.cameras) {
      if (cam.flashAlpha > 0) cam.flashAlpha = Math.max(0, cam.flashAlpha - dt * 2.5);
      const distAhead = cam.worldMeters - this.playerWorldMeters;
      if (hasRadar && distAhead > 10 && distAhead < 260 && !this.radarWarnedIds.has(cam.id)) {
        this.radarWarnedIds.add(cam.id);
        audioEngine.playRadarBeep();
        this.callbacks.onToast(`📡 电子狗预警：前方 ${Math.round(distAhead)}m 测速抓拍（限速 ${this.zone.speedLimit}）`, 'warn');
      }

      if (!cam.triggered && prevWorldMeters <= cam.worldMeters && this.playerWorldMeters > cam.worldMeters) {
        cam.triggered = true;
        if (Math.abs(this.signedSpeedKmh) > this.zone.speedLimit + 5) {
          cam.flashAlpha = 1.0;
          this.cameraFlashAlpha = 0.85;
          const rec = createPenaltyRecord('speeding', this.saveState.ownedGears);
          this.penalties.push(rec);
          audioEngine.playFineAlert();
          this.comfort = Math.max(0, this.comfort - 10);
          this.callbacks.onToast(`📸 电子眼超速抓拍！罚款 ¥${rec.fine}，驾照扣 ${rec.licensePoints} 分！`, 'danger');
        }
      }
    }
  }

  private updateTraffic(dt: number): void {
    const profile = getTrafficProfile(this.zone.id, this.period.id);

    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0 && this.traffic.length < profile.maxActiveCars) {
      this.spawnTimer = profile.spawnIntervalSec * (0.75 + Math.random() * 0.65);
      this.spawnOneTrafficCar();
    }

    const keep: InternalTraffic3D[] = [];
    for (const npc of this.traffic) {
      if (npc.laneChangeCooldown > 0) npc.laneChangeCooldown -= dt;
      if (npc.hitCooldown > 0) npc.hitCooldown -= dt;
      if (npc.honkedReactTimer > 0) npc.honkedReactTimer -= dt;

      let desiredSpeedMs = npc.spec.baseSpeedKmh / 3.6;
      npc.braking = false;

      // 遇红灯提前排队刹停
      for (const inter of this.intersections) {
        const d = inter.worldMeters - npc.worldMeters;
        if (d > 2 && d < 32 && (inter.state === 'red' || inter.state === 'yellow')) {
          desiredSpeedMs = Math.min(desiredSpeedMs, Math.max(0, (d - 4.5) * 0.6));
          npc.braking = true;
        }
      }

      // 同车道跟车防穿模
      for (const other of this.traffic) {
        if (other.id === npc.id) continue;
        if (Math.abs(other.xMeters - npc.xMeters) < 1.8) {
          const gap = other.worldMeters - npc.worldMeters;
          if (gap > 0 && gap < 14) {
            desiredSpeedMs = Math.min(desiredSpeedMs, Math.max(0, other.speedMs * 0.85));
            npc.braking = true;
          }
        }
      }

      // 路怒随机变道
      if (
        npc.laneChangeCooldown <= 0 &&
        npc.worldMeters > this.playerWorldMeters + 22 &&
        npc.worldMeters < this.playerWorldMeters + 85 &&
        Math.random() < profile.aggressiveLaneChangeRate * dt * 0.35
      ) {
        const curLane = this.getNearestLaneIndex(npc.xMeters);
        const dir = Math.random() < 0.5 ? -1 : 1;
        const target = curLane + dir;
        if (target >= 0 && target < this.zone.lanes && this.isLaneClearForNpc(target, npc.worldMeters, npc.id)) {
          npc.targetLane = target;
          npc.turnSignal = dir as -1 | 1;
          npc.laneChangeCooldown = 4.5;
        }
      }

      npc.speedMs += (desiredSpeedMs - npc.speedMs) * Math.min(1, dt * 4);
      npc.worldMeters += npc.speedMs * dt;

      const targetX = this.getLaneCenterX(npc.targetLane);
      const dx = targetX - npc.xMeters;
      if (Math.abs(dx) > 0.06) {
        const step = Math.sign(dx) * Math.min(Math.abs(dx), 3.6 * dt);
        npc.xMeters += step;
        npc.yaw = Math.sign(dx) * 0.12;
      } else {
        npc.xMeters = targetX;
        npc.yaw *= 0.82;
        if (npc.honkedReactTimer <= 0) npc.turnSignal = 0;
      }

      // 3D AABB 精准碰撞与惊险擦肩（米制单位）
      const npcHalfW = npc.spec.isEbike ? 0.5 : npc.spec.kind === 'truck' ? 1.25 : 0.96;
      const npcHalfL = npc.spec.isEbike ? 1.0 : npc.spec.kind === 'truck' ? 3.8 : 2.25;
      const distX = Math.abs(npc.xMeters - this.playerXMeters);
      const distZ = Math.abs(npc.worldMeters - this.playerWorldMeters);
      const hitW = npcHalfW + 0.92;
      const hitL = npcHalfL + 2.1;

      if (distX < hitW && distZ < hitL && npc.hitCooldown <= 0) {
        npc.hitCooldown = 1.25;
        this.handleVehicleCollision(npc);
      } else if (
        !npc.nearMissed &&
        Math.abs(this.signedSpeedKmh) > 58 &&
        distX < hitW + 0.95 &&
        distZ < hitL + 1.0 &&
        npc.worldMeters < this.playerWorldMeters - 1.5
      ) {
        npc.nearMissed = true;
        this.handleNearMiss();
      }

      if (npc.worldMeters > this.playerWorldMeters - 40 && npc.worldMeters < this.playerWorldMeters + 165) {
        keep.push(npc);
      }
    }
    this.traffic = keep;
  }

  private handleVehicleCollision(npc: InternalTraffic3D): void {
    const type: PenaltyRecord['type'] = npc.spec.isLuxury
      ? 'crash_luxury'
      : npc.spec.isEbike
      ? 'crash_ebike'
      : 'crash_normal';
    const rec = createPenaltyRecord(type, this.saveState.ownedGears);
    this.penalties.push(rec);

    const baseDmg = npc.spec.kind === 'truck' ? 26 : npc.spec.isEbike ? 12 : 18;
    const realDmg = Math.max(5, Math.round(baseDmg * (1 - this.stats.damageReduction)));
    this.durability = Math.max(0, this.durability - realDmg);
    this.comfort = Math.max(0, this.comfort - (this.order.passenger.trait === 'fragile' ? 34 : 22));

    const pushDir = this.playerXMeters >= npc.xMeters ? 1 : -1;
    this.playerVx = pushDir * 5.2;
    this.signedSpeedKmh *= 0.42;
    this.hitStopTimer = npc.spec.isLuxury ? 0.085 : 0.05;
    this.addTrauma(npc.spec.isLuxury ? 0.9 : 0.58);
    this.damageFlashAlpha = 1.0;
    audioEngine.playCrash(true);

    this.callbacks.onToast(
      npc.spec.isLuxury
        ? `💥 惨撞天价豪车！${rec.label}：-¥${rec.fine}`
        : `💥 撞到${npc.spec.name}！赔付 -¥${rec.fine}`,
      'danger'
    );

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
    this.addTrauma(0.32);
    this.damageFlashAlpha = 0.55;
    audioEngine.playCrash(false);
    this.callbacks.onToast(`刮蹭路缘护栏，修车赔付 -¥${rec.fine}`, 'warn');
    if (this.durability <= 0) {
      this.finishTrip(false, '车身损毁抛锚，无法继续行驶');
    }
  }

  private handleNearMiss(): void {
    this.nearMissCount += 1;
    this.nitroCharge = Math.min(100, this.nitroCharge + 14);
    audioEngine.playNearMiss();
    if (this.order.passenger.trait === 'motion_sick' || this.order.passenger.trait === 'fragile') {
      this.comfort = Math.max(0, this.comfort - 7);
      this.callbacks.onToast('😱 太贴近前车了！乘客吓得抓紧扶手', 'warn');
    } else {
      this.eventTipBonus += 12;
      this.callbacks.onToast('⚡ 老司机极限擦肩！乘客佩服 +¥12 小费', 'good');
    }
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

  private generateRoadInfrastructure(totalMeters: number): void {
    this.intersections = [];
    this.cameras = [];
    this.quietZones = [];

    if (this.zone.hasTrafficLights) {
      let y = 135 + Math.random() * 60;
      let id = 1;
      while (y < totalMeters - 90) {
        if (Math.abs(y - this.phaseTargetMeters) > 55 && Math.abs(y - this.mainDropoffMeters) > 55) {
          this.intersections.push({
            id: id++,
            worldMeters: Math.round(y),
            state: 'green',
            countdown: 6,
            triggeredFine: false,
          });
        }
        y += 220 + Math.random() * 110;
      }
    }

    const camGap = Math.max(190, Math.round(340 / Math.max(0.4, this.zone.cameraDensity)));
    let cy = 180 + Math.random() * 90;
    let camId = 1;
    while (cy < totalMeters - 80) {
      this.cameras.push({
        id: camId++,
        worldMeters: Math.round(cy),
        side: camId % 2 === 0 ? 'left' : 'right',
        triggered: false,
        flashAlpha: 0,
      });
      cy += camGap + Math.random() * 120;
    }

    if (this.zone.quietZoneRate > 0) {
      let qy = 260 + Math.random() * 160;
      const labels = ['市第一人民医院', '实验小学门口', '图书馆静区'];
      let idx = 0;
      while (qy < totalMeters - 120) {
        if (Math.random() < this.zone.quietZoneRate + 0.25) {
          this.quietZones.push({
            startMeters: Math.round(qy),
            endMeters: Math.round(qy + 95),
            label: labels[idx++ % labels.length],
          });
        }
        qy += 380 + Math.random() * 180;
      }
    }
  }

  private seedInitialTraffic(): void {
    const profile = getTrafficProfile(this.zone.id, this.period.id);
    const count = Math.min(5, Math.max(2, Math.floor(profile.maxActiveCars * 0.45)));
    for (let i = 0; i < count; i++) {
      this.spawnOneTrafficCar(38 + i * 24);
    }
  }

  private spawnOneTrafficCar(fixedAhead?: number): void {
    const lane = Math.floor(Math.random() * this.zone.lanes);
    const worldMeters = this.playerWorldMeters + (fixedAhead ?? 105 + Math.random() * 45);
    const laneX = this.getLaneCenterX(lane);

    // 避开停靠区正旁边，方便玩家靠边停车开门
    if (Math.abs(worldMeters - this.phaseTargetMeters) < 22 && lane === this.zone.lanes - 1) return;

    const sameLaneConflict = this.traffic.some(
      (t) => Math.abs(t.xMeters - laneX) < 1.8 && Math.abs(t.worldMeters - worldMeters) < 20
    );
    if (sameLaneConflict) return;

    const occupied = new Set(
      this.traffic
        .filter((t) => Math.abs(t.worldMeters - worldMeters) < 16)
        .map((t) => this.getNearestLaneIndex(t.xMeters))
    );
    if (occupied.size >= this.zone.lanes - 1) return;

    const spec = rollTrafficCarSpec(this.zone.id, this.period.id);
    this.traffic.push({
      id: this.nextEntityId++,
      spec,
      xMeters: laneX,
      worldMeters,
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

  private isLaneClearForNpc(lane: number, worldMeters: number, ignoreId: number): boolean {
    const lx = this.getLaneCenterX(lane);
    if (Math.abs(lx - this.playerXMeters) < 2.2 && Math.abs(worldMeters - this.playerWorldMeters) < 14) return false;
    return !this.traffic.some(
      (t) => t.id !== ignoreId && Math.abs(t.xMeters - lx) < 2.0 && Math.abs(t.worldMeters - worldMeters) < 18
    );
  }

  private isInQuietZone(worldMeters: number): boolean {
    return this.quietZones.some((q) => worldMeters >= q.startMeters && worldMeters <= q.endMeters);
  }

  private getLaneCenterX(lane: number): number {
    return -this.roadWidthMeters / 2 + (lane + 0.5) * LANE_WIDTH_METERS;
  }

  private getNearestLaneIndex(xMeters: number): number {
    return Math.max(
      0,
      Math.min(this.zone.lanes - 1, Math.floor((xMeters + this.roadWidthMeters / 2) / LANE_WIDTH_METERS))
    );
  }

  private addTrauma(amount: number): void {
    const mult = this.saveState.reducedShake ? 0.25 : 1.0;
    this.trauma = Math.min(1, this.trauma + amount * mult);
  }

  private updateEffects(dt: number): void {
    if (this.trauma > 0) this.trauma = Math.max(0, this.trauma - dt * 1.5);
    this.shakeClock += dt * 34;
    if (this.cameraFlashAlpha > 0) this.cameraFlashAlpha = Math.max(0, this.cameraFlashAlpha - dt * 2.5);
    if (this.damageFlashAlpha > 0) this.damageFlashAlpha = Math.max(0, this.damageFlashAlpha - dt * 2.6);
    if (this.tireSoundCooldown > 0) this.tireSoundCooldown -= dt;
  }

  private getPassengerMoodText(): string {
    if (this.phase === 'to_pickup') return '空车前往接驾';
    if (!this.doorsLocked && Math.abs(this.signedSpeedKmh) > 25) return '快锁车门呀!';
    if (this.comfort >= 85) return '非常满意 😊';
    if (this.comfort >= 65) return '平稳乘车 🙂';
    if (this.comfort >= 40) return '有点颠簸 😰';
    return '抓紧扶手 😱';
  }

  private renderCurrent3DFrame(): void {
    const shake = this.trauma * this.trauma;
    const isPickup = this.phase === 'to_pickup' || this.phase === 'to_carpool_pickup';
    const stopMarker: RenderStop3D = {
      worldMeters: this.phaseTargetMeters,
      isPickup,
      label: isPickup ? this.order.pickupName : this.order.dropoffName,
      passengerWalkProgress: this.passengerWalkProgress,
      passengerVisible: isPickup || this.boardingStatus === 'boarding_anim',
    };

    const targetLabel =
      this.phase === 'to_pickup'
        ? this.order.pickupName
        : this.phase === 'to_carpool_pickup' && this.activeCarpool
        ? `接 ${this.activeCarpool.passenger.name}`
        : this.phase === 'carrying_carpool' && this.activeCarpool
        ? this.activeCarpool.dropoffName
        : this.order.dropoffName;

    this.renderer3d.render({
      timeSec: this.timeSec,
      cameraMode: this.cameraMode,
      playerXMeters: this.playerXMeters,
      playerWorldMeters: this.playerWorldMeters,
      playerSpeedKmh: Math.abs(this.signedSpeedKmh),
      signedSpeedKmh: this.signedSpeedKmh,
      playerYaw: this.playerYaw,
      playerPitch: this.playerPitch,
      playerRoll: this.playerRoll,
      steerAngleRad: this.steerAngleRad,
      gear: this.gear,
      braking: this.brakingVisual,
      nitroActive: this.nitroActive,
      doorsLocked: this.doorsLocked,
      doorOpenAmount: this.doorOpenAmount,
      wipersOn: this.wipersOn,
      boardingStatus: this.boardingStatus,
      targetLabel,
      distanceRemaining: Math.max(0, Math.round(this.phaseTargetMeters - this.playerWorldMeters)),
      passengerAvatar: this.order.passenger.avatar,
      passengerMood: this.getPassengerMoodText(),
      traffic: this.traffic,
      intersections: this.intersections,
      cameras: this.cameras,
      stopMarker,
      shakeOffsetX: shake * 12 * Math.sin(this.shakeClock * 1.7),
      shakeOffsetY: shake * 8 * Math.sin(this.shakeClock * 2.3),
      shakeRoll: shake * 0.045 * Math.sin(this.shakeClock * 1.1),
      cameraFlashAlpha: this.cameraFlashAlpha,
      damageFlashAlpha: this.damageFlashAlpha,
    });
  }

  private emitHud(): void {
    const distRem = Math.round(this.phaseTargetMeters - this.playerWorldMeters);
    const totalPhaseDist = Math.max(1, Math.round(this.phaseTargetMeters - this.phaseStartMeters));

    let lightWarn: DrivingHudState['trafficLightWarning'];
    for (const inter of this.intersections) {
      const d = inter.worldMeters - this.playerWorldMeters;
      if (d > -2 && d < 120) {
        lightWarn = { state: inter.state, distance: Math.max(0, Math.round(d)), countdown: inter.countdown };
        break;
      }
    }

    let radarWarn: string | undefined;
    if (this.saveState.ownedGears.includes('radar_detector')) {
      for (const cam of this.cameras) {
        const d = cam.worldMeters - this.playerWorldMeters;
        if (d > 0 && d < 260) {
          radarWarn = `前方 ${Math.round(d)}m 电子眼 · 限速 ${this.zone.speedLimit}`;
          break;
        }
      }
    }

    const isPickup = this.phase === 'to_pickup' || this.phase === 'to_carpool_pickup';
    let boardingPrompt: string | undefined;
    if (this.boardingStatus === 'need_stop') {
      boardingPrompt =
        distRem < -15
          ? '🔄 冲过站啦！挂 R 档倒回光柱停车'
          : isPickup
          ? '🛑 已到上车点！踩刹车停稳接乘客'
          : '🛑 已到终点光柱！踩刹车停稳';
    } else if (this.boardingStatus === 'need_unlock') {
      boardingPrompt = isPickup
        ? '🔓 已停稳！点击下方「解锁车门」让乘客上车！'
        : '🔓 已停稳！点击下方「解锁车门」放乘客下车结算！';
    } else if (this.boardingStatus === 'boarding_anim') {
      boardingPrompt = isPickup ? '🚪 3D 车门开启，乘客正在上车…' : '🚪 3D 车门开启，乘客正在下车…';
    } else if (this.boardingStatus === 'need_lock_hint') {
      boardingPrompt = '🔒 乘客已上车！建议点击「锁门」并挂 D 档出发';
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
      cameraMode: this.cameraMode,
      gear: this.gear,
      doorsLocked: this.doorsLocked,
      doorOpen: this.doorOpenAmount > 0.15,
      wipersOn: this.wipersOn,
      boardingStatus: this.boardingStatus,
      boardingPrompt,
      steerAngleRad: this.steerAngleRad,
      speedKmh: Math.round(Math.abs(this.signedSpeedKmh)),
      signedSpeedKmh: Math.round(this.signedSpeedKmh),
      maxSpeedKmh: this.stats.maxSpeed,
      speedLimitKmh: this.zone.speedLimit,
      isSpeeding: Math.abs(this.signedSpeedKmh) > this.zone.speedLimit + 5,
      distanceRemaining: Math.max(0, distRem),
      totalPhaseDistance: totalPhaseDist,
      timeRemaining: Math.round(this.timeRemaining),
      comfort: Math.round(this.comfort),
      durability: Math.round(this.durability),
      maxDurability: this.stats.maxDurability,
      nitroCharge: Math.round(this.nitroCharge),
      nitroActive: this.nitroActive,
      radarWarning: radarWarn,
      quietZoneActive: this.isInQuietZone(this.playerWorldMeters),
      trafficLightWarning: lightWarn,
      inStopZone: Math.abs(distRem) <= 15,
      zoneName: this.zone.name,
      weather: this.weather,
      targetLabel,
      passengerName: this.order.passenger.name,
      passengerAvatar: this.order.passenger.avatar,
      passengerMood: this.getPassengerMoodText(),
      hasCarpool: this.carpoolPickedUp && !this.carpoolCompleted,
      totalFinesThisTrip: this.penalties.reduce((s, p) => s + p.fine, 0),
      totalEventDelta: this.eventMoneyDelta + this.eventTipBonus,
    });
  }
}
