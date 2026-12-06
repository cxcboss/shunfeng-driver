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

/**
 * 《顺风老司机》主应用控制器
 * 串联存档状态、抢单大厅倒计时池、车库改装商城与实时竖屏驾驶引擎
 */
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
      onBuyGear: (gearId) => this.handleBuyGear(gearId),
      onRepairCar: () => this.handleRepairCar(),
      onOpenLicenseSchool: () => this.openLicenseSchool(),
    });

    const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
    this.input = new InputController();
    this.bindDrivingButtons();

    this.driving = new DrivingEngine(canvas, this.input, {
      onHudUpdate: (hud) => this.ui.updateDrivingHud(hud, this.state.controlMode),
      onToast: (msg, tone) => this.ui.toast(msg, tone),
      onCameraModeChange: (mode) => {
        this.state.cameraMode = mode;
        saveGameState(this.state);
      },
      onRoadEvent: (ev) => {
        this.ui.showRoadEventModal(ev, this.state, (opt) => {
          this.driving.resolveRoadEventOption(opt);
        });
      },
      onCarpoolOffer: (offer) => {
        this.ui.showCarpoolModal(offer, (accept) => {
          this.driving.resolveCarpoolDecision(accept, offer);
        });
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

        this.ui.showTripSummaryModal(summary, newlyUnlockedAchievements, () => {
          this.enterLobby();
        });
      },
    });

    this.bindStaticDomEvents();
    this.refillOrders(true);
    this.renderLobbyAll();
  }

  private bindDrivingButtons(): void {
    this.input.bindSteeringWheel(document.getElementById('ctrl-wheel'));
    this.input.bindHoldButton(document.getElementById('ctrl-left'), 'left');
    this.input.bindHoldButton(document.getElementById('ctrl-right'), 'right');
    this.input.bindHoldButton(document.getElementById('ctrl-gas'), 'gas');
    this.input.bindHoldButton(document.getElementById('ctrl-brake'), 'brake');
    this.input.bindHoldButton(document.getElementById('ctrl-nitro'), 'nitro');
    this.input.bindTapButton(document.getElementById('ctrl-horn'), 'horn');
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

  private bindStaticDomEvents(): void {
    // 开屏按钮
    document.getElementById('btn-start-game')?.addEventListener('click', () => {
      audioEngine.unlock();
      audioEngine.playGrabSuccess();
      this.enterLobby();
    });

    // 底部四个 Tab 切换
    document.querySelectorAll('.nav-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = (btn as HTMLElement).dataset.tab;
        if (!target) return;
        document.querySelectorAll('.nav-btn').forEach((b) => b.classList.remove('is-active'));
        btn.classList.add('is-active');
        document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('is-active'));
        document.getElementById(`tab-${target}`)?.classList.add('is-active');
        this.renderLobbyAll();
      });
    });

    // 静音开关
    document.getElementById('btn-mute-toggle')?.addEventListener('click', () => {
      this.state.muted = !this.state.muted;
      audioEngine.setMuted(this.state.muted);
      saveGameState(this.state);
      this.renderLobbyAll();
    });

    // 手动刷新雷达
    document.getElementById('btn-refresh-orders')?.addEventListener('click', () => {
      audioEngine.playOrderPing();
      this.refillOrders(true);
      this.renderLobbyAll();
      this.ui.toast('📡 已重新扫描全城最新顺风车热单！', 'info');
    });

    // 休息切换时段（体验不同昼夜车流与溢价！）
    document.getElementById('btn-skip-period')?.addEventListener('click', () => {
      this.state.periodIndex = (this.state.periodIndex + 1) % TIME_PERIODS.length;
      if (this.state.periodIndex === 0) this.state.day += 1;
      this.state.tripsInPeriod = 0;
      saveGameState(this.state);
      this.refillOrders(true);
      this.renderLobbyAll();
      const p = TIME_PERIODS[this.state.periodIndex];
      this.ui.toast(`🕒 已切换至【${p.name}】，车流与溢价已刷新！`, 'good');
    });

    // 快捷修车
    document.getElementById('btn-quick-repair')?.addEventListener('click', () => {
      this.handleRepairCar();
    });

    // 驾驶中暂停
    document.getElementById('btn-drive-pause')?.addEventListener('click', () => {
      this.driving.setPaused(true);
      this.ui.showPauseModal(
        () => this.driving.setPaused(false),
        () => this.driving.abortTrip()
      );
    });

    // 操控模式切换
    document.getElementById('btn-toggle-control')?.addEventListener('click', () => {
      this.state.controlMode = this.state.controlMode === 'wheel' ? 'buttons' : 'wheel';
      saveGameState(this.state);
      this.renderLobbyAll();
      this.ui.toast(
        this.state.controlMode === 'wheel' ? '已切换为：拟真手搓大方向盘' : '已切换为：左右按钮转向',
        'info'
      );
    });

    // 默认 3D 驾驶视角偏好切换
    document.getElementById('btn-toggle-camera-pref')?.addEventListener('click', () => {
      this.state.cameraMode = this.state.cameraMode === 'cockpit' ? 'chase' : 'cockpit';
      saveGameState(this.state);
      this.renderLobbyAll();
      this.ui.toast(
        this.state.cameraMode === 'cockpit' ? '默认视角：第一人称车内驾驶舱' : '默认视角：第三人称车外追尾',
        'info'
      );
    });

    // 减震开关
    document.getElementById('btn-toggle-shake')?.addEventListener('click', () => {
      this.state.reducedShake = !this.state.reducedShake;
      saveGameState(this.state);
      this.renderLobbyAll();
    });

    // 重置存档
    document.getElementById('btn-reset-save')?.addEventListener('click', () => {
      this.ui.openModal(`
        <div class="modal-badge">⚠️ 危险操作</div>
        <h3 class="modal-title">确定清空职业生涯存档？</h3>
        <p class="modal-desc">所有金币、车辆、改装件与五星好评记录将被重置，回到开局的五菱宏光。</p>
        <div class="modal-btn-row">
          <button id="btn-reset-cancel" class="btn-secondary-sm" style="padding:12px;">先不删</button>
          <button id="btn-reset-confirm" class="btn-danger-sm" style="padding:12px;">确认重置</button>
        </div>
      `);
      document.getElementById('btn-reset-cancel')!.onclick = () => this.ui.closeModal();
      document.getElementById('btn-reset-confirm')!.onclick = () => {
        this.state = resetGameState();
        this.selectedZone = 'all';
        this.refillOrders(true);
        this.ui.closeModal();
        this.renderLobbyAll();
        this.ui.toast('存档已重置，重新踏上车神之路！', 'warn');
      };
    });
  }

  private enterLobby(): void {
    this.ui.showScreen('lobby');
    this.refillOrders(false);
    this.renderLobbyAll();
    this.startOrderPolling();
  }

  private startOrderPolling(): void {
    this.stopOrderPolling();
    this.orderTickTimer = window.setInterval(() => {
      if (this.isGrabbing) return;
      const now = Date.now();
      const beforeCount = this.orders.length;
      this.orders = this.orders.filter((o) => o.expiresAt > now);
      if (this.orders.length < 4) {
        this.refillOrders(false);
        if (this.orders.length > beforeCount) {
          // 静默补单
        }
      }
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
    // 爆单/高价单靠前展示更有吸引力
    this.orders.sort((a, b) => b.estimatedFare - a.estimatedFare);
  }

  private handleGrabOrder(orderId: string): void {
    if (this.isGrabbing) return;
    if (this.state.licensePoints <= 0) {
      this.openLicenseSchool();
      return;
    }

    const order = this.orders.find((o) => o.id === orderId);
    if (!order) {
      this.ui.toast('该订单刚刚过期，换一单试试！', 'warn');
      this.refillOrders(false);
      this.renderLobbyAll();
      return;
    }

    this.isGrabbing = true;
    audioEngine.unlock();
    audioEngine.playOrderPing();
    const chancePct = Math.round(computeGrabChance(this.state, order) * 100);
    this.ui.showGrabbingModal(order, chancePct);

    window.setTimeout(() => {
      this.isGrabbing = false;
      const result = attemptGrabOrder(this.state, order);
      // 无论成功失败都从抢单池移除此单
      this.orders = this.orders.filter((o) => o.id !== orderId);

      if (result.success) {
        audioEngine.playGrabSuccess();
        this.ui.closeModal();
        this.stopOrderPolling();
        this.ui.showScreen('driving');
        this.driving.startTrip(this.state, order);
      } else {
        audioEngine.playGrabFail();
        this.ui.closeModal();
        this.ui.toast(`😢 ${result.reason}`, 'warn');
        this.refillOrders(false);
        this.renderLobbyAll();
      }
    }, 760);
  }

  private handleUpgradeCar(slotId: UpgradeSlotId): void {
    const upg = this.state.carUpgrades[this.state.currentCarId];
    const cost = getUpgradeCost(slotId, upg[slotId]);
    if (cost <= 0 || this.state.money < cost) {
      this.ui.toast('现金不足，快去跑两单顺风车吧！', 'warn');
      return;
    }
    this.state.money -= cost;
    upg[slotId] += 1;
    // 若升级防撞杠，同步增加当前车体耐久
    if (slotId === 'bumper') {
      const stats = getEffectiveCarStats(this.state.currentCarId, upg);
      this.state.carDurability[this.state.currentCarId] = Math.min(
        stats.maxDurability,
        (this.state.carDurability[this.state.currentCarId] ?? stats.maxDurability) + 18
      );
    }
    saveGameState(this.state);
    audioEngine.playCashRegister();
    this.ui.toast('🔧 改装成功！驾驶手感和性能已大幅提升！', 'good');
    this.renderLobbyAll();
  }

  private handleBuyOrEquipCar(carId: string): void {
    const car = CAR_MAP[carId];
    if (!car) return;

    if (this.state.ownedCars.includes(carId)) {
      this.state.currentCarId = carId;
      saveGameState(this.state);
      audioEngine.playGrabSuccess();
      this.ui.toast(`🚗 已切换座驾为【${car.name}】！`, 'good');
      this.renderLobbyAll();
      return;
    }

    if (this.state.rating < car.unlockRating) {
      this.ui.toast(`口碑评分需达到 ${car.unlockRating.toFixed(1)}⭐ 才能购入此车！`, 'warn');
      return;
    }
    if (this.state.money < car.price) {
      this.ui.toast(`现金不足，还差 ¥${car.price - this.state.money}！`, 'warn');
      return;
    }

    this.state.money -= car.price;
    this.state.ownedCars.push(carId);
    this.state.currentCarId = carId;
    this.state.carUpgrades[carId] = createDefaultUpgrades();
    this.state.carDurability[carId] = car.maxDurability;
    if (this.state.ownedCars.length >= 2 && !this.state.achievements.includes('new_car_owner')) {
      this.state.achievements.push('new_car_owner');
    }
    if (carId === 'neon_gt' && !this.state.achievements.includes('supercar_legend')) {
      this.state.achievements.push('supercar_legend');
    }

    saveGameState(this.state);
    audioEngine.playCashRegister();
    this.ui.toast(`🎉 喜提新车【${car.name}】！快去跑单惊艳全场！`, 'good');
    this.renderLobbyAll();
  }

  private handleBuyGear(gearId: GearId): void {
    const gear = GEAR_MAP[gearId];
    if (!gear || this.state.ownedGears.includes(gearId)) return;
    if (this.state.money < gear.price) {
      this.ui.toast('现金不足，攒够钱再来配置神装！', 'warn');
      return;
    }
    this.state.money -= gear.price;
    this.state.ownedGears.push(gearId);
    saveGameState(this.state);
    audioEngine.playCashRegister();
    this.ui.toast(`🎒 已装上【${gear.name}】！`, 'good');
    this.renderLobbyAll();
  }

  private handleRepairCar(): void {
    const cost = getRepairCost(this.state);
    if (cost <= 0) return;
    if (this.state.money < cost) {
      this.ui.toast(`修车费不足（需 ¥${cost}），先稳健跑一单攒修车费吧！`, 'warn');
      return;
    }
    const stats = getEffectiveCarStats(this.state.currentCarId, this.state.carUpgrades[this.state.currentCarId]);
    this.state.money -= cost;
    this.state.carDurability[this.state.currentCarId] = stats.maxDurability;
    saveGameState(this.state);
    audioEngine.playCashRegister();
    this.ui.toast('🔧 爱车已修复如新，耐久度 100%！', 'good');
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
      this.ui.toast('🪪 满分学习通过！驾照已恢复 12 分，安全驾驶哦！', 'good');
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
