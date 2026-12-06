import {
  computeGrabChance,
  getRepairCost,
  getUnlockedZones,
  getUpgradeCost,
} from '../core/economy';
import { ACHIEVEMENTS } from '../core/saveSystem';
import { getTrafficProfile } from '../core/trafficModel';
import {
  CAR_MAP,
  CARS,
  GEARS,
  getDriverRank,
  getEffectiveCarStats,
  UPGRADES,
} from '../data/cars';
import { MAP_ZONE_MAP, MAP_ZONES, TIME_PERIODS, WEATHER_LABELS } from '../data/maps';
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
  onBuyGear: (gearId: GearId) => void;
  onRepairCar: () => void;
  onOpenLicenseSchool: () => void;
}

/**
 * 统一界面渲染与弹窗管理器（事件驱动更新，不每帧轮询重绘大厅 DOM）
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
    document.querySelectorAll('.screen').forEach((el) => el.classList.remove('is-active'));
    document.getElementById(`screen-${screen}`)?.classList.add('is-active');
    document.body.classList.toggle('in-driving', screen === 'driving');
  }

  public toast(text: string, tone: 'info' | 'good' | 'warn' | 'danger' = 'info'): void {
    const inDriving = document.body.classList.contains('in-driving');
    const maxToasts = inDriving ? 1 : 3;
    while (this.toastRoot.children.length >= maxToasts) {
      this.toastRoot.firstChild?.remove();
    }

    const item = document.createElement('div');
    item.className = `toast-item tone-${tone}`;
    item.textContent = text;
    this.toastRoot.appendChild(item);

    window.setTimeout(() => {
      item.style.opacity = '0';
      item.style.transform = 'translateY(-6px)';
      item.style.transition = 'opacity 0.2s ease, transform 0.2s ease';
      window.setTimeout(() => item.remove(), 220);
    }, inDriving ? 2200 : 3000);
  }

  /** 渲染大厅顶部状态条、横幅、车况与各区域筛选条 */
  public renderLobbyHeaderAndStatus(state: SaveState, selectedZone: MapZoneId | 'all'): void {
    const rank = getDriverRank(state.completedTrips, state.rating);
    const period = TIME_PERIODS[state.periodIndex % TIME_PERIODS.length];
    const carStats = getEffectiveCarStats(state.currentCarId, state.carUpgrades[state.currentCarId]);
    const dur = state.carDurability[state.currentCarId] ?? carStats.maxDurability;
    const durPct = Math.round((dur / carStats.maxDurability) * 100);
    const repairCost = getRepairCost(state);
    const trafficSample = getTrafficProfile(selectedZone === 'all' ? 'cbd' : selectedZone, period.id);

    this.setText('ui-rank-badge', rank.badge);
    this.setText('ui-rank-title', rank.title);
    this.setText('ui-day-label', `第 ${state.day} 天`);
    this.setText('ui-period-pill', `${period.name} ${period.fareMultiplier.toFixed(1)}x`);
    this.setText('ui-money', state.money.toLocaleString('zh-CN'));
    this.setText('ui-rating', `⭐ ${state.rating.toFixed(2)}`);
    this.setText('ui-license', `${state.licensePoints} / 12 分`);
    this.setText('ui-car-mini', carStats.car.name.slice(0, 6));
    this.setText('btn-mute-toggle', state.muted ? '🔇' : '🔊');

    // 时段与车况卡
    this.setText('ui-period-name', `${period.name} (${period.clockRange})`);
    this.setText('ui-period-tip', period.tip);
    const congBadge = document.getElementById('ui-congestion-badge');
    if (congBadge) {
      congBadge.textContent = trafficSample.congestionLabel;
      congBadge.style.color = trafficSample.congestionColor;
    }

    this.setText('ui-durability-text', `${dur}/${carStats.maxDurability}`);
    const durFill = document.getElementById('ui-durability-fill');
    if (durFill) {
      durFill.style.width = `${durPct}%`;
      durFill.style.background = durPct < 40 ? '#ef4444' : durPct < 75 ? '#f59e0b' : 'linear-gradient(90deg, #38bdf8, #22c55e)';
    }

    const repairBtn = document.getElementById('btn-quick-repair') as HTMLButtonElement | null;
    if (repairBtn) {
      if (repairCost > 0) {
        repairBtn.classList.remove('hidden');
        repairBtn.textContent = `🔧 修车 ¥${repairCost}`;
      } else {
        repairBtn.classList.add('hidden');
      }
    }

    // 顶部警示 / 热度横幅
    const bannerSlot = document.getElementById('ui-banner-slot')!;
    bannerSlot.innerHTML = '';
    if (state.licensePoints <= 0) {
      const div = document.createElement('div');
      div.className = 'alert-banner banner-danger';
      div.innerHTML = `<span>🚨 驾照已扣满 12 分被暂扣，暂不可接单！</span>`;
      const btn = document.createElement('button');
      btn.className = 'btn-primary';
      btn.style.padding = '6px 10px';
      btn.style.fontSize = '12px';
      btn.textContent = '📚 满分学习消分';
      btn.onclick = () => this.handlers.onOpenLicenseSchool();
      div.appendChild(btn);
      bannerSlot.appendChild(div);
    } else if (state.viralBoostTrips > 0) {
      const div = document.createElement('div');
      div.className = 'alert-banner banner-viral';
      div.innerHTML = `<span>🔥 网红带货热度生效中！抢单胜率 +14%，小费 1.5x（剩余 ${state.viralBoostTrips} 单）</span>`;
      bannerSlot.appendChild(div);
    }

    // 渲染五大地图筛选条
    const zoneStrip = document.getElementById('ui-zone-strip')!;
    const unlocked = new Set(getUnlockedZones(state.completedTrips).map((z) => z.id));
    zoneStrip.innerHTML = '';

    const allBtn = document.createElement('button');
    allBtn.className = `zone-chip ${selectedZone === 'all' ? 'is-active' : ''}`;
    allBtn.textContent = '🌐 全城随机';
    allBtn.onclick = () => this.handlers.onSelectZoneFilter('all');
    zoneStrip.appendChild(allBtn);

    for (const z of MAP_ZONES) {
      const isOpen = unlocked.has(z.id);
      const btn = document.createElement('button');
      btn.className = `zone-chip ${selectedZone === z.id ? 'is-active' : ''} ${isOpen ? '' : 'is-locked'}`;
      btn.textContent = isOpen ? `${z.icon} ${z.shortName}` : `🔒 ${z.shortName}(${z.unlockTrips}单)`;
      btn.onclick = () => {
        if (!isOpen) {
          this.toast(`累计完成 ${z.unlockTrips} 单即可解锁【${z.name}】！`, 'warn');
          return;
        }
        this.handlers.onSelectZoneFilter(z.id);
      };
      zoneStrip.appendChild(btn);
    }
  }

  /** 渲染实时抢单列表 */
  public renderOrderPool(state: SaveState, orders: RideOrder[], nowMs: number): void {
    const list = document.getElementById('ui-order-list')!;
    const hasHeatmap = state.ownedGears.includes('heatmap_nav');
    list.innerHTML = '';

    if (orders.length === 0) {
      list.innerHTML = `<div class="status-card" style="text-align:center;color:#94a3b8;">正在扫描附近顺风车热力单...</div>`;
      return;
    }

    for (const ord of orders) {
      const zone = MAP_ZONE_MAP[ord.zoneId];
      const chance = computeGrabChance(state, ord);
      const chancePct = Math.round(chance * 100);
      const totalLife = Math.max(1000, ord.expiresAt - ord.createdAt);
      const remPct = Math.max(0, Math.min(100, ((ord.expiresAt - nowMs) / totalLife) * 100));
      const remSec = Math.max(1, Math.ceil((ord.expiresAt - nowMs) / 1000));

      const card = document.createElement('article');
      card.className = `order-card ${ord.isPremium ? 'is-premium' : ''}`;

      const tagsHtml = ord.tags
        .map((t) => {
          const cls = t.includes('爆单') ? 'tag-hot' : t.includes('高打赏') ? 'tag-gold' : '';
          return `<span class="order-tag ${cls}">${t}</span>`;
        })
        .join('');

      const intelHtml = hasHeatmap
        ? `<span class="order-intel-pill">🗺️ ${ord.passenger.traitLabel}</span>`
        : `<span class="order-intel-pill" style="opacity:0.65;">性格未知 · 装备透视仪可看</span>`;

      card.innerHTML = `
        <div class="order-ttl-bar" style="width:${remPct}%"></div>
        <div class="order-top">
          <div class="order-tags">
            <span class="order-tag">${zone.icon} ${zone.shortName}</span>
            ${tagsHtml}
          </div>
          <div class="order-fare">
            <div class="order-fare-val">¥${ord.estimatedFare}</div>
            <div class="order-fare-sub">含 ${ord.surgeMultiplier.toFixed(1)}x 溢价</div>
          </div>
        </div>
        <div class="order-route">
          <div class="route-line">
            <span class="dot-pickup"></span>
            <span>接：${ord.pickupName}</span>
            <span class="route-dist">距你 ${ord.pickupDistance}m</span>
          </div>
          <div class="route-line">
            <span class="dot-dropoff"></span>
            <span>送：${ord.dropoffName}</span>
            <span class="route-dist">全程 ${(ord.tripDistance / 1000).toFixed(2)}km</span>
          </div>
        </div>
        <div class="order-passenger-row">
          <span>${ord.passenger.avatar} <strong>${ord.passenger.name}</strong> · ${ord.passenger.role}</span>
          ${intelHtml}
        </div>
        <div class="order-footer">
          <div class="chance-meta">
            抢单胜率 <span class="chance-val">${chancePct}%</span> · 推荐 ≥${ord.recommendedRating.toFixed(1)}⭐<br/>
            <span>还剩 ${remSec}s 被抢空</span>
          </div>
          <button class="btn-grab ${ord.competitionHeat === 3 ? 'is-hot' : ''}" data-grab="${ord.id}">
            ${ord.competitionHeat === 3 ? '🔥 拼手速抢单' : '⚡ 立即抢单'}
          </button>
        </div>
      `;

      const grabBtn = card.querySelector('[data-grab]') as HTMLButtonElement;
      grabBtn.disabled = state.licensePoints <= 0;
      grabBtn.onclick = () => this.handlers.onGrabOrder(ord.id);
      list.appendChild(card);
    }
  }

  /** 渲染车库改装与车行购车面板 */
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
      const canAfford = state.money >= cost;

      const card = document.createElement('div');
      card.className = 'upgrade-card';
      const pips = Array.from({ length: def.maxLevel }, (_, idx) =>
        `<div class="level-pip ${idx < lv ? 'is-filled' : ''}"></div>`
      ).join('');

      card.innerHTML = `
        <div class="upgrade-top">
          <div class="item-title-group">
            <div class="item-icon">${def.icon}</div>
            <div>
              <div class="item-name">${def.name} <span class="text-cyan">Lv.${lv}/${def.maxLevel}</span></div>
              <div class="item-desc">${def.description}</div>
            </div>
          </div>
          <button class="${isMax ? 'btn-secondary-sm' : 'btn-primary'}" style="padding:8px 12px;font-size:12px;white-space:nowrap;" ${isMax || !canAfford ? 'disabled' : ''}>
            ${isMax ? '已满级' : `升级 ¥${cost}`}
          </button>
        </div>
        <div class="level-pips">${pips}</div>
      `;
      const btn = card.querySelector('button')!;
      if (!isMax) btn.onclick = () => this.handlers.onUpgradeCar(def.id);
      upgList.appendChild(card);
    }

    // 车行买车列表
    const shopList = document.getElementById('ui-car-shop-list')!;
    shopList.innerHTML = '';
    for (const car of CARS) {
      const owned = state.ownedCars.includes(car.id);
      const equipped = state.currentCarId === car.id;
      const meetsRating = state.rating >= car.unlockRating;
      const canBuy = !owned && meetsRating && state.money >= car.price;

      const card = document.createElement('div');
      card.className = `car-card ${equipped ? 'is-equipped' : ''}`;

      let btnText = '出车驾驶';
      let btnCls = 'btn-cyan';
      let disabled = false;

      if (equipped) {
        btnText = '✅ 正在驾驶';
        btnCls = 'btn-secondary-sm';
        disabled = true;
      } else if (!owned) {
        if (!meetsRating) {
          btnText = `需 ${car.unlockRating.toFixed(1)}⭐`;
          btnCls = 'btn-secondary-sm';
          disabled = true;
        } else {
          btnText = `购入 ¥${car.price.toLocaleString('zh-CN')}`;
          btnCls = 'btn-primary';
          disabled = !canBuy;
        }
      }

      card.innerHTML = `
        <div class="car-top">
          <div class="item-title-group">
            <div class="car-swatch" style="background:${car.bodyColor};box-shadow:inset 0 0 0 4px ${car.accentColor}44;"></div>
            <div>
              <div class="item-name">${car.name}</div>
              <div class="item-desc">${car.subtitle} · ${car.perkText}</div>
            </div>
          </div>
          <button class="${btnCls}" style="padding:8px 11px;font-size:12px;white-space:nowrap;" ${disabled ? 'disabled' : ''}>
            ${btnText}
          </button>
        </div>
        <div class="car-stats-grid">
          <div class="car-stat-pill">极速<strong>${car.maxSpeed}</strong></div>
          <div class="car-stat-pill">操控<strong>${Math.round(car.handling * 60)}</strong></div>
          <div class="car-stat-pill">舒适<strong>${car.comfort}</strong></div>
          <div class="car-stat-pill">抢单<strong>+${Math.round(car.grabBonus * 100)}%</strong></div>
        </div>
      `;
      const btn = card.querySelector('button')!;
      if (!disabled) btn.onclick = () => this.handlers.onBuyOrEquipCar(car.id);
      shopList.appendChild(card);
    }
  }

  /** 渲染装备商城 */
  public renderGears(state: SaveState): void {
    const list = document.getElementById('ui-gear-list')!;
    list.innerHTML = '';

    for (const g of GEARS) {
      const owned = state.ownedGears.includes(g.id);
      const canAfford = state.money >= g.price;

      const card = document.createElement('div');
      card.className = 'gear-card';
      card.innerHTML = `
        <div class="gear-top">
          <div class="item-title-group">
            <div class="item-icon">${g.icon}</div>
            <div>
              <div class="item-name">${g.name} <span class="order-tag tag-gold">${g.tag}</span></div>
              <div class="item-desc">${g.summary}</div>
            </div>
          </div>
          <button class="${owned ? 'btn-secondary-sm' : 'btn-primary'}" style="padding:8px 12px;font-size:12px;white-space:nowrap;" ${owned || !canAfford ? 'disabled' : ''}>
            ${owned ? '已装备' : `¥${g.price}`}
          </button>
        </div>
      `;
      const btn = card.querySelector('button')!;
      if (!owned) btn.onclick = () => this.handlers.onBuyGear(g.id);
      list.appendChild(card);
    }
  }

  /** 渲染生涯数据、成就墙、评价墙与设置 */
  public renderProfile(state: SaveState): void {
    const rank = getDriverRank(state.completedTrips, state.rating);
    this.setText('ui-profile-rank', `${rank.badge} ${rank.title}`);

    const careerGrid = document.getElementById('ui-career-grid')!;
    careerGrid.innerHTML = `
      <div class="career-box"><span>顺利完单</span><strong>${state.completedTrips} 单</strong></div>
      <div class="career-box"><span>累计营运里程</span><strong>${state.totalKm.toFixed(1)} km</strong></div>
      <div class="career-box"><span>历史累计净赚</span><strong class="text-green">¥${state.lifetimeEarnings.toLocaleString('zh-CN')}</strong></div>
      <div class="career-box"><span>已拥有座驾</span><strong class="text-gold">${state.ownedCars.length} / ${CARS.length} 辆</strong></div>
    `;

    const achGrid = document.getElementById('ui-achievement-grid')!;
    achGrid.innerHTML = ACHIEVEMENTS.map((a) => {
      const unlocked = state.achievements.includes(a.id);
      return `
        <div class="ach-card ${unlocked ? 'is-unlocked' : ''}">
          <div class="ach-title">${a.icon} ${a.name}</div>
          <div class="ach-desc">${a.desc}</div>
        </div>
      `;
    }).join('');

    const revList = document.getElementById('ui-review-list')!;
    if (state.reviews.length === 0) {
      revList.innerHTML = `<div class="review-card" style="text-align:center;color:#94a3b8;">跑完第一单后，乘客们的爆笑评价将展示在这里！</div>`;
    } else {
      revList.innerHTML = state.reviews
        .map(
          (r) => `
        <div class="review-card">
          <div class="review-head">
            <span>${r.passengerAvatar} <strong>${r.passengerName}</strong> (${r.passengerRole})</span>
            <span class="text-gold">${'★'.repeat(r.stars)}${'☆'.repeat(5 - r.stars)}</span>
          </div>
          <p class="review-comment">“${r.comment}”</p>
          <div class="review-meta">第${r.day}天 ${r.periodName} · ${r.zoneName} · 本单净利 ${r.netProfit >= 0 ? '+' : ''}¥${r.netProfit}</div>
        </div>
      `
        )
        .join('');
    }

    this.setText('btn-toggle-control', state.controlMode === 'wheel' ? '🛞 拟真方向盘' : '◀▶ 按钮转向');
    this.setText('btn-toggle-camera-pref', state.cameraMode === 'cockpit' ? '🚘 第一人称车内' : '🎥 第三人称车外');
    this.setText('btn-toggle-shake', state.reducedShake ? '已开启' : '关闭');
  }

  /** 更新实时 3D 驾驶 HUD（含方向盘转角、档位高亮、车门解锁脉冲提示与双视角标识） */
  public updateDrivingHud(hud: DrivingHudState, controlMode: 'wheel' | 'buttons'): void {
    const controlsEl = document.getElementById('drive-controls')!;
    controlsEl.classList.toggle('mode-wheel', controlMode === 'wheel');
    controlsEl.classList.toggle('mode-buttons', controlMode === 'buttons');

    // 同步左下角触控 SVG 方向盘旋转角度
    const wheelSvg = document.getElementById('ctrl-wheel-svg');
    if (wheelSvg) {
      const deg = (hud.steerAngleRad * 180) / Math.PI * 0.95;
      wheelSvg.style.transform = `rotate(${deg.toFixed(1)}deg)`;
    }

    // 视角切换按钮文案
    this.setText('btn-camera-switch', hud.cameraMode === 'cockpit' ? '🎥 车内' : '🎥 车外');

    // 档位高亮 P / R / D
    document.querySelectorAll('.gear-btn').forEach((btn) => {
      const g = (btn as HTMLElement).dataset.gear;
      btn.classList.toggle('is-active', g === hud.gear);
    });

    // 车门开锁 / 落锁按钮状态与到站金光脉冲提醒
    const lockBtn = document.getElementById('ctrl-door-lock');
    if (lockBtn) {
      const needUnlock = hud.boardingStatus === 'need_unlock';
      const needLock = hud.boardingStatus === 'need_lock_hint';
      lockBtn.classList.toggle('is-locked', hud.doorsLocked);
      lockBtn.classList.toggle('is-unlocked', !hud.doorsLocked);
      lockBtn.classList.toggle('is-attention', needUnlock || needLock);
      this.setText('ctrl-lock-ico', hud.doorOpen ? '🚪' : hud.doorsLocked ? '🔒' : '🔓');
      this.setText(
        'ctrl-lock-txt',
        needUnlock ? '点我开门' : needLock ? '点我锁门' : hud.doorsLocked ? '已锁门' : '已解锁'
      );
    }

    // 雨刮开关状态
    document.getElementById('ctrl-wipers')?.classList.toggle('is-on', hud.wipersOn);

    // 站台停靠/解锁上下车大引导条
    const boardBanner = document.getElementById('hud-boarding-banner');
    if (boardBanner) {
      if (hud.boardingPrompt) {
        boardBanner.textContent = hud.boardingPrompt;
        boardBanner.classList.remove('hidden');
        boardBanner.classList.toggle('is-info', hud.boardingStatus === 'boarding_anim' || hud.boardingStatus === 'need_lock_hint');
      } else {
        boardBanner.classList.add('hidden');
      }
    }

    this.setText('hud-passenger-avatar', hud.passengerAvatar);
    this.setText('hud-target-label', hud.targetLabel);
    const wInfo = WEATHER_LABELS[hud.weather];
    this.setText('hud-zone-weather', `${hud.zoneName.slice(0, 6)} · ${wInfo.icon}${wInfo.name}`);
    document.getElementById('hud-carpool-badge')?.classList.toggle('hidden', !hud.hasCarpool);

    const timerEl = document.getElementById('hud-timer')!;
    timerEl.textContent = hud.timeRemaining >= 0 ? `${hud.timeRemaining}s` : `超时 ${Math.abs(hud.timeRemaining)}s`;
    timerEl.classList.toggle('is-urgent', hud.timeRemaining <= 8);

    this.setText('hud-dist-rem', hud.inStopZone ? '📍 已进光柱停靠区' : `距目标 ${hud.distanceRemaining}m`);
    const pct = Math.max(4, Math.min(100, ((hud.totalPhaseDistance - hud.distanceRemaining) / hud.totalPhaseDistance) * 100));
    const fill = document.getElementById('hud-progress-fill');
    if (fill) fill.style.width = `${pct}%`;

    this.setText('hud-fines-live', hud.totalFinesThisTrip > 0 ? `罚赔 -¥${hud.totalFinesThisTrip}` : '零违章 ✨');

    const comfortFill = document.getElementById('hud-comfort-fill');
    if (comfortFill) {
      comfortFill.style.width = `${hud.comfort}%`;
      comfortFill.style.background = hud.comfort < 45 ? '#ef4444' : hud.comfort < 75 ? '#f59e0b' : '#22c55e';
    }
    const durFill = document.getElementById('hud-durability-fill');
    if (durFill) {
      const dp = Math.round((hud.durability / Math.max(1, hud.maxDurability)) * 100);
      durFill.style.width = `${dp}%`;
      durFill.style.background = dp < 35 ? '#ef4444' : '#38bdf8';
    }

    this.setText('hud-speed-limit', `${hud.speedLimitKmh}`);
    this.setText('hud-speed-val', `${hud.speedKmh}`);
    this.setText('hud-gear-mini', `${hud.gear} · km/h`);
    document.getElementById('hud-speed-box')?.classList.toggle('is-speeding', hud.isSpeeding);
    this.setText('hud-nitro-txt', hud.nitroActive ? '喷射' : `${hud.nitroCharge}%`);

    // 路况浮标提醒
    const alertsRow = document.getElementById('hud-alerts-row')!;
    const pills: string[] = [];
    if (hud.trafficLightWarning) {
      const l = hud.trafficLightWarning;
      const emoji = l.state === 'red' ? '🔴 红灯停车' : l.state === 'yellow' ? '🟡 黄灯减速' : '🟢 绿灯通行';
      const cls = l.state === 'red' ? 'is-red' : l.state === 'green' ? 'is-green' : '';
      pills.push(`<div class="hud-alert-pill ${cls}">${emoji} · ${l.distance}m (${l.countdown}s)</div>`);
    }
    if (hud.radarWarning) {
      pills.push(`<div class="hud-alert-pill">📡 ${hud.radarWarning}</div>`);
    }
    if (hud.quietZoneActive) {
      pills.push(`<div class="hud-alert-pill">🔇 医院/学校禁鸣区 · 勿按喇叭</div>`);
    }
    alertsRow.innerHTML = pills.join('');
  }

  /** 打开抢单脉冲判定弹窗 */
  public showGrabbingModal(order: RideOrder, chancePct: number): void {
    this.openModal(`
      <div class="grab-radar-box">
        <div class="grab-spinner">⚡</div>
        <h3 class="modal-title" style="justify-content:center;">正在全城极速抢单…</h3>
        <p class="modal-desc" style="margin-bottom:6px;">
          目标：${order.pickupName} → ${order.dropoffName}<br/>
          预估车费 <strong class="text-green">¥${order.estimatedFare}</strong> · 综合胜率 <strong class="text-gold">${chancePct}%</strong>
        </p>
        <div class="grab-progress"><div class="grab-progress-inner"></div></div>
        <div style="font-size:12px;color:#94a3b8;">正在与附近 14 名老司机拼手速与口碑权重...</div>
      </div>
    `);
  }

  /** 弹出路上趣事随机事件卡 */
  public showRoadEventModal(
    event: RoadEvent,
    state: SaveState,
    onSelect: (opt: RoadEventOption) => void
  ): void {
    const visibleOptions = event.options.filter(
      (o) => !o.requiredGear || state.ownedGears.includes(o.requiredGear)
    );

    this.openModal(`
      <div class="modal-badge">${event.badge} · 行车安全已暂停</div>
      <h3 class="modal-title">${event.icon} ${event.title}</h3>
      <p class="modal-desc">${event.description}</p>
      <div class="event-options" id="event-opt-wrap"></div>
    `);

    const wrap = document.getElementById('event-opt-wrap')!;
    for (const opt of visibleOptions) {
      const btn = document.createElement('button');
      btn.className = `event-opt-btn ${opt.requiredGear ? 'is-gear-special' : ''}`;
      btn.innerHTML = `
        <div class="opt-main">${opt.requiredGear ? '✨ ' : ''}${opt.label}</div>
        ${opt.sublabel ? `<div class="opt-sub">${opt.sublabel}</div>` : ''}
      `;
      btn.onclick = () => {
        // 先展示简短有趣的剧情反馈卡
        this.openModal(`
          <div class="modal-badge">奇遇结果</div>
          <h3 class="modal-title">${event.icon} 搞定！</h3>
          <p class="modal-desc">${opt.outcome.text}</p>
          <button id="btn-event-continue" class="btn-primary btn-xl">继续专心驾驶 →</button>
        `);
        document.getElementById('btn-event-continue')!.onclick = () => {
          this.closeModal();
          onSelect(opt);
        };
      };
      wrap.appendChild(btn);
    }
  }

  /** 弹出途中顺路拼单邀约 */
  public showCarpoolModal(offer: CarpoolOffer, onDecision: (accept: boolean) => void): void {
    this.openModal(`
      <div class="modal-badge">🤝 顺路拼单邀约 · 赚双份车费</div>
      <h3 class="modal-title">${offer.passenger.avatar} ${offer.passenger.name} 想顺路拼车！</h3>
      <p class="modal-desc">
        顺路前往 <strong>${offer.dropoffName}</strong>（仅绕路 ${offer.extraDistance}m），
        愿意额外支付 <strong class="text-green">+¥${offer.bonusFare}</strong>，且赠送 ${offer.extraTimeLimit} 秒宽裕时间！
      </p>
      <div class="modal-btn-row">
        <button id="btn-cp-reject" class="btn-secondary-sm" style="padding:13px;">婉拒专送</button>
        <button id="btn-cp-accept" class="btn-primary" style="padding:13px;">⚡ 接单 +¥${offer.bonusFare}</button>
      </div>
    `);

    document.getElementById('btn-cp-reject')!.onclick = () => {
      this.closeModal();
      onDecision(false);
    };
    document.getElementById('btn-cp-accept')!.onclick = () => {
      this.closeModal();
      onDecision(true);
    };
  }

  /** 弹出行程电子结算小票 */
  public showTripSummaryModal(summary: TripSummary, newAchievements: string[], onClose: () => void): void {
    const fineRows = summary.penalties
      .map(
        (p) =>
          `<div class="receipt-row text-red"><span>⚠️ ${p.label}</span><span>-¥${p.fine}${p.licensePoints > 0 ? ` (-${p.licensePoints}分)` : ''}</span></div>`
      )
      .join('');

    const achBanner =
      newAchievements.length > 0
        ? `<div class="alert-banner banner-viral" style="margin-bottom:10px;">🏆 解锁新成就：${newAchievements
            .map((id) => ACHIEVEMENTS.find((a) => a.id === id)?.name ?? id)
            .join('、')}</div>`
        : '';

    this.openModal(`
      <div class="modal-badge">${summary.success ? '🧾 顺风车行程结算小票' : '🚨 行程异常中断'}</div>
      <h3 class="modal-title">${summary.order.passenger.avatar} ${summary.order.passenger.name} 的行程单</h3>
      ${achBanner}
      <div class="stars-big text-gold">${'★'.repeat(summary.stars)}${'☆'.repeat(5 - summary.stars)}</div>
      <div class="review-quote">“${summary.reviewComment}”</div>
      <div class="receipt-box">
        <div class="receipt-row"><span>基础车费</span><span>+¥${summary.baseFare}</span></div>
        ${summary.surgeBonus > 0 ? `<div class="receipt-row text-gold"><span>时段高峰溢价</span><span>+¥${summary.surgeBonus}</span></div>` : ''}
        ${summary.carpoolCompleted ? `<div class="receipt-row text-cyan"><span>🤝 顺路拼单收益</span><span>+¥${summary.carpoolBonus}</span></div>` : ''}
        ${summary.tipAmount > 0 ? `<div class="receipt-row text-green"><span>🎁 乘客打赏 / 彩蛋奖励</span><span>+¥${summary.tipAmount}</span></div>` : ''}
        ${summary.eventMoneyDelta !== 0 ? `<div class="receipt-row"><span>🎭 路上趣事收支</span><span class="${summary.eventMoneyDelta > 0 ? 'text-green' : 'text-red'}">${summary.eventMoneyDelta > 0 ? '+' : ''}¥${summary.eventMoneyDelta}</span></div>` : ''}
        <div class="receipt-row"><span>⛽ 油耗 / 充电费</span><span>-¥${summary.fuelCost}</span></div>
        ${fineRows}
        <div class="receipt-row is-total">
          <span>本单实际净赚</span>
          <span class="${summary.netProfit >= 0 ? 'text-green' : 'text-red'}">${summary.netProfit >= 0 ? '+' : ''}¥${summary.netProfit}</span>
        </div>
      </div>
      <button id="btn-summary-ok" class="btn-primary btn-xl">返回接单大厅</button>
    `);

    document.getElementById('btn-summary-ok')!.onclick = () => {
      this.closeModal();
      onClose();
    };
  }

  /** 弹出驾驶暂停菜单 */
  public showPauseModal(onResume: () => void, onAbort: () => void): void {
    this.openModal(`
      <div class="modal-badge">⏸ 行程已暂停</div>
      <h3 class="modal-title">靠边歇一会儿？</h3>
      <p class="modal-desc">乘客正在车里等你继续出发。若中途放弃订单，将无法获得车费并获得 1 星差评。</p>
      <div class="modal-btn-row">
        <button id="btn-pause-abort" class="btn-danger-sm" style="padding:13px;">放弃本单</button>
        <button id="btn-pause-resume" class="btn-primary" style="padding:13px;">继续驾驶</button>
      </div>
    `);
    document.getElementById('btn-pause-resume')!.onclick = () => {
      this.closeModal();
      onResume();
    };
    document.getElementById('btn-pause-abort')!.onclick = () => {
      this.closeModal();
      onAbort();
    };
  }

  /** 弹出“交规满分学习班”消分小测试 */
  public showLicenseSchoolModal(
    quiz: { question: string; options: string[]; correctIndex: number; explanation: string },
    tuition: number,
    onPassed: () => void
  ): void {
    this.openModal(`
      <div class="modal-badge">🪪 交管局满分学习班</div>
      <h3 class="modal-title">📚 交规极速复活考试</h3>
      <p class="modal-desc">${quiz.question}</p>
      <div class="event-options" id="quiz-opt-wrap"></div>
      <p style="font-size:11px;color:#94a3b8;margin-top:10px;">答对并缴纳 ¥${tuition} 违章教育费即可恢复满 12 分重新上路！</p>
    `);

    const wrap = document.getElementById('quiz-opt-wrap')!;
    quiz.options.forEach((opt, idx) => {
      const btn = document.createElement('button');
      btn.className = 'event-opt-btn';
      btn.innerHTML = `<div class="opt-main">${String.fromCharCode(65 + idx)}. ${opt}</div>`;
      btn.onclick = () => {
        if (idx === quiz.correctIndex) {
          this.openModal(`
            <div class="modal-badge">✅ 考试通过</div>
            <h3 class="modal-title">驾照已恢复 12 分！</h3>
            <p class="modal-desc">${quiz.explanation}</p>
            <button id="btn-quiz-done" class="btn-primary btn-xl">记住了！立刻重新出车</button>
          `);
          document.getElementById('btn-quiz-done')!.onclick = () => {
            this.closeModal();
            onPassed();
          };
        } else {
          this.toast('答错啦！再仔细想想交规常识~', 'danger');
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
