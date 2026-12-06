import {
  computeGrabChance,
  getRepairCost,
  getUnlockedZones,
  getUpgradeCost,
} from '../core/economy';
import { ACHIEVEMENTS } from '../core/saveSystem';
import {
  CAR_MAP,
  CARS,
  GEARS,
  getDriverRank,
  getEffectiveCarStats,
  UPGRADES,
} from '../data/cars';
import { MAP_ZONE_MAP, MAP_ZONES, TIME_PERIODS } from '../data/maps';
import type {
  CarpoolOffer,
  DrivingHudState,
  GearId,
  MapZoneId,
  RideOrder,
  RoadEvent,
  RoadEventOption,
  SaveState,
  TripSummary,
  UpgradeSlotId,
} from '../types';

export interface UIHandlers {
  onGrabOrder: (orderId: string) => void;
  onSelectZoneFilter: (zoneId: MapZoneId | 'all') => void;
  onUpgradeCar: (slotId: UpgradeSlotId) => void;
  onBuyOrEquipCar: (carId: string) => void;
  onPreviewCar: (carId: string) => void;
  onBuyGear: (gearId: GearId) => void;
  onRepairCar: () => void;
  onOpenLicenseSchool: () => void;
}

/**
 * 极简硬核游戏 UI 管理器（彻底摒弃冗余 APP 卡片与文字，一切服务 3D 实景驾驶体验）
 */
export class UIManager {
  private toastRoot: HTMLElement;
  private modalBackdrop: HTMLElement;
  private modalCard: HTMLElement;
  private handlers: UIHandlers;

  constructor(handlers: UIHandlers) {
    this.handlers = handlers;
    this.toastRoot = document.getElementById('toast-container')!;
    this.modalBackdrop = document.getElementById('modal-backdrop')!;
    this.modalCard = document.getElementById('modal-card')!;
  }

  public showScreen(screen: 'splash' | 'lobby' | 'driving'): void {
    document.querySelectorAll('.overlay-layer').forEach((el) => el.classList.remove('is-active'));
    document.getElementById(`screen-${screen}`)?.classList.add('is-active');
    document.body.classList.toggle('in-driving', screen === 'driving');
  }

  public toast(text: string, tone: 'info' | 'good' | 'warn' | 'danger' = 'info'): void {
    // 同屏永远只留 1 条干脆精炼的游戏提示，不叠罗汉遮挡画面
    this.toastRoot.innerHTML = '';
    const item = document.createElement('div');
    item.className = `toast-item tone-${tone}`;
    item.textContent = text;
    this.toastRoot.appendChild(item);

    window.setTimeout(() => {
      if (item.parentElement) item.remove();
    }, 2200);
  }

  public renderLobbyHeaderAndStatus(state: SaveState, selectedZone: MapZoneId | 'all'): void {
    const rank = getDriverRank(state.completedTrips, state.rating);
    const period = TIME_PERIODS[state.periodIndex % TIME_PERIODS.length];
    const carStats = getEffectiveCarStats(state.currentCarId, state.carUpgrades[state.currentCarId]);
    const dur = state.carDurability[state.currentCarId] ?? carStats.maxDurability;
    const repairCost = getRepairCost(state);

    this.setText('btn-skip-period', `${period.name} ${period.fareMultiplier.toFixed(1)}x`);
    this.setText('ui-money', state.money.toLocaleString('zh-CN'));
    this.setText('ui-rating', state.rating.toFixed(2));
    this.setText('ui-license', `${state.licensePoints}分`);
    this.setText('btn-mute-toggle', state.muted ? '🔇' : '🔊');

    this.setText('ui-car-title', carStats.car.name);
    this.setText('ui-rank-title', `${rank.badge} ${rank.title}`);
    this.setText('ui-durability-text', `${dur}/${carStats.maxDurability}`);

    const repairBtn = document.getElementById('btn-quick-repair') as HTMLButtonElement | null;
    if (repairBtn) {
      if (repairCost > 0) {
        repairBtn.classList.remove('hidden');
        repairBtn.textContent = `🔧 修车 ¥${repairCost}`;
      } else {
        repairBtn.classList.add('hidden');
      }
    }

    // 驾照归零提醒按钮
    const banner = document.getElementById('ui-banner-slot')!;
    banner.innerHTML = '';
    if (state.licensePoints <= 0) {
      const btn = document.createElement('button');
      btn.className = 'g-btn is-fire';
      btn.textContent = '🪪 驾照 0 分 · 立即考交规复活';
      btn.onclick = () => this.handlers.onOpenLicenseSchool();
      banner.appendChild(btn);
    }

    // 精简区域筛选条
    const zoneStrip = document.getElementById('ui-zone-strip')!;
    const unlocked = new Set(getUnlockedZones(state.completedTrips).map((z) => z.id));
    zoneStrip.innerHTML = '';

    const allBtn = document.createElement('button');
    allBtn.className = `zone-pill ${selectedZone === 'all' ? 'is-active' : ''}`;
    allBtn.textContent = '全城';
    allBtn.onclick = () => this.handlers.onSelectZoneFilter('all');
    zoneStrip.appendChild(allBtn);

    for (const z of MAP_ZONES) {
      const open = unlocked.has(z.id);
      const btn = document.createElement('button');
      btn.className = `zone-pill ${selectedZone === z.id ? 'is-active' : ''} ${open ? '' : 'is-locked'}`;
      btn.textContent = open ? z.shortName : `🔒${z.shortName}`;
      btn.onclick = () => {
        if (!open) {
          this.toast(`完成 ${z.unlockTrips} 单解锁【${z.shortName}】`, 'warn');
          return;
        }
        this.handlers.onSelectZoneFilter(z.id);
      };
      zoneStrip.appendChild(btn);
    }
  }

  /** 极简派单列表（无长篇文字，任务与价格一眼清晰！） */
  public renderOrderPool(state: SaveState, orders: RideOrder[], nowMs: number): void {
    const list = document.getElementById('ui-order-list')!;
    const hasHeatmap = state.ownedGears.includes('heatmap_nav');
    list.innerHTML = '';

    for (const ord of orders) {
      const zone = MAP_ZONE_MAP[ord.zoneId];
      const chancePct = Math.round(computeGrabChance(state, ord) * 100);
      const totalLife = Math.max(1000, ord.expiresAt - ord.createdAt);
      const remPct = Math.max(0, Math.min(100, ((ord.expiresAt - nowMs) / totalLife) * 100));

      const row = document.createElement('div');
      row.className = `g-row ${ord.competitionHeat === 3 ? 'is-hot' : ''}`;
      row.innerHTML = `
        <div class="ttl-line" style="width:${remPct}%"></div>
        <div class="g-row-flex">
          <div style="min-width:0;">
            <div class="g-title">${ord.passenger.avatar} ${ord.pickupName} → ${ord.dropoffName}</div>
            <div class="g-sub">
              ${zone.shortName} · 胜率 <strong class="text-gold">${chancePct}%</strong>
              ${hasHeatmap ? `· ${ord.passenger.traitLabel.slice(0, 6)}` : ''}
            </div>
          </div>
          <div style="display:flex;align-items:center;gap:8px;flex-shrink:0;">
            <div class="g-fare">¥${ord.estimatedFare}</div>
            <button class="g-btn ${ord.competitionHeat === 3 ? 'is-fire' : ''}" data-grab="${ord.id}">
              ${ord.competitionHeat === 3 ? '抢爆单' : '抢单'}
            </button>
          </div>
        </div>
      `;
      const btn = row.querySelector('[data-grab]') as HTMLButtonElement;
      btn.disabled = state.licensePoints <= 0;
      btn.onclick = () => this.handlers.onGrabOrder(ord.id);
      list.appendChild(row);
    }
  }

  public renderGarage(state: SaveState): void {
    const curCar = CAR_MAP[state.currentCarId];
    const curUpg = state.carUpgrades[state.currentCarId];
    this.setText('ui-garage-car-name', curCar.name);

    const upgList = document.getElementById('ui-upgrade-list')!;
    upgList.innerHTML = '';
    for (const def of UPGRADES) {
      const lv = curUpg[def.id];
      const isMax = lv >= def.maxLevel;
      const cost = getUpgradeCost(def.id, lv);
      const row = document.createElement('div');
      row.className = 'g-row';
      const pips = Array.from({ length: def.maxLevel }, (_, i) => `<div class="pip ${i < lv ? 'is-on' : ''}"></div>`).join('');
      row.innerHTML = `
        <div class="g-row-flex">
          <div>
            <div class="g-title">${def.icon} ${def.name} <span class="text-cyan">Lv.${lv}</span></div>
          </div>
          <button class="g-btn ${isMax ? 'is-sub' : ''}" ${isMax || state.money < cost ? 'disabled' : ''}>
            ${isMax ? '满级' : `¥${cost}`}
          </button>
        </div>
        <div class="pip-bar">${pips}</div>
      `;
      const btn = row.querySelector('button')!;
      if (!isMax) btn.onclick = () => this.handlers.onUpgradeCar(def.id);
      upgList.appendChild(row);
    }

    const shop = document.getElementById('ui-car-shop-list')!;
    shop.innerHTML = '';
    for (const car of CARS) {
      const owned = state.ownedCars.includes(car.id);
      const equipped = state.currentCarId === car.id;
      const meetsRating = state.rating >= car.unlockRating;

      let btnTxt = '驾驶';
      let btnCls = 'is-cyan';
      let disabled = false;
      if (equipped) {
        btnTxt = '驾驶中';
        btnCls = 'is-sub';
        disabled = true;
      } else if (!owned) {
        if (!meetsRating) {
          btnTxt = `需${car.unlockRating.toFixed(1)}⭐`;
          btnCls = 'is-sub';
          disabled = true;
        } else {
          btnTxt = `¥${car.price.toLocaleString('zh-CN')}`;
          btnCls = '';
          disabled = state.money < car.price;
        }
      }

      const row = document.createElement('div');
      row.className = `g-row ${equipped ? 'is-equipped' : ''}`;
      row.innerHTML = `
        <div class="g-row-flex">
          <div style="cursor:pointer;">
            <div class="g-title">${car.name}</div>
            <div class="g-sub">极速 ${car.maxSpeed} · 舒适 ${car.comfort} · 抢单 +${Math.round(car.grabBonus * 100)}%</div>
          </div>
          <button class="g-btn ${btnCls}" ${disabled ? 'disabled' : ''}>${btnTxt}</button>
        </div>
      `;
      // 点击车辆行即可在左侧 3D 展厅实时预览这辆车的 3D 外观！
      row.firstElementChild!.firstElementChild!.addEventListener('click', () => {
        this.handlers.onPreviewCar(car.id);
      });
      const btn = row.querySelector('button')!;
      if (!disabled) btn.onclick = () => this.handlers.onBuyOrEquipCar(car.id);
      shop.appendChild(row);
    }
  }

  public renderGears(state: SaveState): void {
    const list = document.getElementById('ui-gear-list')!;
    list.innerHTML = '';
    for (const g of GEARS) {
      const owned = state.ownedGears.includes(g.id);
      const row = document.createElement('div');
      row.className = 'g-row';
      row.innerHTML = `
        <div class="g-row-flex">
          <div style="min-width:0;">
            <div class="g-title">${g.icon} ${g.name}</div>
            <div class="g-sub">${g.summary}</div>
          </div>
          <button class="g-btn ${owned ? 'is-sub' : ''}" ${owned || state.money < g.price ? 'disabled' : ''}>
            ${owned ? '已装' : `¥${g.price}`}
          </button>
        </div>
      `;
      const btn = row.querySelector('button')!;
      if (!owned) btn.onclick = () => this.handlers.onBuyGear(g.id);
      list.appendChild(row);
    }
  }

  public renderProfile(state: SaveState): void {
    const rank = getDriverRank(state.completedTrips, state.rating);
    this.setText('ui-profile-rank', `${rank.badge} ${rank.title}`);
    document.getElementById('ui-career-grid')!.innerHTML = `
      <div class="stat-mini-box"><span>完单</span><strong>${state.completedTrips}</strong></div>
      <div class="stat-mini-box"><span>净赚</span><strong class="text-green">¥${state.lifetimeEarnings}</strong></div>
      <div class="stat-mini-box"><span>车库</span><strong class="text-gold">${state.ownedCars.length}/${CARS.length}</strong></div>
      <div class="stat-mini-box"><span>成就</span><strong class="text-cyan">${state.achievements.length}/${ACHIEVEMENTS.length}</strong></div>
    `;

    const revList = document.getElementById('ui-review-list')!;
    revList.innerHTML =
      state.reviews.length === 0
        ? `<div class="g-row"><div class="g-sub">暂无评价</div></div>`
        : state.reviews
            .slice(0, 6)
            .map(
              (r) => `
          <div class="g-row">
            <div class="g-row-flex">
              <span class="g-title">${r.passengerAvatar} ${r.passengerName}</span>
              <span class="text-gold">${'★'.repeat(r.stars)}</span>
            </div>
            <div class="g-sub">${r.comment}</div>
          </div>
        `
            )
            .join('');

    this.setText('btn-toggle-control', state.controlMode === 'wheel' ? '方向盘' : '按钮');
    this.setText('btn-toggle-camera-pref', state.cameraMode === 'cockpit' ? '车内' : '车外');
    this.setText('btn-toggle-shake', state.reducedShake ? '开' : '关');
  }

  /** 更新极简硬核横屏驾驶 HUD */
  public updateDrivingHud(hud: DrivingHudState, controlMode: 'wheel' | 'buttons'): void {
    const ctrl = document.getElementById('drive-controls')!;
    ctrl.classList.toggle('mode-wheel', controlMode === 'wheel');
    ctrl.classList.toggle('mode-buttons', controlMode === 'buttons');

    const wheelSvg = document.getElementById('ctrl-wheel-svg');
    if (wheelSvg) {
      const deg = (hud.steerAngleRad * 180) / Math.PI * 0.95;
      wheelSvg.style.transform = `rotate(${deg.toFixed(1)}deg)`;
    }

    this.setText('btn-camera-switch', hud.cameraMode === 'cockpit' ? '🎥 车内' : '🎥 车外');
    document.getElementById('ctrl-wipers')?.classList.toggle('is-on', hud.wipersOn);
    document.getElementById('ctrl-horn')?.classList.toggle('is-pressed', hud.hornActive);

    document.querySelectorAll('.gear-btn').forEach((btn) => {
      btn.classList.toggle('is-active', (btn as HTMLElement).dataset.gear === hud.gear);
    });

    // 车门开锁/落锁按钮状态
    const lockBtn = document.getElementById('ctrl-door-lock');
    if (lockBtn) {
      const needUnlock = hud.boardingStatus === 'need_unlock';
      const needLock = hud.boardingStatus === 'need_lock_hint';
      lockBtn.classList.toggle('is-locked', hud.doorsLocked);
      lockBtn.classList.toggle('is-unlocked', !hud.doorsLocked);
      lockBtn.classList.toggle('is-attention', needUnlock || needLock);
      this.setText('ctrl-lock-ico', hud.doorOpen ? '🚪' : hud.doorsLocked ? '🔒' : '🔓');
      this.setText('ctrl-lock-txt', needUnlock ? '开门' : needLock ? '锁门' : hud.doorsLocked ? '已锁' : '解锁');
    }

    // 清晰转向导航箭头与文字
    const arrowMap = { straight: '⬆', left: '↰', right: '↱', arrive: '📍', uturn: '↺' };
    this.setText('hud-nav-arrow', arrowMap[hud.navTurnType]);
    this.setText('hud-nav-text', hud.navText);
    this.setText('hud-target-label', hud.targetLabel);

    const timerEl = document.getElementById('hud-timer')!;
    timerEl.textContent = hud.timeRemaining >= 0 ? `${hud.timeRemaining}s` : `超时`;
    timerEl.classList.toggle('is-urgent', hud.timeRemaining <= 10);

    // 路口红绿灯极简胶囊
    const lightEl = document.getElementById('hud-light-pill')!;
    if (hud.trafficLightWarning) {
      const st = hud.trafficLightWarning.state;
      lightEl.textContent = st === 'red' ? '🔴 红灯停' : st === 'yellow' ? '🟡 黄灯' : '🟢 绿灯';
      lightEl.className = `light-pill ${st === 'red' ? 'is-red' : st === 'green' ? 'is-green' : ''}`;
    } else {
      lightEl.className = 'light-pill hidden';
    }

    // 停靠/解锁胶囊
    const boardEl = document.getElementById('hud-boarding-banner')!;
    if (hud.boardingPrompt) {
      boardEl.textContent = hud.boardingPrompt;
      boardEl.classList.remove('hidden');
    } else {
      boardEl.classList.add('hidden');
    }

    // 小地图下方限速与区域
    this.setText('hud-speed-limit', `${hud.speedLimitKmh}`);
    this.setText('hud-zone-weather', hud.zoneName);

    // 时速表 & 氮气
    this.setText('hud-speed-val', `${hud.speedKmh}`);
    document.getElementById('hud-speed-box')?.classList.toggle('is-speeding', hud.isSpeeding);
    this.setText('hud-nitro-txt', `${hud.nitroCharge}%`);

    // 极细满意/耐久槽
    const cf = document.getElementById('hud-comfort-fill');
    if (cf) cf.style.width = `${hud.comfort}%`;
    const df = document.getElementById('hud-durability-fill');
    if (df) df.style.width = `${Math.round((hud.durability / Math.max(1, hud.maxDurability)) * 100)}%`;

    const fineEl = document.getElementById('hud-fines-live')!;
    if (hud.totalFinesThisTrip > 0) {
      fineEl.textContent = `罚赔 -¥${hud.totalFinesThisTrip}`;
      fineEl.classList.remove('hidden');
    } else {
      fineEl.classList.add('hidden');
    }
  }

  public showGrabbingModal(order: RideOrder, chancePct: number): void {
    this.openModal(`
      <div class="modal-badge">抢单中</div>
      <h3 class="modal-title">${order.pickupName} → ${order.dropoffName}</h3>
      <p class="modal-desc">车费 <strong class="text-green">¥${order.estimatedFare}</strong> · 胜率 <strong class="text-gold">${chancePct}%</strong></p>
      <div class="grab-progress"><div class="grab-progress-inner"></div></div>
    `);
  }

  public showRoadEventModal(event: RoadEvent, state: SaveState, onSelect: (opt: RoadEventOption) => void): void {
    const visible = event.options.filter((o) => !o.requiredGear || state.ownedGears.includes(o.requiredGear));
    this.openModal(`
      <div class="modal-badge">${event.badge}</div>
      <h3 class="modal-title">${event.icon} ${event.title}</h3>
      <p class="modal-desc">${event.description}</p>
      <div class="event-options" id="event-opt-wrap"></div>
    `);
    const wrap = document.getElementById('event-opt-wrap')!;
    for (const opt of visible) {
      const btn = document.createElement('button');
      btn.className = `event-opt-btn ${opt.requiredGear ? 'is-gear-special' : ''}`;
      btn.innerHTML = `<div class="opt-main">${opt.label}</div>${opt.sublabel ? `<div class="opt-sub">${opt.sublabel}</div>` : ''}`;
      btn.onclick = () => {
        this.openModal(`
          <div class="modal-badge">结果</div>
          <h3 class="modal-title">${event.icon} ${event.title}</h3>
          <p class="modal-desc">${opt.outcome.text}</p>
          <button id="btn-event-ok" class="btn-full">继续驾驶</button>
        `);
        document.getElementById('btn-event-ok')!.onclick = () => {
          this.closeModal();
          onSelect(opt);
        };
      };
      wrap.appendChild(btn);
    }
  }

  public showCarpoolModal(offer: CarpoolOffer, onDecision: (accept: boolean) => void): void {
    this.openModal(`
      <div class="modal-badge">顺路拼单</div>
      <h3 class="modal-title">${offer.passenger.avatar} ${offer.passenger.name} · +¥${offer.bonusFare}</h3>
      <p class="modal-desc">顺路拼车前往 ${offer.dropoffName}，是否接单？</p>
      <div class="modal-btn-row">
        <button id="btn-cp-no" class="g-btn is-sub" style="padding:11px;">拒绝</button>
        <button id="btn-cp-yes" class="g-btn" style="padding:11px;">接单 +¥${offer.bonusFare}</button>
      </div>
    `);
    document.getElementById('btn-cp-no')!.onclick = () => { this.closeModal(); onDecision(false); };
    document.getElementById('btn-cp-yes')!.onclick = () => { this.closeModal(); onDecision(true); };
  }

  public showTripSummaryModal(summary: TripSummary, newAchievements: string[], onClose: () => void): void {
    const fineRows = summary.penalties
      .map((p) => `<div class="receipt-row text-red"><span>${p.label}</span><span>-¥${p.fine}</span></div>`)
      .join('');
    this.openModal(`
      <div class="modal-badge">${summary.success ? '行程结算' : '订单中断'}</div>
      <h3 class="modal-title">${summary.order.passenger.avatar} ${summary.order.passenger.name}</h3>
      <div class="stars-big text-gold">${'★'.repeat(summary.stars)}${'☆'.repeat(5 - summary.stars)}</div>
      <div class="review-quote">“${summary.reviewComment}”</div>
      <div class="receipt-box">
        <div class="receipt-row"><span>车费与溢价</span><span>+¥${summary.baseFare + summary.surgeBonus}</span></div>
        ${summary.carpoolCompleted ? `<div class="receipt-row text-cyan"><span>顺路拼单</span><span>+¥${summary.carpoolBonus}</span></div>` : ''}
        ${summary.tipAmount > 0 ? `<div class="receipt-row text-green"><span>小费/奖励</span><span>+¥${summary.tipAmount}</span></div>` : ''}
        ${summary.eventMoneyDelta !== 0 ? `<div class="receipt-row"><span>路上奇遇</span><span>${summary.eventMoneyDelta > 0 ? '+' : ''}¥${summary.eventMoneyDelta}</span></div>` : ''}
        <div class="receipt-row"><span>油电费</span><span>-¥${summary.fuelCost}</span></div>
        ${fineRows}
        <div class="receipt-row is-total">
          <span>净收益</span>
          <span class="${summary.netProfit >= 0 ? 'text-green' : 'text-red'}">${summary.netProfit >= 0 ? '+' : ''}¥${summary.netProfit}</span>
        </div>
      </div>
      <button id="btn-summary-ok" class="btn-full">继续接单</button>
    `);
    document.getElementById('btn-summary-ok')!.onclick = () => { this.closeModal(); onClose(); };
  }

  public showPauseModal(onResume: () => void, onAbort: () => void): void {
    this.openModal(`
      <div class="modal-badge">暂停</div>
      <h3 class="modal-title">靠边停车休息</h3>
      <p class="modal-desc">中途放弃订单将扣除评价并无法获得车费。</p>
      <div class="modal-btn-row">
        <button id="btn-p-abort" class="g-btn is-fire" style="padding:11px;">放弃订单</button>
        <button id="btn-p-res" class="g-btn" style="padding:11px;">继续驾驶</button>
      </div>
    `);
    document.getElementById('btn-p-res')!.onclick = () => { this.closeModal(); onResume(); };
    document.getElementById('btn-p-abort')!.onclick = () => { this.closeModal(); onAbort(); };
  }

  public showLicenseSchoolModal(
    quiz: { question: string; options: string[]; correctIndex: number; explanation: string },
    tuition: number,
    onPassed: () => void
  ): void {
    this.openModal(`
      <div class="modal-badge">满分学习复活</div>
      <h3 class="modal-title">交规考题</h3>
      <p class="modal-desc">${quiz.question}</p>
      <div class="event-options" id="quiz-opt-wrap"></div>
    `);
    const wrap = document.getElementById('quiz-opt-wrap')!;
    quiz.options.forEach((opt, idx) => {
      const btn = document.createElement('button');
      btn.className = 'event-opt-btn';
      btn.innerHTML = `<div class="opt-main">${String.fromCharCode(65 + idx)}. ${opt}</div>`;
      btn.onclick = () => {
        if (idx === quiz.correctIndex) {
          this.closeModal();
          onPassed();
        } else {
          this.toast('答错了，再选一次', 'danger');
        }
      };
      wrap.appendChild(btn);
    });
  }

  public openModal(html: string): void {
    this.modalCard.innerHTML = html;
    this.modalBackdrop.classList.remove('hidden');
  }

  public closeModal(): void {
    this.modalBackdrop.classList.add('hidden');
    this.modalCard.innerHTML = '';
  }

  private setText(id: string, text: string): void {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  }
}
