import './styles.css';
import { audioEngine } from './core/audio';
import {
  applyTripSummaryToSave,
  attemptGrabOrder,
  computeGrabChance,
  generateRideOrder,
  getRepairCost,
  getUpgradeCost,
} from './core/economy';
import { loadGameState, resetGameState, saveGameState } from './core/saveSystem';
import { CAR_MAP, createDefaultUpgrades, GEAR_MAP, getEffectiveCarStats } from './data/cars';
import { TRAFFIC_QUIZZES } from './data/events';
import { TIME_PERIODS } from './data/maps';
import { DrivingEngine } from './game/DrivingEngine';
import { InputController } from './game/InputController';
import type { GearId, GearShift, MapZoneId, RideOrder, SaveState, UpgradeSlotId } from './types';
import { UIManager } from './ui/UIManager';

class ShunfengApp {
  private state: SaveState;
  private orders: RideOrder[] = [];
  private selectedZone: MapZoneId | 'all' = 'all';
  private isGrabbing = false;
  private orderTickTimer: number | null = null;

  private ui: UIManager;
  private input: InputController;
  private driving: DrivingEngine;

  constructor() {
    this.state = loadGameState();
    audioEngine.setMuted(this.state.muted);

    this.ui = new UIManager({
      onGrabOrder: (id) => this.handleGrabOrder(id),
      onSelectZoneFilter: (z) => {
        this.selectedZone = z;
        this.refillOrders(true);
        this.renderLobbyAll();
      },
      onUpgradeCar: (slot) => this.handleUpgradeCar(slot),
      onBuyOrEquipCar: (carId) => this.handleBuyOrEquipCar(carId),
      onPreviewCar: (carId) => {
        const car = CAR_MAP[carId];
        if (car) {
          this.driving.updateShowroomPreview(car, TIME_PERIODS[this.state.periodIndex % TIME_PERIODS.length]);
          this.ui.toast(`3D 预览：${car.name}`, 'info');
        }
      },
      onBuyGear: (gearId) => this.handleBuyGear(gearId),
      onRepairCar: () => this.handleRepairCar(),
      onOpenLicenseSchool: () => this.openLicenseSchool(),
    });

    const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
    this.input = new InputController(canvas);
    this.bindDrivingControls();

    this.driving = new DrivingEngine(canvas, this.input, {
      onHudUpdate: (hud) => this.ui.updateDrivingHud(hud, this.state.controlMode),
      onToast: (msg, tone) => this.ui.toast(msg, tone),
      onCameraModeChange: (mode) => {
        this.state.cameraMode = mode;
        saveGameState(this.state);
      },
      onRoadEvent: (ev) => {
        this.ui.showRoadEventModal(ev, this.state, (opt) => this.driving.resolveRoadEventOption(opt));
      },
      onCarpoolOffer: (offer) => {
        this.ui.showCarpoolModal(offer, (accept) => this.driving.resolveCarpoolDecision(accept, offer));
      },
      onTripComplete: (summary, remDur, bonusLicense, viralBoost) => {
        const { nextState, newlyUnlockedAchievements } = applyTripSummaryToSave(
          this.state,
          summary,
          remDur,
          bonusLicense,
          viralBoost
        );
        this.state = nextState;
        saveGameState(this.state);
        this.ui.showTripSummaryModal(summary, newlyUnlockedAchievements, () => this.enterLobby());
      },
    });

    this.bindStaticEvents();
    this.refillOrders(true);
    this.renderLobbyAll();

    // 开屏直接启动全屏 3D 实景车展运镜！
    this.driving.startShowroom(
      CAR_MAP[this.state.currentCarId],
      TIME_PERIODS[this.state.periodIndex % TIME_PERIODS.length]
    );
  }

  private bindDrivingControls(): void {
    this.input.bindSteeringWheel(document.getElementById('ctrl-wheel'));
    this.input.bindHoldButton(document.getElementById('ctrl-left'), 'left');
    this.input.bindHoldButton(document.getElementById('ctrl-right'), 'right');
    this.input.bindHoldButton(document.getElementById('ctrl-gas'), 'gas');
    this.input.bindHoldButton(document.getElementById('ctrl-brake'), 'brake');
    this.input.bindHoldButton(document.getElementById('ctrl-nitro'), 'nitro');
    // ★ 长按一直响的双音喇叭！
    this.input.bindHoldButton(document.getElementById('ctrl-horn'), 'horn');
    this.input.bindTapButton(document.getElementById('ctrl-door-lock'), 'lock');
    this.input.bindTapButton(document.getElementById('btn-camera-switch'), 'camera');
    this.input.bindTapButton(document.getElementById('ctrl-wipers'), 'wipers');

    document.querySelectorAll('.gear-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        const g = (btn as HTMLElement).dataset.gear as GearShift | undefined;
        if (g) this.input.requestGear(g);
      });
    });
  }

  private bindStaticEvents(): void {
    document.getElementById('btn-start-game')?.addEventListener('click', () => {
      audioEngine.unlock();
      audioEngine.playGrabSuccess();
      if (this.state.licensePoints<=0) { this.enterLobby(); this.openLicenseSchool(); return; }
      if (this.state.completedTrips + this.state.failedTrips > 0) {
        this.enterLobby();
        const best=this.orders.reduce((a,b)=>computeGrabChance(this.state,a)>=computeGrabChance(this.state,b)?a:b);
        this.handleGrabOrder(best.id);
        return;
      }
      const order=generateRideOrder(this.state,Date.now());
      this.ui.showScreen('driving');
      this.driving.startTrip(this.state,order);
    });
    document.getElementById('btn-lobby')?.addEventListener('click',()=>{
      audioEngine.unlock();
      this.enterLobby();
    });

    document.querySelectorAll('.gtab').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = (btn as HTMLElement).dataset.tab;
        if (!target) return;
        document.querySelectorAll('.gtab').forEach((b) => b.classList.remove('is-active'));
        btn.classList.add('is-active');
        document.querySelectorAll('.drawer-panel').forEach((p) => p.classList.remove('is-active'));
        document.getElementById(`tab-${target}`)?.classList.add('is-active');
        // 切回时恢复展示当前驾驶爱车
        this.driving.updateShowroomPreview(
          CAR_MAP[this.state.currentCarId],
          TIME_PERIODS[this.state.periodIndex % TIME_PERIODS.length]
        );
        this.renderLobbyAll();
      });
    });

    document.getElementById('btn-mute-toggle')?.addEventListener('click', () => {
      this.state.muted = !this.state.muted;
      audioEngine.setMuted(this.state.muted);
      saveGameState(this.state);
      this.renderLobbyAll();
    });

    document.getElementById('btn-refresh-orders')?.addEventListener('click', () => {
      audioEngine.playOrderPing();
      this.refillOrders(true);
      this.renderLobbyAll();
    });

    document.getElementById('btn-skip-period')?.addEventListener('click', () => {
      this.state.periodIndex = (this.state.periodIndex + 1) % TIME_PERIODS.length;
      if (this.state.periodIndex === 0) this.state.day += 1;
      this.state.tripsInPeriod = 0;
      saveGameState(this.state);
      const p = TIME_PERIODS[this.state.periodIndex];
      this.driving.updateShowroomPreview(CAR_MAP[this.state.currentCarId], p);
      this.refillOrders(true);
      this.renderLobbyAll();
      this.ui.toast(`已切至 ${p.name} (${p.fareMultiplier.toFixed(1)}x)`, 'info');
    });

    document.getElementById('btn-quick-repair')?.addEventListener('click', () => this.handleRepairCar());

    document.getElementById('btn-drive-pause')?.addEventListener('click', () => {
      this.driving.setPaused(true);
      this.ui.showPauseModal(
        () => this.driving.setPaused(false),
        () => this.driving.abortTrip()
      );
    });

    document.getElementById('btn-toggle-control')?.addEventListener('click', () => {
      this.state.controlMode = this.state.controlMode === 'wheel' ? 'buttons' : 'wheel';
      saveGameState(this.state);
      this.renderLobbyAll();
    });

    document.getElementById('btn-toggle-camera-pref')?.addEventListener('click', () => {
      this.state.cameraMode = this.state.cameraMode === 'cockpit' ? 'chase' : 'cockpit';
      saveGameState(this.state);
      this.renderLobbyAll();
    });

    document.getElementById('btn-toggle-shake')?.addEventListener('click', () => {
      this.state.reducedShake = !this.state.reducedShake;
      saveGameState(this.state);
      this.renderLobbyAll();
    });

    document.getElementById('btn-reset-save')?.addEventListener('click', () => {
      this.state = resetGameState();
      this.selectedZone = 'all';
      this.refillOrders(true);
      this.driving.updateShowroomPreview(CAR_MAP[this.state.currentCarId], TIME_PERIODS[0]);
      this.renderLobbyAll();
      this.ui.toast('存档已重置', 'warn');
    });
  }

  private enterLobby(): void {
    this.ui.showScreen('lobby');
    this.driving.stopDrivingToShowroom(
      CAR_MAP[this.state.currentCarId],
      TIME_PERIODS[this.state.periodIndex % TIME_PERIODS.length]
    );
    this.refillOrders(false);
    this.renderLobbyAll();
    this.startOrderPolling();
  }

  private startOrderPolling(): void {
    this.stopOrderPolling();
    this.orderTickTimer = window.setInterval(() => {
      if (this.isGrabbing) return;
      const now = Date.now();
      this.orders = this.orders.filter((o) => o.expiresAt > now);
      if (this.orders.length < 4) this.refillOrders(false);
      this.ui.renderOrderPool(this.state, this.orders, now);
    }, 500);
  }

  private stopOrderPolling(): void {
    if (this.orderTickTimer !== null) {
      clearInterval(this.orderTickTimer);
      this.orderTickTimer = null;
    }
  }

  private refillOrders(clearExisting: boolean): void {
    const now = Date.now();
    if (clearExisting) this.orders = [];
    const forceZone = this.selectedZone === 'all' ? undefined : this.selectedZone;
    while (this.orders.length < 4) {
      this.orders.push(generateRideOrder(this.state, now + this.orders.length * 13, forceZone));
    }
    this.orders.sort((a, b) => b.estimatedFare - a.estimatedFare);
  }

  private handleGrabOrder(orderId: string): void {
    if (this.isGrabbing) return;
    if (this.state.licensePoints <= 0) {
      this.openLicenseSchool();
      return;
    }
    const order = this.orders.find((o) => o.id === orderId);
    if (!order) return;

    this.isGrabbing = true;
    audioEngine.unlock();
    audioEngine.playOrderPing();
    const chancePct = Math.round(computeGrabChance(this.state, order) * 100);
    this.ui.showGrabbingModal(order, chancePct);

    window.setTimeout(() => {
      this.isGrabbing = false;
      const res = attemptGrabOrder(this.state, order);
      this.orders = this.orders.filter((o) => o.id !== orderId);
      if (res.success) {
        audioEngine.playGrabSuccess();
        this.ui.closeModal();
        this.stopOrderPolling();
        this.ui.showScreen('driving');
        this.driving.startTrip(this.state, order);
      } else {
        audioEngine.playGrabFail();
        this.ui.closeModal();
        this.ui.toast(`被【${res.rivalName}】抢走了！`, 'warn');
        this.refillOrders(false);
        this.renderLobbyAll();
      }
    }, 700);
  }

  private handleUpgradeCar(slotId: UpgradeSlotId): void {
    const upg = this.state.carUpgrades[this.state.currentCarId];
    const cost = getUpgradeCost(slotId, upg[slotId]);
    if (cost <= 0 || this.state.money < cost) return;
    this.state.money -= cost;
    upg[slotId] += 1;
    if (slotId === 'bumper') {
      const stats = getEffectiveCarStats(this.state.currentCarId, upg);
      this.state.carDurability[this.state.currentCarId] = Math.min(
        stats.maxDurability,
        (this.state.carDurability[this.state.currentCarId] ?? stats.maxDurability) + 18
      );
    }
    saveGameState(this.state);
    audioEngine.playCashRegister();
    this.renderLobbyAll();
  }

  private handleBuyOrEquipCar(carId: string): void {
    const car = CAR_MAP[carId];
    if (!car) return;
    if (this.state.ownedCars.includes(carId)) {
      this.state.currentCarId = carId;
      saveGameState(this.state);
      audioEngine.playGrabSuccess();
      this.driving.updateShowroomPreview(car, TIME_PERIODS[this.state.periodIndex % TIME_PERIODS.length]);
      this.renderLobbyAll();
      return;
    }
    if (this.state.rating < car.unlockRating || this.state.money < car.price) return;
    this.state.money -= car.price;
    this.state.ownedCars.push(carId);
    this.state.currentCarId = carId;
    this.state.carUpgrades[carId] = createDefaultUpgrades();
    this.state.carDurability[carId] = car.maxDurability;
    saveGameState(this.state);
    audioEngine.playCashRegister();
    this.driving.updateShowroomPreview(car, TIME_PERIODS[this.state.periodIndex % TIME_PERIODS.length]);
    this.ui.toast(`喜提新车：${car.name}`, 'good');
    this.renderLobbyAll();
  }

  private handleBuyGear(gearId: GearId): void {
    const g = GEAR_MAP[gearId];
    if (!g || this.state.ownedGears.includes(gearId) || this.state.money < g.price) return;
    this.state.money -= g.price;
    this.state.ownedGears.push(gearId);
    saveGameState(this.state);
    audioEngine.playCashRegister();
    this.renderLobbyAll();
  }

  private handleRepairCar(): void {
    const cost = getRepairCost(this.state);
    if (cost <= 0 || this.state.money < cost) return;
    const stats = getEffectiveCarStats(this.state.currentCarId, this.state.carUpgrades[this.state.currentCarId]);
    this.state.money -= cost;
    this.state.carDurability[this.state.currentCarId] = stats.maxDurability;
    saveGameState(this.state);
    audioEngine.playCashRegister();
    this.renderLobbyAll();
  }

  private openLicenseSchool(): void {
    const quiz = TRAFFIC_QUIZZES[Math.floor(Math.random() * TRAFFIC_QUIZZES.length)];
    const tuition = Math.min(200, Math.max(0, this.state.money));
    this.ui.showLicenseSchoolModal(quiz, tuition, () => {
      this.state.money -= tuition;
      this.state.licensePoints = 12;
      saveGameState(this.state);
      audioEngine.playGrabSuccess();
      this.ui.toast('驾照已恢复 12 分', 'good');
      this.renderLobbyAll();
    });
  }

  private renderLobbyAll(): void {
    this.ui.renderLobbyHeaderAndStatus(this.state, this.selectedZone);
    this.ui.renderOrderPool(this.state, this.orders, Date.now());
    this.ui.renderGarage(this.state);
    this.ui.renderGears(this.state);
    this.ui.renderProfile(this.state);
  }
}

new ShunfengApp();
