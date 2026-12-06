import { audioEngine } from '../core/audio';
import { createPenaltyRecord, generateCarpoolOffer, settleTrip } from '../core/economy';
import { evaluateTrafficLightPhase, getTrafficProfile, rollTrafficCarSpec } from '../core/trafficModel';
import { getEffectiveCarStats } from '../data/cars';
import { pickRoadEvent } from '../data/events';
import { MAP_ZONE_MAP, rollWeatherForZone, TIME_PERIODS } from '../data/maps';
import type {
  BoardingStatus,
  CameraViewMode,
  CarDefinition,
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
import { cityRoadNetwork, type RoadSegment } from './CityRoadNetwork';
import { fitsRoad, overlaps, playerSize, trafficSize } from './DrivingGeometry';
import { InputController } from './InputController';
import {
  DrivingRenderer3D,
  type RenderIntersectionLight,
  type RenderNpcCar,
  type RenderPedestrian,
  type RenderStopBeacon,
} from './Renderer3D';

export interface DrivingCallbacks {
  onHudUpdate: (hud: DrivingHudState) => void;
  onToast: (text: string, tone?: 'info' | 'good' | 'warn' | 'danger') => void;
  onCameraModeChange: (mode: CameraViewMode) => void;
  onRoadEvent: (event: RoadEvent) => void;
  onCarpoolOffer: (offer: CarpoolOffer) => void;
  onTripComplete: (summary: TripSummary, remainingDurability: number, bonusLicense: number, viralBoost: number) => void;
}

interface ActiveNpc extends RenderNpcCar {
  segment: RoadSegment;
  forward: boolean;
  segProgress: number; // 0..1
  laneOffset: number; // 右侧车道偏移 (+2.0 或 +4.8)
  baseSpeedMs: number;
  currentSpeedMs: number;
  hitCooldown: number;
  nearMissed: boolean;
  turn?: { edge:RoadSegment; forward:boolean; start:{x:number;y:number;z:number}; control:{x:number;y:number;z:number};
    end:{x:number;y:number;z:number}; t:number; length:number };
}

function lanePose(seg:RoadSegment,forward:boolean,progress:number,lane:number) {
  const samples=seg.points.length-1;
  const u=Math.min(samples-0.000001,Math.max(0,(forward?progress:1-progress)*samples));
  const i=Math.floor(u),t=u-i,a=seg.points[i],b=seg.points[i+1];
  const dx=b.x-a.x,dz=b.z-a.z,len=Math.hypot(dx,dz),sign=forward?1:-1;
  const tx=sign*dx/len,tz=sign*dz/len;
  return {x:a.x+dx*t-tz*lane,y:a.y+(b.y-a.y)*t,z:a.z+dz*t+tx*lane,
    heading:Math.atan2(-tx,-tz),pitch:Math.atan2(sign*(b.y-a.y),len),tx,tz};
}


interface ActivePedestrian extends RenderPedestrian {
  nodeId: string;
  axis: 'x' | 'z';
  sideOffset: number;
  crossPos: number; // -8..+8
  dir: 1 | -1;
  speed: number;
  hitCooldown: number;
}

const PED_SHIRT_COLORS = [0x38bdf8, 0xf43f5e, 0xfacc15, 0xa78bfa, 0x34d399, 0xfb923c, 0xe2e8f0];

/**
 * 《顺风老司机 3D》开放立体都市驾驶引擎
 * - 同时驱动 3D 展厅实景运镜（大厅/车库态）与开放世界自由驾驶（驾驶态）
 * - 阿克曼自行车模型自由拐弯、过 16 个红绿灯十字路口、走大曲率弯道、上高架坡道、避让斑马线行人
 * - 实时 A* 路径自动重算 + 3D 路面发光导航箭头 + GPS 旋转小地图雷达
 * - 长按持续喇叭、P/R/D 挂档倒车、解锁开门放 3D 乘客上/下车完整仪式感
 */
export class DrivingEngine {
  private renderer3d: DrivingRenderer3D;
  private input: InputController;
  private callbacks: DrivingCallbacks;
  private minimapCanvas: HTMLCanvasElement | null;
  private minimapCtx: CanvasRenderingContext2D | null;

  private rafId: number | null = null;
  private lastTimestamp = 0;
  private mode: 'showroom' | 'driving' = 'showroom';
  private paused = false;
  private finished = false;

  // 展厅态上下文
  private showroomCarDef!: CarDefinition;
  private showroomPeriod!: TimePeriodConfig;

  // 驾驶单局上下文
  private saveState!: SaveState;
  private order!: RideOrder;
  private zone!: MapZoneConfig;
  private period!: TimePeriodConfig;
  private weather: WeatherType = 'clear';
  private stats!: ReturnType<typeof getEffectiveCarStats>;

  // 自由 3D 平面物理状态
  private cameraMode: CameraViewMode = 'chase';
  private simulationDebt = 0;
  private lookYaw = 0;
  private touchingEdge = false;
  private gear: GearShift = 'D';
  private doorsLocked = true;
  private doorOpenAmount = 0;
  private doorTargetOpen = 0;
  private wipersOn = false;
  private hornActive = false;
  private hornPulseTimer = 0;
  private unlockedDriveWarned = false;

  private playerX = 0;
  private playerY = 0;
  private playerZ = 0;
  /** 车头朝向弧度（0 = 朝 -Z，正值逆时针左转，负值顺时针右转） */
  private playerHeading = 0;
  private signedSpeedKmh = 0;
  private steerAngleRad = 0;
  private playerPitch = 0;
  private playerRoll = 0;
  private currentSpeedLimit = 65;

  private durability = 100;
  private comfort = 90;
  private nitroCharge = 65;
  private nitroActive = false;
  private brakingVisual = false;
  private hitStopTimer = 0;

  // 导航路径 & 站点
  private phase: DrivingHudState['phase'] = 'to_pickup';
  private pickupNodeId = '2_1';
  private dropoffNodeId = '1_1';
  private carpoolPickupNodeId = '';
  private carpoolDropoffNodeId = '';
  private targetPos = { x: 0, y: 0, z: 0 };
  private navPathPoints: Array<{ x: number; y: number; z: number; nodeId?: string }> = [];
  private initialPhaseDist = 200;
  private rerouteTimer = 0;

  private timeRemaining = 45;
  private latePickupApplied = false;
  private lateDropoffApplied = false;
  private pickupLateFailTimer = 0;

  // 上下车仪式感
  private boardingStatus: BoardingStatus = 'driving';
  private boardingAnimTimer = 0;
  private passengerPos = { x: 0, z: 0 };
  private passengerWalkPhase = 0;
  private knockCooldown = 0;
  private reminderCooldown = 0;

  // 顺路拼单 & 趣事事件
  private carpoolOfferTriggered = false;
  private activeCarpool: CarpoolOffer | null = null;
  private carpoolPickedUp = false;
  private carpoolCompleted = false;
  private penalties: PenaltyRecord[] = [];
  private eventMoneyDelta = 0;
  private eventTipBonus = 0;
  private bonusLicenseDelta = 0;
  private viralBoostGained = 0;
  private nearMissCount = 0;
  private eventsTriggered = 0;
  private usedEventIds = new Set<string>();
  private eventTriggerCountdown = 15;

  // 路口红绿灯、电子眼防重复触发
  private timeSec = 0;
  private nextId = 1;
  private traffic: ActiveNpc[] = [];
  private pedestrians: ActivePedestrian[] = [];
  private lightStates = new Map<string, RenderIntersectionLight>();
  private redLightCooldown = new Map<string, number>();
  private cameraCooldown = new Map<string, number>();
  private radarWarnedSegs = new Set<string>();

  // 震动与反馈
  private trauma = 0;
  private shakeClock = 0;
  private cameraFlashAlpha = 0;
  private damageFlashAlpha = 0;
  private hudAccum = 0;
  private tireSoundCooldown = 0;

  constructor(canvas: HTMLCanvasElement, input: InputController, callbacks: DrivingCallbacks) {
    this.renderer3d = new DrivingRenderer3D(canvas);
    this.input = input;
    this.callbacks = callbacks;
    this.minimapCanvas = document.getElementById('hud-minimap') as HTMLCanvasElement | null;
    this.minimapCtx = this.minimapCanvas ? this.minimapCanvas.getContext('2d') : null;
    window.addEventListener('resize', () => this.renderer3d.resize());
  }

  /** 启动全屏 3D 实景车展背景（大厅/车库态一直呈现爱车 360° 运镜！） */
  public startShowroom(carDef: CarDefinition, period: TimePeriodConfig): void {
    this.mode = 'showroom';
    this.paused = false;
    this.finished = false;
    this.showroomCarDef = carDef;
    this.showroomPeriod = period;
    audioEngine.stopEngine();
    this.renderer3d.applyEnvironment(period, 'clear');
    this.renderer3d.ensureCarModel(carDef);
    this.ensureLoopRunning();
  }

  /** 在展厅中实时切换展示车型或时段 */
  public updateShowroomPreview(carDef: CarDefinition, period: TimePeriodConfig): void {
    this.showroomCarDef = carDef;
    this.showroomPeriod = period;
    if (this.mode === 'showroom') {
      this.renderer3d.applyEnvironment(period, 'clear');
      this.renderer3d.ensureCarModel(carDef);
    }
  }

  /** 开始一局开放立体都市 3D 顺风车行程 */
  public startTrip(state: SaveState, order: RideOrder): void {
    this.mode = 'driving';
    this.saveState = state;
    this.order = order;
    this.zone = MAP_ZONE_MAP[order.zoneId];
    this.period = TIME_PERIODS[state.periodIndex % TIME_PERIODS.length];
    this.weather = rollWeatherForZone(order.zoneId, this.period.id);
    this.stats = getEffectiveCarStats(state.currentCarId, state.carUpgrades[state.currentCarId]);

    this.cameraMode = state.cameraMode ?? 'chase';
    this.simulationDebt = 0;
    this.touchingEdge = false;
    this.gear = 'D';
    this.doorsLocked = true;
    this.doorOpenAmount = 0;
    this.doorTargetOpen = 0;
    this.wipersOn = this.weather === 'rain';
    this.hornActive = false;
    this.unlockedDriveWarned = false;

    // 选择真实路网中的出生点、接驾点（1-2街区）和终点（2-4街区，必然包含弯道/十字路口/高架！）
    const zoneNodes = cityRoadNetwork.getNodesByZone(order.zoneId);
    const pickupNode = zoneNodes[Math.floor(Math.random() * zoneNodes.length)];
    this.pickupNodeId = pickupNode.id;

    // 挑选相邻一个路口作为司机出发点，并让车头准确朝向接驾方向！
    const neighbors = cityRoadNetwork.adjacency.get(pickupNode.id) ?? [];
    const spawnEdge = neighbors[Math.floor(Math.random() * neighbors.length)];
    const spawnNode = cityRoadNetwork.nodes.get(spawnEdge.to)!;

    // 挑选距离接驾点 2~3 个街区的终点节点（鼓励跨过中心高架或弯道！）
    const allNodes = Array.from(cityRoadNetwork.nodes.values()).filter(
      (n) => n.id !== pickupNode.id && n.id !== spawnNode.id
    );
    allNodes.sort(
      (a, b) =>
        Math.abs(Math.hypot(a.x - pickupNode.x, a.z - pickupNode.z) - 290) -
        Math.abs(Math.hypot(b.x - pickupNode.x, b.z - pickupNode.z) - 290)
    );
    const dropoffNode = allNodes[Math.floor(Math.random() * Math.min(4, allNodes.length))];
    this.dropoffNodeId = dropoffNode.id;

    // 算出从出发点到接驾点的 A* 路径，并把车摆在起点右侧正常车道上、车头对准前方！
    const initPath = cityRoadNetwork.findPath(spawnNode.id, pickupNode.id);
    this.navPathPoints = initPath.waypoints;
    const p0 = this.navPathPoints[0] ?? spawnNode;
    const p1 = this.navPathPoints[1] ?? pickupNode;
    const fwdX = p1.x - p0.x;
    const fwdZ = p1.z - p0.z;
    const fl = Math.hypot(fwdX, fwdZ) || 1;
    this.playerHeading = Math.atan2(-fwdX, -fwdZ);
    // 偏移到右侧车道 （内侧车道中央）
    const rightX = Math.cos(this.playerHeading);
    const rightZ = -Math.sin(this.playerHeading);
    this.playerX = p0.x + (fwdX / fl) * 14 + rightX * 1.75;
    this.playerY = p0.y;
    this.playerZ = p0.z + (fwdZ / fl) * 14 + rightZ * 1.75;
    this.playerY = cityRoadNetwork.projectToNearestRoad(this.playerX,this.playerZ).closestY + 0.02;
    this.signedSpeedKmh = 0;
    this.steerAngleRad = 0;
    this.playerPitch = 0;
    this.playerRoll = 0;

    this.setStopTargetAtNode(pickupNode.id, true);
    this.initialPhaseDist = Math.max(80, initPath.totalMeters);

    this.durability = state.carDurability[state.currentCarId] ?? this.stats.maxDurability;
    this.comfort = Math.min(100, this.stats.comfort + (state.ownedGears.includes('mint_water_kit') ? 10 : 0));
    this.nitroCharge = state.ownedGears.includes('turbo_nitro') ? 100 : 55;
    this.nitroActive = false;

    this.phase = 'to_pickup';
    this.timeRemaining = Math.max(38, Math.round(initPath.totalMeters / 6.5) + 18);
    this.latePickupApplied = false;
    this.lateDropoffApplied = false;
    this.pickupLateFailTimer = 0;
    this.boardingStatus = 'driving';
    this.boardingAnimTimer = 0;
    this.knockCooldown = 0;
    this.reminderCooldown = 0;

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
    this.eventTriggerCountdown = 14 + Math.random() * 10;

    this.timeSec = 0;
    this.redLightCooldown.clear();
    this.cameraCooldown.clear();
    this.radarWarnedSegs.clear();
    this.trauma = 0;
    this.cameraFlashAlpha = 0;
    this.damageFlashAlpha = 0;
    this.paused = false;
    this.finished = false;

    this.renderer3d.applyEnvironment(this.period, this.weather);
    this.renderer3d.ensureCarModel(this.stats.car);
    this.seedOpenWorldTrafficAndPedestrians();
    this.input.resetAll();

    audioEngine.startEngine(this.stats.car.tier === 'electric');
    this.callbacks.onToast(`沿蓝线前往【${pickupNode.name}】停稳解锁接人`, 'good');

    this.emitHud();
    this.ensureLoopRunning();
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    if (paused) {
      audioEngine.stopHorn();
      this.hornActive = false;
    } else {
      this.lastTimestamp = performance.now();
      this.input.resetAll();
    }
  }

  public stopDrivingToShowroom(carDef: CarDefinition, period: TimePeriodConfig): void {
    audioEngine.stopHorn();
    audioEngine.stopEngine();
    this.hornActive = false;
    this.finished = true;
    this.startShowroom(carDef, period);
  }

  public resolveRoadEventOption(option: RoadEventOption): void {
    const out = option.outcome;
    this.eventMoneyDelta += out.moneyDelta;
    this.eventTipBonus += out.tipDelta ?? 0;
    this.comfort = Math.max(0, Math.min(100, this.comfort + out.comfortDelta));
    if (out.timeDelta) this.timeRemaining = Math.max(6, this.timeRemaining + out.timeDelta);
    if (out.durabilityDelta) {
      this.durability = Math.max(5, Math.min(this.stats.maxDurability, this.durability + out.durabilityDelta));
    }
    if (out.licenseDelta) this.bonusLicenseDelta += out.licenseDelta;
    if (out.viralBoostTrips) this.viralBoostGained += out.viralBoostTrips;
    if (out.moneyDelta + (out.tipDelta ?? 0) > 0) audioEngine.playCashRegister();
    else if (out.moneyDelta < 0) audioEngine.playFineAlert();
    this.setPaused(false);
  }

  public resolveCarpoolDecision(accept: boolean, offer: CarpoolOffer): void {
    if (accept) {
      this.activeCarpool = offer;
      this.carpoolPickedUp = false;
      const curNodeId = cityRoadNetwork.findClosestNodeId(this.playerX, this.playerZ);
      const candidates = Array.from(cityRoadNetwork.nodes.values()).filter(
        (n) => n.id !== curNodeId && n.id !== this.dropoffNodeId
      );
      const cpPick = candidates[Math.floor(Math.random() * candidates.length)];
      const cpDrop = candidates.find((n) => n.id !== cpPick.id) ?? cpPick;
      this.carpoolPickupNodeId = cpPick.id;
      this.carpoolDropoffNodeId = cpDrop.id;

      this.phase = 'to_carpool_pickup';
      this.recomputeNavigationTo(this.carpoolPickupNodeId, true);
      this.timeRemaining += offer.extraTimeLimit + 18;
      audioEngine.playGrabSuccess();
      this.callbacks.onToast(`顺路拼单 +¥${offer.bonusFare}，沿导航接拼友`, 'good');
    }
    this.setPaused(false);
  }

  public abortTrip(): void {
    if (this.finished) return;
    this.finishTrip(false, '中途取消订单');
  }

  private ensureLoopRunning(): void {
    if (this.rafId !== null) return;
    this.lastTimestamp = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  private loop = (now: number): void => {
    this.rafId = requestAnimationFrame(this.loop);
    const dt = Math.min(0.20, Math.max(0, (now - this.lastTimestamp) / 1000));
    this.lastTimestamp = now;

    if (this.mode === 'showroom') {
      this.renderer3d.renderShowroom(dt, this.showroomCarDef, this.showroomPeriod);
      return;
    }

    if (this.finished) return;

    if (!this.paused) {
      this.simulationDebt += dt;
      const step = 1/60;
      while (this.simulationDebt + 1e-9 >= step && !this.finished && !this.paused) {
        this.simulationDebt -= step;
        if (this.hitStopTimer > 0) {
          this.hitStopTimer -= step;
          this.updateEffects(step * 0.25);
        } else this.stepSimulation(step);
      }
    }

    this.renderCurrentFrame();
  };

  private stepSimulation(dt: number): void {
    this.timeSec += dt;
    const inp = this.input.sample(dt);
    this.lookYaw = inp.lookYawOffset;
    const isRain = this.weather === 'rain';
    const hasNitroGear = this.saveState.ownedGears.includes('turbo_nitro');

    // 1. 视角 / 雨刮 / 换挡 / 车门锁
    if (inp.toggleCameraPressed) {
      this.cameraMode = this.cameraMode === 'cockpit' ? 'chase' : 'cockpit';
      this.callbacks.onCameraModeChange(this.cameraMode);
      audioEngine.playGearShift();
    }
    if (inp.toggleWipersPressed) {
      this.wipersOn = !this.wipersOn;
      audioEngine.playGearShift();
    }
    if (inp.requestedGear && inp.requestedGear !== this.gear) {
      if (Math.abs(this.signedSpeedKmh) > 16 && (inp.requestedGear === 'P' || inp.requestedGear === 'R')) {
        this.callbacks.onToast('请先踩刹车减速再换挡', 'warn');
      } else {
        this.gear = inp.requestedGear;
        audioEngine.playGearShift();
        if (this.gear === 'P') this.signedSpeedKmh = 0;
      }
    }
    if (inp.toggleLockPressed) {
      this.handleToggleDoorLock();
    }

    // 2. ★ 长按一直响的双音喇叭！
    if (inp.hornHeld && !this.hornActive) {
      this.hornActive = true;
      audioEngine.startHorn();
      this.applyHornReaction();
      this.hornPulseTimer = 0.45;
    } else if (!inp.hornHeld && this.hornActive) {
      this.hornActive = false;
      audioEngine.stopHorn();
    } else if (this.hornActive) {
      this.hornPulseTimer -= dt;
      if (this.hornPulseTimer <= 0) {
        this.hornPulseTimer = 0.45;
        this.applyHornReaction();
      }
    }

    // 3. 3D 乘客跑上下车动画锁车阶段
    if (this.boardingStatus === 'boarding_anim') {
      this.signedSpeedKmh = 0;
      this.brakingVisual = true;
      this.boardingAnimTimer += dt;
      this.passengerWalkPhase += dt * 13;
      const isPickup = this.phase === 'to_pickup' || this.phase === 'to_carpool_pickup';
      const rightX = Math.cos(this.playerHeading);
      const rightZ = -Math.sin(this.playerHeading);
      const doorX = this.playerX + rightX * 1.4;
      const doorZ = this.playerZ + rightZ * 1.4;
      const curbX = this.targetPos.x + 3.2;
      const curbZ = this.targetPos.z + 1.5;

      const t = Math.min(1, this.boardingAnimTimer / 1.0);
      if (isPickup) {
        this.passengerPos.x = curbX + (doorX - curbX) * t;
        this.passengerPos.z = curbZ + (doorZ - curbZ) * t;
      } else {
        this.passengerPos.x = doorX + (curbX - doorX) * t;
        this.passengerPos.z = doorZ + (curbZ - doorZ) * t;
      }
      this.doorTargetOpen = this.boardingAnimTimer < 1.15 ? 1 : 0;

      if (this.boardingAnimTimer >= 1.4) {
        audioEngine.playDoorOpenClose(false);
        this.doorTargetOpen = 0;
        this.boardingStatus = 'driving';
        this.completeCurrentPhase();
      }

      this.doorOpenAmount += (this.doorTargetOpen - this.doorOpenAmount) * Math.min(1, dt * 8);
      this.updateLightsTrafficAndPeds(dt);
      this.updateEffects(dt);
      this.emitHud();
      return;
    }

    // 4. 氮气超车
    const wantsNitro =
      inp.nitro && this.gear === 'D' && this.nitroCharge > 8 && (hasNitroGear || this.stats.car.tier === 'supercar');
    if (wantsNitro) {
      this.nitroActive = true;
      this.nitroCharge = Math.max(0, this.nitroCharge - dt * 36);
    } else {
      this.nitroActive = false;
      this.nitroCharge = Math.min(100, this.nitroCharge + dt * (hasNitroGear ? 16 : 8));
    }

    // 5. 丝滑渐进加减速物理（P/R/D 完整手感）
    const prevSpeed = this.signedSpeedKmh;
    const maxSpeed = this.stats.maxSpeed * (this.nitroActive ? 1.24 : 1.0);
    this.brakingVisual = inp.brake || this.gear === 'P';

    if (this.gear === 'P') {
      this.signedSpeedKmh *= Math.exp(-15 * dt);
      if (Math.abs(this.signedSpeedKmh) < 0.4) this.signedSpeedKmh = 0;
      if (inp.gas && this.reminderCooldown <= 0) {
        this.reminderCooldown = 2.0;
        this.callbacks.onToast('当前在 P 档，请切换 D 档发车', 'warn');
      }
    } else if (inp.brake) {
      const rainMult = isRain ? 0.8 + this.saveState.carUpgrades[this.saveState.currentCarId].tires * 0.03 : 1.0;
      const decel = 96 * this.stats.braking * rainMult;
      if (this.signedSpeedKmh > 0) this.signedSpeedKmh = Math.max(0, this.signedSpeedKmh - decel * dt);
      else if (this.signedSpeedKmh < 0) this.signedSpeedKmh = Math.min(0, this.signedSpeedKmh + decel * dt);

      if (Math.abs(prevSpeed) > 64 && this.tireSoundCooldown <= 0) {
        audioEngine.playTireScreech();
        this.tireSoundCooldown = 0.6;
        this.comfort = Math.max(0, this.comfort - 4);
      }
    } else if (this.gear === 'D') {
      if (inp.gas || this.nitroActive) {
        const accel = 46 * this.stats.acceleration * (this.nitroActive ? 1.7 : 1.0);
        this.signedSpeedKmh = Math.min(maxSpeed, this.signedSpeedKmh + accel * dt);
      } else {
        // 顺滑自然滑行减速
        const drag = this.signedSpeedKmh > 25 ? 10.5 : 5.5;
        this.signedSpeedKmh = Math.max(0, this.signedSpeedKmh - drag * dt);
      }
    } else if (this.gear === 'R') {
      if (inp.gas) this.signedSpeedKmh = Math.max(-28, this.signedSpeedKmh - 28 * dt);
      else this.signedSpeedKmh = Math.min(0, this.signedSpeedKmh + 14 * dt);
    }

    if (!this.doorsLocked && Math.abs(this.signedSpeedKmh) > 42 && !this.unlockedDriveWarned && this.phase !== 'to_pickup') {
      this.unlockedDriveWarned = true;
      this.comfort = Math.max(0, this.comfort - 7);
      this.callbacks.onToast('车门未锁！点击 🔒 锁门保障安全', 'warn');
    }

    // 6. ★ 真实阿克曼自行车模型自由转向（真正过弯道、拐十字路口、上高架坡道！）
    const speedMs = this.signedSpeedKmh / 3.6;
    const absKmh = Math.abs(this.signedSpeedKmh);
    this.steerAngleRad += (inp.steerValue * 2.8 - this.steerAngleRad) * Math.min(1, dt * 13);

    // 速度自适应最大前轮转角：低速拐路口超敏捷，高速稳如高铁！
    const maxWheelRad = (0.62 - Math.min(0.36, absKmh * 0.0038)) * Math.min(1.25, 0.85 + this.stats.handling * 0.2);
    const frontWheelAngle = -inp.steerValue * maxWheelRad;
    const wheelbase = 2.85;
    const previousHeading = this.playerHeading;
    if (Math.abs(speedMs) > 0.15) {
      const angularVel = (speedMs / wheelbase) * Math.tan(frontWheelAngle);
      this.playerHeading += angularVel * dt;
    }

    const fwdX = -Math.sin(this.playerHeading);
    const fwdZ = -Math.cos(this.playerHeading);
    const nextX = this.playerX + fwdX * speedMs * dt;
    const nextZ = this.playerZ + fwdZ * speedMs * dt;

    // 7. 投影到开放复杂路网：平滑更新高架桥坡度海拔 Y，并柔性限位在道路护栏内不穿进大楼！
    const prevProj = cityRoadNetwork.projectToNearestRoad(this.playerX, this.playerZ);
    const pose = {x:nextX,z:nextZ,heading:this.playerHeading,...playerSize(this.stats.car.styleTag)};
    let clipped = false;
    if (Math.abs(speedMs)>0.001 && !fitsRoad(pose)) {
      this.playerHeading = previousHeading;
      pose.heading = previousHeading;
      // Retain only travel parallel to the curb when the body can fit.
      const along = ((nextX-this.playerX)*prevProj.tangentX+(nextZ-this.playerZ)*prevProj.tangentZ);
      pose.x=this.playerX+along*prevProj.tangentX;
      pose.z=this.playerZ+along*prevProj.tangentZ;
      if (!fitsRoad(pose)) { pose.x=this.playerX; pose.z=this.playerZ; }
      if (!this.touchingEdge && absKmh>28) this.handleBarrierScrape();
      const parallel=Math.abs(fwdX*prevProj.tangentX+fwdZ*prevProj.tangentZ);
      this.signedSpeedKmh *= parallel < 0.12 ? 0 : Math.exp(-dt*7);
      clipped=true;
    }
    this.touchingEdge=clipped;
    const struck=this.traffic.find(n=>Math.abs(n.y-this.playerY)<2.2 && overlaps(pose,{...n,...trafficSize(n.spec.kind)}));
    if (struck) {
      this.playerHeading=previousHeading;
      if (struck.hitCooldown<=0 && absKmh>5) this.handleVehicleCollision(struck);
      struck.hitCooldown=1;
      this.signedSpeedKmh=0;
    } else {
      this.playerX=pose.x; this.playerZ=pose.z;
    }
    const proj=cityRoadNetwork.projectToNearestRoad(this.playerX,this.playerZ);
    const ahead=cityRoadNetwork.projectToNearestRoad(this.playerX+fwdX*1.38,this.playerZ+fwdZ*1.38);
    const rear=cityRoadNetwork.projectToNearestRoad(this.playerX-fwdX*1.38,this.playerZ-fwdZ*1.38);
    this.playerY=(ahead.closestY+rear.closestY)*0.5+0.021;
    const slopePitch=Math.atan2(ahead.closestY-rear.closestY,2.76);
    this.currentSpeedLimit = proj.segment.speedLimit;

    const accelRate = (this.signedSpeedKmh - prevSpeed) / Math.max(0.01, dt);
    const desiredPitch = Math.max(-0.08, Math.min(0.08, accelRate * 0.00014 + slopePitch));
    this.playerPitch += (desiredPitch - this.playerPitch) * Math.min(1, dt * 8);
    const desiredRoll = Math.max(-0.055, Math.min(0.055, inp.steerValue * Math.min(1, absKmh / 45) * 0.045));
    this.playerRoll += (desiredRoll - this.playerRoll) * Math.min(1, dt * 9);

    // 8. 自动重算 A* 路径（走错路口时秒级重算，永远不会迷路！）
    this.rerouteTimer -= dt;
    if (this.rerouteTimer <= 0) {
      this.rerouteTimer = 1.2;
      this.refreshNavPathFromCurrentPos();
    }

    // 9. 更新引擎声浪、车门动画、红绿灯/电子眼/NPC 车流/行人/站台解锁
    audioEngine.updateEngine(absKmh, this.stats.maxSpeed, this.nitroActive, this.stats.car.tier === 'electric');
    this.doorOpenAmount += (this.doorTargetOpen - this.doorOpenAmount) * Math.min(1, dt * 8);

    this.updateTimersAndEvents(dt);
    this.updateLightsTrafficAndPeds(dt);
    this.checkViolations(dt, prevProj.nearNode?.id ?? null, proj);
    this.checkBoardingAndStops(dt);
    this.updateEffects(dt);

    // 10. 节流更新极简 HUD 与实时旋转 GPS 小地图
    this.hudAccum += dt;
    if (this.hudAccum >= 0.065) {
      this.hudAccum = 0;
      this.emitHud();
      this.renderMinimap();
    }
  }

  private applyHornReaction(): void {
    const fwdX = -Math.sin(this.playerHeading);
    const fwdZ = -Math.cos(this.playerHeading);

    // 催促前方 38m 内的斑马线行人加速快跑避让！
    for (const ped of this.pedestrians) {
      const dx = ped.x - this.playerX;
      const dz = ped.z - this.playerZ;
      const dist = Math.hypot(dx, dz);
      if (dist < 35 && (dx * fwdX + dz * fwdZ) / (dist || 1) > 0.45) {
        ped.speed = 4.2; // 行人听到喇叭立刻小跑通过！
      }
    }

    // 催促前方慢车提速避让
    for (const npc of this.traffic) {
      const dx = npc.x - this.playerX;
      const dz = npc.z - this.playerZ;
      const dist = Math.hypot(dx, dz);
      if (dist < 42 && (dx * fwdX + dz * fwdZ) / (dist || 1) > 0.72) {
        npc.currentSpeedMs = Math.min(npc.baseSpeedMs * 1.4, npc.currentSpeedMs + 3.5);
      }
    }
  }

  private handleToggleDoorLock(): void {
    const absSpd = Math.abs(this.signedSpeedKmh);
    const dist = Math.hypot(this.targetPos.x - this.playerX, this.targetPos.z - this.playerZ);

    if (this.doorsLocked) {
      if (absSpd > 10) {
        this.callbacks.onToast('请先踩刹车停稳再解锁车门', 'warn');
        return;
      }
      this.doorsLocked = false;
      this.unlockedDriveWarned = false;
      audioEngine.playDoorLock(false);
      if (dist <= 16) {
        this.beginBoardingSequence();
      }
    } else {
      this.doorsLocked = true;
      this.doorTargetOpen = 0;
      audioEngine.playDoorLock(true);
      if (this.boardingStatus === 'need_lock_hint') {
        this.boardingStatus = 'driving';
        this.comfort = Math.min(100, this.comfort + 4);
      }
    }
    this.emitHud();
  }

  private beginBoardingSequence(): void {
    this.boardingStatus = 'boarding_anim';
    this.boardingAnimTimer = 0;
    this.doorTargetOpen = 1;
    audioEngine.playDoorOpenClose(true);
    if (this.gear === 'P') {
      this.comfort = Math.min(100, this.comfort + 6);
      this.callbacks.onToast('P 档规范停车开门 +6 满意', 'good');
    }
  }

  private checkBoardingAndStops(dt: number): void {
    if (this.knockCooldown > 0) this.knockCooldown -= dt;
    if (this.reminderCooldown > 0) this.reminderCooldown -= dt;

    const dist = Math.hypot(this.targetPos.x - this.playerX, this.targetPos.z - this.playerZ);
    const absSpd = Math.abs(this.signedSpeedKmh);

    if (dist <= 16) {
      if (absSpd > 8) {
        this.boardingStatus = 'need_stop';
      } else if (this.doorsLocked) {
        this.boardingStatus = 'need_unlock';
        if (this.knockCooldown <= 0) {
          this.knockCooldown = 3.2;
          audioEngine.playPassengerKnock();
        }
      } else {
        this.beginBoardingSequence();
      }
    } else if (this.boardingStatus !== 'need_lock_hint') {
      this.boardingStatus = 'driving';
    }
  }

  private completeCurrentPhase(): void {
    audioEngine.playCashRegister();

    if (this.phase === 'to_pickup') {
      this.phase = 'carrying';
      this.recomputeNavigationTo(this.dropoffNodeId, false);
      this.timeRemaining = Math.max(48, Math.round(this.initialPhaseDist / 6.2) + 22);
      this.boardingStatus = 'need_lock_hint';
      const destName = cityRoadNetwork.nodes.get(this.dropoffNodeId)?.name ?? this.order.dropoffName;
      this.callbacks.onToast(`${this.order.passenger.avatar} 已上车！锁门前往【${destName}】`, 'good');
      return;
    }

    if (this.phase === 'to_carpool_pickup' && this.activeCarpool) {
      this.carpoolPickedUp = true;
      this.phase = 'carrying_carpool';
      this.recomputeNavigationTo(this.carpoolDropoffNodeId, false);
      this.boardingStatus = 'need_lock_hint';
      this.callbacks.onToast('拼友已上车！按导航送达拼友', 'good');
      return;
    }

    if (this.phase === 'carrying_carpool' && this.activeCarpool) {
      this.carpoolCompleted = true;
      this.phase = 'carrying';
      this.recomputeNavigationTo(this.dropoffNodeId, false);
      this.boardingStatus = 'need_lock_hint';
      this.callbacks.onToast(`拼单送达 +¥${this.activeCarpool.bonusFare}，继续送主乘客`, 'good');
      return;
    }

    this.finishTrip(true);
  }

  private setStopTargetAtNode(nodeId: string, isPickup: boolean): void {
    const node = cityRoadNetwork.nodes.get(nodeId)!;
    this.targetPos = { x: node.x + 4.2, y: node.y, z: node.z + 4.2 };
    this.passengerPos = { x: this.targetPos.x + 3.2, z: this.targetPos.z + 1.5 };
    if (!isPickup) {
      this.passengerPos = { x: this.targetPos.x, z: this.targetPos.z };
    }
  }

  private recomputeNavigationTo(goalNodeId: string, isPickup: boolean): void {
    const startId = cityRoadNetwork.findClosestNodeId(this.playerX, this.playerZ);
    const path = cityRoadNetwork.findPath(startId, goalNodeId);
    this.navPathPoints = path.waypoints;
    this.initialPhaseDist = Math.max(80, path.totalMeters);
    this.setStopTargetAtNode(goalNodeId, isPickup);
  }

  private refreshNavPathFromCurrentPos(): void {
    const goalId =
      this.phase === 'to_pickup'
        ? this.pickupNodeId
        : this.phase === 'to_carpool_pickup'
        ? this.carpoolPickupNodeId
        : this.phase === 'carrying_carpool'
        ? this.carpoolDropoffNodeId
        : this.dropoffNodeId;
    if (!goalId) return;
    const nearestNode = cityRoadNetwork.findClosestNodeId(this.playerX, this.playerZ);
    // 仅在偏离当前导航线 > 26m 时重算，避免抖动
    const minDistToLine = this.navPathPoints.reduce(
      (min, p) => Math.min(min, Math.hypot(p.x - this.playerX, p.z - this.playerZ)),
      Infinity
    );
    if (minDistToLine > 26) {
      const path = cityRoadNetwork.findPath(nearestNode, goalId);
      this.navPathPoints = path.waypoints;
    }
  }

  private updateTimersAndEvents(dt: number): void {
    this.timeRemaining -= dt;
    if (this.timeRemaining <= 0) {
      if (this.phase === 'to_pickup') {
        if (!this.latePickupApplied) {
          this.latePickupApplied = true;
          const rec = createPenaltyRecord('pickup_late', this.saveState.ownedGears);
          this.penalties.push(rec);
          audioEngine.playFineAlert();
          this.comfort = Math.max(0, this.comfort - 18);
          this.callbacks.onToast(`⏰ 接驾超时 -¥${rec.fine}`, 'danger');
        }
        this.pickupLateFailTimer += dt;
        if (this.pickupLateFailTimer >= 18) {
          this.finishTrip(false, '接驾等待超时，乘客取消订单');
        }
      } else if (!this.lateDropoffApplied) {
        this.lateDropoffApplied = true;
        const rec = createPenaltyRecord('dropoff_late', this.saveState.ownedGears);
        this.penalties.push(rec);
        audioEngine.playFineAlert();
        this.comfort = Math.max(0, this.comfort - 18);
        this.callbacks.onToast(`⏰ 送达超时 -¥${rec.fine}`, 'danger');
      }
    }

    // 载客途中触发顺路拼单与 20+ 路上爆笑趣事
    if (this.phase === 'carrying' || this.phase === 'carrying_carpool') {
      const distLeft = Math.hypot(this.targetPos.x - this.playerX, this.targetPos.z - this.playerZ);
      if (
        this.phase === 'carrying' &&
        this.order.canCarpool &&
        !this.carpoolOfferTriggered &&
        distLeft > 110 &&
        this.timeSec > 10
      ) {
        this.carpoolOfferTriggered = true;
        if (Math.random() < 0.55) {
          const offer = generateCarpoolOffer(this.zone.id, this.order);
          this.setPaused(true);
          audioEngine.playOrderPing();
          this.callbacks.onCarpoolOffer(offer);
          return;
        }
      }

      this.eventTriggerCountdown -= dt;
      if (this.eventTriggerCountdown <= 0 && distLeft > 75 && this.eventsTriggered < 2) {
        this.eventTriggerCountdown = 22 + Math.random() * 12;
        const ev = pickRoadEvent({
          zoneId: this.zone.id,
          periodId: this.period.id,
          trait: this.order.passenger.trait,
          usedEventIds: this.usedEventIds,
        });
        if (ev) {
          this.usedEventIds.add(ev.id);
          this.eventsTriggered += 1;
          this.setPaused(true);
          audioEngine.playOrderPing();
          this.callbacks.onRoadEvent(ev);
        }
      }
    }
  }

  private checkViolations(
    dt: number,
    prevNodeId: string | null,
    proj: ReturnType<typeof cityRoadNetwork.projectToNearestRoad>
  ): void {
    for (const [k, v] of this.redLightCooldown.entries()) {
      if (v - dt <= 0) this.redLightCooldown.delete(k);
      else this.redLightCooldown.set(k, v - dt);
    }
    for (const [k, v] of this.cameraCooldown.entries()) {
      if (v - dt <= 0) this.cameraCooldown.delete(k);
      else this.cameraCooldown.set(k, v - dt);
    }

    // 1. 十字路口红绿灯闯灯检测（进入带红绿灯的路口中心且对应方向为红灯）
    const node = proj.nearNode;
    if (node && node.hasTrafficLight && prevNodeId !== node.id && Math.abs(this.signedSpeedKmh) > 15) {
      const lState = this.lightStates.get(node.id);
      if (lState && !this.redLightCooldown.has(node.id)) {
        const fwdX = Math.abs(-Math.sin(this.playerHeading));
        const fwdZ = Math.abs(-Math.cos(this.playerHeading));
        const activeColor = fwdZ >= fwdX ? lState.nsState : lState.ewState;
        if (activeColor === 'red') {
          this.redLightCooldown.set(node.id, 8);
          const rec = createPenaltyRecord('red_light', this.saveState.ownedGears);
          this.penalties.push(rec);
          this.cameraFlashAlpha = 0.95;
          this.addTrauma(0.35);
          audioEngine.playFineAlert();
          this.comfort = Math.max(0, this.comfort - 18);
          this.callbacks.onToast(`🚦 闯红灯 -¥${rec.fine} / -6分`, 'danger');
        }
      }
    }

    // 2. 路段测速电子眼抓拍 & 电子狗提前预警
    const cam = proj.segment.hasSpeedCamera;
    if (cam) {
      const dist = Math.hypot(cam.x - this.playerX, cam.z - this.playerZ);
      if (
        this.saveState.ownedGears.includes('radar_detector') &&
        dist < 58 &&
        dist > 14 &&
        !this.radarWarnedSegs.has(proj.segment.id)
      ) {
        this.radarWarnedSegs.add(proj.segment.id);
        audioEngine.playRadarBeep();
        this.callbacks.onToast(`📡 前方测速 · 限速 ${proj.segment.speedLimit}`, 'warn');
      }
      if (dist < 10 && Math.abs(this.signedSpeedKmh) > proj.segment.speedLimit + 6 && !this.cameraCooldown.has(proj.segment.id)) {
        this.cameraCooldown.set(proj.segment.id, 10);
        this.cameraFlashAlpha = 0.85;
        const rec = createPenaltyRecord('speeding', this.saveState.ownedGears);
        this.penalties.push(rec);
        audioEngine.playFineAlert();
        this.comfort = Math.max(0, this.comfort - 10);
        this.callbacks.onToast(`📸 超速抓拍 -¥${rec.fine} / -3分`, 'danger');
      }
    }
  }

  private seedOpenWorldTrafficAndPedestrians(): void {
    this.traffic = [];
    this.pedestrians = [];

    const profile = getTrafficProfile(this.zone.id, this.period.id);
    const npcCount = Math.min(24, Math.max(10, Math.round(14 * profile.density)));

    for (let i = 0; i < npcCount; i++) {
      const seg = cityRoadNetwork.segments[i % cityRoadNetwork.segments.length];
      const forward = i % 2 === 0;
      const spec = rollTrafficCarSpec(seg.zoneId, this.period.id);
      const laneOffset = i % 3 === 0 ? 2.1 : 4.7;
      this.traffic.push({
        id: this.nextId++,
        spec,
        segment: seg,
        forward,
        segProgress: 0.15 + Math.random() * 0.7,
        laneOffset,
        baseSpeedMs: spec.baseSpeedKmh / 3.6,
        currentSpeedMs: spec.baseSpeedKmh / 3.6,
        x: Infinity,
        y: 0,
        z: Infinity,
        heading: 0,
        braking: false,
        hitCooldown: 0,
        nearMissed: false,
      });
    }

    this.updateLightsTrafficAndPeds(0);
    this.traffic=this.traffic.filter(n=>Number.isFinite(n.x));

    // 在带斑马线的红绿灯路口生成 20 名真实行走过街的 3D 行人！
    let pedIdx = 0;
    for (const node of cityRoadNetwork.nodes.values()) {
      if (!node.hasTrafficLight) continue;
      for (let k = 0; k < 2 && pedIdx < 22; k++) {
        const axis = k === 0 ? 'x' : 'z';
        this.pedestrians.push({
          id: this.nextId++,
          nodeId: node.id,
          axis,
          sideOffset: k === 0 ? -9.5 : 9.5,
          crossPos: (Math.random() - 0.5) * 14,
          dir: Math.random() > 0.5 ? 1 : -1,
          speed: 1.5 + Math.random() * 0.8,
          x: node.x,
          y: node.y,
          z: node.z,
          heading: 0,
          walkPhase: Math.random() * 10,
          shirtColor: PED_SHIRT_COLORS[pedIdx % PED_SHIRT_COLORS.length],
          hitCooldown: 0,
        });
        pedIdx++;
      }
    }
  }

  private updateLightsTrafficAndPeds(dt: number): void {
    // 1. 更新全部 16 个路口四向红绿灯周期
    for (const node of cityRoadNetwork.nodes.values()) {
      if (!node.hasTrafficLight) continue;
      const ns = evaluateTrafficLightPhase(this.timeSec, node.lightPhaseOffset);
      // 东西向相位错开半周期（南北绿时东西红！）
      const ew = evaluateTrafficLightPhase(this.timeSec, node.lightPhaseOffset + 8.0);
      this.lightStates.set(node.id, { nodeId: node.id, nsState: ns.state, ewState: ew.state });
    }

    // 2. 更新每辆沿立体路网行驶（含转弯、高架坡道与等红灯）的 3D 社会车辆
    for (const npc of this.traffic) {
      if (npc.hitCooldown > 0) npc.hitCooldown -= dt;

      const initial=lanePose(npc.segment,npc.forward,npc.segProgress,npc.laneOffset);
      const initialized=Number.isFinite(npc.x);
      const origin=initialized ? npc : initial;
      const toPlayerX=this.playerX-origin.x, toPlayerZ=this.playerZ-origin.z;
      const distP=Math.hypot(toPlayerX,toPlayerZ);
      let targetSpeed=npc.baseSpeedMs;
      const endNodeId=npc.forward?npc.segment.to:npc.segment.from;
      const light=this.lightStates.get(endNodeId);
      const remaining=(1-npc.segProgress)*npc.segment.length;
      if (!npc.turn && light && remaining>13 && remaining<28) {
        const phase=Math.abs(initial.tz)>Math.abs(initial.tx)?light.nsState:light.ewState;
        if(phase!=='green')targetSpeed=Math.min(targetSpeed,Math.max(0,remaining-15)*1.7);
      }
      if(distP<14 && (toPlayerX*initial.tx+toPlayerZ*initial.tz)>0 &&
          Math.abs(-toPlayerX*initial.tz+toPlayerZ*initial.tx)<2.4)targetSpeed=0;
      npc.braking=targetSpeed<npc.baseSpeedMs*0.65;
      npc.currentSpeedMs+=(targetSpeed-npc.currentSpeedMs)*Math.min(1,dt*4.5);
      const travel=npc.currentSpeedMs*dt;
      const cornerCut=12;
      let progress=npc.segProgress+travel/npc.segment.length;
      if (!npc.turn && initialized && remaining<=cornerCut) {
        const choices=(cityRoadNetwork.adjacency.get(endNodeId)??[]).filter(e=>e.seg!==npc.segment);
        const next=choices[Math.floor(Math.random()*choices.length)];
        if(next) {
          const forward=next.seg.from===endNodeId;
          const end=lanePose(next.seg,forward,cornerCut/next.seg.length,npc.laneOffset);
          const cross=initial.tx*end.tz-initial.tz*end.tx;
          const node=cityRoadNetwork.nodes.get(endNodeId)!;
          const run=Math.abs(cross)>0.15 ? ((end.x-origin.x)*end.tz-(end.z-origin.z)*end.tx)/cross : Math.hypot(end.x-origin.x,end.z-origin.z)/2;
          const control={x:origin.x+initial.tx*run,z:origin.z+initial.tz*run,y:node.y};
          const length=(Math.hypot(control.x-origin.x,control.z-origin.z)+Math.hypot(end.x-control.x,end.z-control.z)+Math.hypot(end.x-origin.x,end.z-origin.z))/2;
          npc.turn={edge:next.seg,forward,start:{x:origin.x,y:origin.y,z:origin.z},control,end,t:0,length};
        }
      }
      const turn=npc.turn;
      const pose=lanePose(npc.segment,npc.forward,progress,npc.laneOffset);
      let t=0;
      if(turn) {
        t=Math.min(1,turn.t+travel/Math.max(1,turn.length));
        const u=1-t,{start,control,end}=turn;
        pose.x=u*u*start.x+2*u*t*control.x+t*t*end.x;
        pose.y=u*u*start.y+2*u*t*control.y+t*t*end.y;
        pose.z=u*u*start.z+2*u*t*control.z+t*t*end.z;
        const tx=u*(control.x-start.x)+t*(end.x-control.x),tz=u*(control.z-start.z)+t*(end.z-control.z);
        pose.heading=Math.atan2(-tx,-tz);
        pose.pitch=Math.atan2(u*(control.y-start.y)+t*(end.y-control.y),Math.hypot(tx,tz));
      }
      const bounds={...pose,...trafficSize(npc.spec.kind)};
      const player={x:this.playerX,z:this.playerZ,heading:this.playerHeading,...playerSize(this.stats.car.styleTag)};
      if ((Math.abs(pose.y-this.playerY)<2.2 && overlaps(bounds,player)) ||
          this.traffic.some(other=>other!==npc && Math.abs(other.y-pose.y)<2.5 && overlaps(bounds,{...other,...trafficSize(other.spec.kind)}))) {
        npc.braking=true; npc.currentSpeedMs=0;
        continue;
      }
      npc.x=pose.x; npc.y=pose.y; npc.z=pose.z; npc.heading=pose.heading; npc.pitch=pose.pitch;
      if(turn) {
        turn.t=t;
        if(t>=1) {
          npc.segment=turn.edge; npc.forward=turn.forward;
          npc.segProgress=cornerCut/npc.segment.length; npc.turn=undefined;
        }
      } else npc.segProgress=progress;

      // 与玩家碰撞 & 擦肩判定
      if (Math.abs(npc.y - this.playerY) < 2.2) {
        const d = Math.hypot(npc.x - this.playerX, npc.z - this.playerZ);
        const hitRadius = npc.spec.isEbike ? 1.65 : 2.5;
        if (!npc.nearMissed && Math.abs(this.signedSpeedKmh) > 52 && d < hitRadius + 1.2 && !overlaps(
          {x:this.playerX,z:this.playerZ,heading:this.playerHeading,...playerSize(this.stats.car.styleTag)},
          {...npc,...trafficSize(npc.spec.kind)}
        )) {
          npc.nearMissed = true;
          this.nearMissCount += 1;
          this.nitroCharge = Math.min(100, this.nitroCharge + 12);
          audioEngine.playNearMiss();
          this.eventTipBonus += 12;
        }
      }
    }

    // 3. 更新斑马线步行 3D 行人
    for (const ped of this.pedestrians) {
      if (ped.hitCooldown > 0) ped.hitCooldown -= dt;
      const node = cityRoadNetwork.nodes.get(ped.nodeId)!;
      ped.crossPos += ped.dir * ped.speed * dt;
      ped.walkPhase += dt * ped.speed * 4.2;
      if (ped.speed > 2.2) ped.speed = Math.max(1.8, ped.speed - dt * 0.8);

      if (ped.crossPos > 8.2) {
        ped.crossPos = 8.2;
        ped.dir = -1;
      } else if (ped.crossPos < -8.2) {
        ped.crossPos = -8.2;
        ped.dir = 1;
      }

      if (ped.axis === 'x') {
        ped.x = node.x + ped.crossPos;
        ped.z = node.z + ped.sideOffset;
        ped.heading = ped.dir > 0 ? -Math.PI / 2 : Math.PI / 2;
      } else {
        ped.x = node.x + ped.sideOffset;
        ped.z = node.z + ped.crossPos;
        ped.heading = ped.dir > 0 ? Math.PI : 0;
      }
      ped.y = node.y;

      // 撞到行人重罚！
      if (Math.abs(ped.y - this.playerY) < 2 && ped.hitCooldown <= 0) {
        const d = Math.hypot(ped.x - this.playerX, ped.z - this.playerZ);
        if (d < 1.55 && Math.abs(this.signedSpeedKmh) > 6) {
          ped.hitCooldown = 2.5;
          const rec = createPenaltyRecord('crash_ebike', this.saveState.ownedGears);
          rec.label = '斑马线未礼让撞到行人赔付';
          rec.fine = Math.round(rec.fine * 1.45);
          this.penalties.push(rec);
          this.signedSpeedKmh *= 0.25;
          this.addTrauma(0.75);
          this.damageFlashAlpha = 1.0;
          audioEngine.playCrash(true);
          this.comfort = Math.max(0, this.comfort - 28);
          this.callbacks.onToast(`⚠️ 撞到斑马线行人！赔付 -¥${rec.fine}`, 'danger');
        }
      }
    }
  }

  private handleVehicleCollision(npc: ActiveNpc): void {
    const type: PenaltyRecord['type'] = npc.spec.isLuxury
      ? 'crash_luxury'
      : npc.spec.isEbike
      ? 'crash_ebike'
      : 'crash_normal';
    const rec = createPenaltyRecord(type, this.saveState.ownedGears);
    this.penalties.push(rec);

    const dmg = Math.max(5, Math.round((npc.spec.kind === 'truck' ? 24 : 15) * (1 - this.stats.damageReduction)));
    this.durability = Math.max(0, this.durability - dmg);
    this.comfort = Math.max(0, this.comfort - 20);
    this.signedSpeedKmh *= 0.35;
    this.hitStopTimer = npc.spec.isLuxury ? 0.08 : 0.045;
    this.addTrauma(npc.spec.isLuxury ? 0.85 : 0.52);
    this.damageFlashAlpha = 1.0;
    audioEngine.playCrash(true);

    this.callbacks.onToast(
      npc.spec.isLuxury ? `💥 撞上天价豪车 -¥${rec.fine}` : `💥 撞车赔付 -¥${rec.fine}`,
      'danger'
    );
    if (this.durability <= 0) {
      this.finishTrip(false, '车辆严重损毁抛锚');
    }
  }

  private handleBarrierScrape(): void {
    const rec = createPenaltyRecord('crash_barrier', this.saveState.ownedGears);
    this.penalties.push(rec);
    this.durability = Math.max(0, this.durability - 7);
    this.comfort = Math.max(0, this.comfort - 6);
    this.addTrauma(0.28);
    this.damageFlashAlpha = 0.45;
    audioEngine.playCrash(false);
    if (this.durability <= 0) this.finishTrip(false, '车身损毁抛锚');
  }

  private finishTrip(success: boolean, failReason?: string): void {
    if (this.finished) return;
    this.finished = true;
    audioEngine.stopHorn();
    audioEngine.stopEngine();
    this.hornActive = false;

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

  private addTrauma(amount: number): void {
    this.trauma = Math.min(1, this.trauma + amount * (this.saveState.reducedShake ? 0.25 : 1));
  }

  private updateEffects(dt: number): void {
    if (this.trauma > 0) this.trauma = Math.max(0, this.trauma - dt * 1.5);
    this.shakeClock += dt * 34;
    if (this.cameraFlashAlpha > 0) this.cameraFlashAlpha = Math.max(0, this.cameraFlashAlpha - dt * 2.5);
    if (this.damageFlashAlpha > 0) this.damageFlashAlpha = Math.max(0, this.damageFlashAlpha - dt * 2.5);
    if (this.tireSoundCooldown > 0) this.tireSoundCooldown -= dt;
  }

  private renderCurrentFrame(): void {
    const shake = this.trauma * this.trauma;
    const isPickup = this.phase === 'to_pickup' || this.phase === 'to_carpool_pickup';
    const navInst = cityRoadNetwork.computeNextNavInstruction(
      this.playerX,
      this.playerZ,
      this.playerHeading,
      this.navPathPoints
    );
    const inpLook = this.lookYaw;

    const stopBeacon: RenderStopBeacon = {
      x: this.targetPos.x,
      y: this.targetPos.y,
      z: this.targetPos.z,
      isPickup,
      passengerVisible: isPickup || this.boardingStatus === 'boarding_anim',
      passengerX: this.passengerPos.x,
      passengerZ: this.passengerPos.z,
      passengerWalkPhase: this.passengerWalkPhase,
      passengerWaving: isPickup && this.boardingStatus !== 'boarding_anim',
    };

    const destNodeId =
      this.phase === 'to_pickup'
        ? this.pickupNodeId
        : this.phase === 'to_carpool_pickup'
        ? this.carpoolPickupNodeId
        : this.phase === 'carrying_carpool'
        ? this.carpoolDropoffNodeId
        : this.dropoffNodeId;
    const targetName = cityRoadNetwork.nodes.get(destNodeId)?.name ?? this.order.dropoffName;

    this.renderer3d.renderDriving(
      {
        timeSec: this.timeSec,
        cameraMode: this.cameraMode,
        lookYawOffset: inpLook,
        playerX: this.playerX,
        playerY: this.playerY,
        playerZ: this.playerZ,
        playerHeading: this.playerHeading,
        playerPitch: this.playerPitch,
        playerRoll: this.playerRoll,
        playerSpeedKmh: Math.abs(this.signedSpeedKmh),
        signedSpeedKmh: this.signedSpeedKmh,
        steerAngleRad: this.steerAngleRad,
        gear: this.gear,
        braking: this.brakingVisual,
        nitroActive: this.nitroActive,
        doorsLocked: this.doorsLocked,
        doorOpenAmount: this.doorOpenAmount,
        wipersOn: this.wipersOn,
        navInstruction: navInst,
        navPathPoints: this.navPathPoints,
        targetName,
        traffic: this.traffic,
        pedestrians: this.pedestrians,
        lights: Array.from(this.lightStates.values()),
        stopBeacon,
        shakeX: shake * 10 * Math.sin(this.shakeClock * 1.7),
        shakeY: shake * 7 * Math.sin(this.shakeClock * 2.3),
        shakeRoll: shake * 0.04 * Math.sin(this.shakeClock * 1.1),
        cameraFlashAlpha: this.cameraFlashAlpha,
        damageFlashAlpha: this.damageFlashAlpha,
      },
      this.stats.car
    );
  }

  /** 绘制左上角游戏级跟随旋转实时 GPS 雷达小地图（一眼看清路口、弯道、高架、周围车辆与接人点！） */
  private renderMinimap(): void {
    const ctx = this.minimapCtx;
    const canvas = this.minimapCanvas;
    if (!ctx || !canvas) return;
    const w = canvas.width;
    const h = canvas.height;
    const cx = w / 2;
    const cy = h / 2;
    const scale = 0.34; // 1 米 -> 0.34px（显示周围约 200m 立体街区）

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(8, 13, 24, 0.84)';
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.translate(cx, cy);
    // 随车头方向实时旋转，车头永远朝正上方！
    ctx.rotate(this.playerHeading);

    const toLocal = (wx: number, wz: number): [number, number] => [
      (wx - this.playerX) * scale,
      (wz - this.playerZ) * scale,
    ];

    // 1. 绘制全城复杂道路网（高架段用青灰高亮区分）
    ctx.lineCap = 'round';
    for (const seg of cityRoadNetwork.segments) {
      ctx.strokeStyle = seg.isOverpass ? '#64748b' : '#334155';
      ctx.lineWidth = seg.width * scale;
      ctx.beginPath();
      seg.points.forEach((p, idx) => {
        const [lx, lz] = toLocal(p.x, p.z);
        if (idx === 0) ctx.moveTo(lx, lz);
        else ctx.lineTo(lx, lz);
      });
      ctx.stroke();
    }

    // 2. 绘制醒目霓虹导航路径折线
    if (this.navPathPoints.length > 1) {
      ctx.strokeStyle = this.phase === 'to_pickup' || this.phase === 'to_carpool_pickup' ? '#38bdf8' : '#22c55e';
      ctx.lineWidth = 4;
      ctx.beginPath();
      this.navPathPoints.forEach((p, idx) => {
        const [lx, lz] = toLocal(p.x, p.z);
        if (idx === 0) ctx.moveTo(lx, lz);
        else ctx.lineTo(lx, lz);
      });
      ctx.stroke();
    }

    // 3. 周围 NPC 社会车辆（豪车金点，普通车橙点）
    for (const npc of this.traffic) {
      const [lx, lz] = toLocal(npc.x, npc.z);
      if (Math.hypot(lx, lz) > cx) continue;
      ctx.fillStyle = npc.spec.isLuxury ? '#facc15' : '#fb923c';
      ctx.beginPath();
      ctx.arc(lx, lz, npc.spec.isLuxury ? 3.2 : 2.3, 0, Math.PI * 2);
      ctx.fill();
    }

    // 4. 目标接人点 / 下车点脉冲光圈
    const [tx, tz] = toLocal(this.targetPos.x, this.targetPos.z);
    const clampedDist = Math.hypot(tx, tz);
    const drawTx = clampedDist > cx - 8 ? (tx / clampedDist) * (cx - 8) : tx;
    const drawTz = clampedDist > cx - 8 ? (tz / clampedDist) * (cx - 8) : tz;
    const isPickup = this.phase === 'to_pickup' || this.phase === 'to_carpool_pickup';
    ctx.fillStyle = isPickup ? '#38bdf8' : '#22c55e';
    ctx.beginPath();
    ctx.arc(drawTx, drawTz, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.8;
    ctx.stroke();

    ctx.restore();

    // 5. 居中玩家白色三角箭头
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.moveTo(cx, cy - 7);
    ctx.lineTo(cx - 5, cy + 5);
    ctx.lineTo(cx, cy + 2);
    ctx.lineTo(cx + 5, cy + 5);
    ctx.closePath();
    ctx.fill();
  }

  private emitHud(): void {
    const distRem = Math.round(Math.hypot(this.targetPos.x - this.playerX, this.targetPos.z - this.playerZ));
    const navInst = cityRoadNetwork.computeNextNavInstruction(
      this.playerX,
      this.playerZ,
      this.playerHeading,
      this.navPathPoints
    );
    const proj = cityRoadNetwork.projectToNearestRoad(this.playerX, this.playerZ);

    // 仅在靠近红绿灯路口 48m 内给出极简信号提示
    let lightWarn: DrivingHudState['trafficLightWarning'];
    for (const node of cityRoadNetwork.nodes.values()) {
      if (!node.hasTrafficLight) continue;
      const d = Math.hypot(node.x - this.playerX, node.z - this.playerZ);
      if (d < 46) {
        const l = this.lightStates.get(node.id);
        if (l) {
          const fwdX = Math.abs(-Math.sin(this.playerHeading));
          const fwdZ = Math.abs(-Math.cos(this.playerHeading));
          const st = fwdZ >= fwdX ? l.nsState : l.ewState;
          lightWarn = { state: st, distance: Math.round(d), countdown: 0 };
        }
        break;
      }
    }

    const isPickup = this.phase === 'to_pickup' || this.phase === 'to_carpool_pickup';
    let boardingPrompt: string | undefined;
    if (this.boardingStatus === 'need_stop') boardingPrompt = '踩刹车停稳';
    else if (this.boardingStatus === 'need_unlock') boardingPrompt = isPickup ? '🔓 解锁接人' : '🔓 解锁下车';
    else if (this.boardingStatus === 'boarding_anim') boardingPrompt = isPickup ? '乘客上车中…' : '乘客下车中…';
    else if (this.boardingStatus === 'need_lock_hint') boardingPrompt = '🔒 锁门出发';

    const destNodeId =
      this.phase === 'to_pickup'
        ? this.pickupNodeId
        : this.phase === 'to_carpool_pickup'
        ? this.carpoolPickupNodeId
        : this.phase === 'carrying_carpool'
        ? this.carpoolDropoffNodeId
        : this.dropoffNodeId;
    const destName = cityRoadNetwork.nodes.get(destNodeId)?.name ?? this.order.dropoffName;

    this.callbacks.onHudUpdate({
      phase: this.phase,
      cameraMode: this.cameraMode,
      gear: this.gear,
      doorsLocked: this.doorsLocked,
      doorOpen: this.doorOpenAmount > 0.15,
      wipersOn: this.wipersOn,
      hornActive: this.hornActive,
      navTurnType: navInst.turnType,
      navText: navInst.text,
      boardingStatus: this.boardingStatus,
      boardingPrompt,
      steerAngleRad: this.steerAngleRad,
      speedKmh: Math.round(Math.abs(this.signedSpeedKmh)),
      signedSpeedKmh: Math.round(this.signedSpeedKmh),
      maxSpeedKmh: this.stats.maxSpeed,
      speedLimitKmh: this.currentSpeedLimit,
      isSpeeding: Math.abs(this.signedSpeedKmh) > this.currentSpeedLimit + 6,
      distanceRemaining: distRem,
      totalPhaseDistance: this.initialPhaseDist,
      timeRemaining: Math.round(this.timeRemaining),
      comfort: Math.round(this.comfort),
      durability: Math.round(this.durability),
      maxDurability: this.stats.maxDurability,
      nitroCharge: Math.round(this.nitroCharge),
      nitroActive: this.nitroActive,
      quietZoneActive: false,
      trafficLightWarning: lightWarn,
      inStopZone: distRem <= 16,
      zoneName: MAP_ZONE_MAP[proj.segment.zoneId].shortName,
      weather: this.weather,
      targetLabel: isPickup ? `接 ${this.order.passenger.name} · ${destName}` : `送往 ${destName}`,
      passengerName: this.order.passenger.name,
      passengerAvatar: this.order.passenger.avatar,
      passengerMood: '',
      hasCarpool: this.carpoolPickedUp && !this.carpoolCompleted,
      totalFinesThisTrip: this.penalties.reduce((s, p) => s + p.fine, 0),
      totalEventDelta: this.eventMoneyDelta + this.eventTipBonus,
    });
  }
}
