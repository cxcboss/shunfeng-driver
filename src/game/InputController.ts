import type { GearShift } from '../types';

/**
 * 3D 拟真汽车驾驶输入控制器
 * 支持：
 * 1. 拟真可旋转大方向盘（手指绕圆搓动 OR 左右滑动直转，松手自动助力回正）
 * 2. 左右按钮转向模式（供偏好点按的玩家切换）
 * 3. 独立多点触控油门 / 刹车 / 鸣笛 / 弹射 / 门锁 / 档位 / 视角 / 雨刮
 * 4. 完整键盘快捷键：WASD/方向键、Space 鸣笛、Shift 弹射、L 开锁关锁、C 切视角、P/R/D 挂档、K 雨刮
 */

export interface InputSnapshot {
  /** 方向盘连续转向值 -1..+1（左负右正） */
  steerValue: number;
  /** 是否正在手动控制方向盘（未操控时自动助力回正） */
  isSteeringHeld: boolean;
  /** 油门踏板 */
  gas: boolean;
  /** 刹车踏板 */
  brake: boolean;
  /** 氮气弹射 */
  nitro: boolean;
  /** 单次事件队列 */
  hornPressed: boolean;
  toggleLockPressed: boolean;
  toggleCameraPressed: boolean;
  toggleWipersPressed: boolean;
  requestedGear: GearShift | null;
}

export class InputController {
  private keys = new Set<string>();

  // 方向盘触控追踪
  private wheelEl: HTMLElement | null = null;
  private wheelPointerId: number | null = null;
  private wheelStartX = 0;
  private wheelLastAngle = 0;
  private wheelSteerAccum = 0; // -1..+1
  private wheelActive = false;

  // 踏板 & 按钮状态
  private btnLeft = false;
  private btnRight = false;
  private btnGas = false;
  private btnBrake = false;
  private btnNitro = false;

  // 一次性动作触发队列
  private hornQueued = false;
  private lockQueued = false;
  private cameraQueued = false;
  private wipersQueued = false;
  private gearQueued: GearShift | null = null;

  private cleanupFns: Array<() => void> = [];

  constructor() {
    this.bindKeyboard();
  }

  /** 绑定左下角拟真旋转触控方向盘 */
  public bindSteeringWheel(el: HTMLElement | null): void {
    if (!el) return;
    this.wheelEl = el;

    const getPointerAngle = (e: PointerEvent): number => {
      const rect = el.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      return Math.atan2(e.clientY - cy, e.clientX - cx);
    };

    const onDown = (e: PointerEvent) => {
      if (this.wheelPointerId !== null) return;
      e.preventDefault();
      e.stopPropagation();
      this.wheelPointerId = e.pointerId;
      this.wheelActive = true;
      this.wheelStartX = e.clientX;
      this.wheelLastAngle = getPointerAngle(e);
      el.classList.add('is-grabbed');
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        // 忽略
      }
    };

    const onMove = (e: PointerEvent) => {
      if (e.pointerId !== this.wheelPointerId) return;
      e.preventDefault();

      const rect = el.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const distFromCenter = Math.hypot(e.clientX - cx, e.clientY - cy);

      // 外圈支持真实手搓打圈，靠近中心则无缝衔接水平直滑，怎么搓都顺手！
      if (distFromCenter > rect.width * 0.24) {
        const ang = getPointerAngle(e);
        let dAng = ang - this.wheelLastAngle;
        if (dAng > Math.PI) dAng -= Math.PI * 2;
        if (dAng < -Math.PI) dAng += Math.PI * 2;
        this.wheelLastAngle = ang;
        this.wheelSteerAccum = Math.max(-1, Math.min(1, this.wheelSteerAccum + dAng / 1.45));
      } else {
        const dx = e.clientX - this.wheelStartX;
        this.wheelSteerAccum = Math.max(-1, Math.min(1, dx / (rect.width * 0.55)));
      }
    };

    const onUp = (e: PointerEvent) => {
      if (e.pointerId !== this.wheelPointerId) return;
      this.wheelPointerId = null;
      this.wheelActive = false;
      el.classList.remove('is-grabbed');
    };

    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onUp);

    this.cleanupFns.push(() => {
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onUp);
    });
  }

  /** 绑定持续按住的踏板或按键 */
  public bindHoldButton(
    el: HTMLElement | null,
    action: 'left' | 'right' | 'gas' | 'brake' | 'nitro'
  ): void {
    if (!el) return;

    const onDown = (e: PointerEvent) => {
      e.preventDefault();
      e.stopPropagation();
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        // 忽略
      }
      el.classList.add('is-pressed');
      this.setHoldState(action, true);
    };

    const onUp = (e: PointerEvent) => {
      e.preventDefault();
      el.classList.remove('is-pressed');
      this.setHoldState(action, false);
    };

    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onUp);

    this.cleanupFns.push(() => {
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onUp);
    });
  }

  /** 绑定瞬时点击按钮（鸣笛 / 开锁关锁 / 切视角 / 雨刮） */
  public bindTapButton(
    el: HTMLElement | null,
    action: 'horn' | 'lock' | 'camera' | 'wipers'
  ): void {
    if (!el) return;
    const onClick = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
      if (action === 'horn') this.hornQueued = true;
      else if (action === 'lock') this.lockQueued = true;
      else if (action === 'camera') this.cameraQueued = true;
      else if (action === 'wipers') this.wipersQueued = true;
    };
    el.addEventListener('click', onClick);
    this.cleanupFns.push(() => el.removeEventListener('click', onClick));
  }

  /** 主动请求切换档位（来自中控 P/R/D 按钮） */
  public requestGear(gear: GearShift): void {
    this.gearQueued = gear;
  }

  private setHoldState(action: 'left' | 'right' | 'gas' | 'brake' | 'nitro', active: boolean): void {
    if (action === 'left') this.btnLeft = active;
    else if (action === 'right') this.btnRight = active;
    else if (action === 'gas') this.btnGas = active;
    else if (action === 'brake') this.btnBrake = active;
    else if (action === 'nitro') this.btnNitro = active;
  }

  private bindKeyboard(): void {
    const onKeyDown = (e: KeyboardEvent) => {
      const code = e.code;
      const inDriving = document.body.classList.contains('in-driving');
      if (inDriving && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
        e.preventDefault();
      }
      if (!this.keys.has(code) && inDriving) {
        if (code === 'Space') this.hornQueued = true;
        if (code === 'KeyL' || code === 'KeyE') this.lockQueued = true;
        if (code === 'KeyC' || code === 'KeyV') this.cameraQueued = true;
        if (code === 'KeyK') this.wipersQueued = true;
        if (code === 'KeyP' || code === 'Digit1') this.gearQueued = 'P';
        if (code === 'KeyR' || code === 'Digit2') this.gearQueued = 'R';
        if (code === 'KeyF' || code === 'Digit3') this.gearQueued = 'D';
      }
      this.keys.add(code);
    };

    const onKeyUp = (e: KeyboardEvent) => {
      this.keys.delete(e.code);
    };

    const onBlur = () => this.resetAll();

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);

    this.cleanupFns.push(() => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    });
  }

  /** 读取一帧输入快照（含自动助力回正） */
  public sample(dt: number): InputSnapshot {
    let keySteer = 0;
    if (this.btnLeft || this.keys.has('ArrowLeft') || this.keys.has('KeyA')) keySteer -= 1;
    if (this.btnRight || this.keys.has('ArrowRight') || this.keys.has('KeyD')) keySteer += 1;

    let isSteeringHeld = this.wheelActive || keySteer !== 0;
    if (keySteer !== 0) {
      this.wheelSteerAccum += (keySteer - this.wheelSteerAccum) * Math.min(1, dt * 8.5);
    } else if (!this.wheelActive) {
      // 松手后真实助力转向自动回正
      this.wheelSteerAccum *= Math.exp(-9.5 * dt);
      if (Math.abs(this.wheelSteerAccum) < 0.004) this.wheelSteerAccum = 0;
    }

    const gas = this.btnGas || this.keys.has('ArrowUp') || this.keys.has('KeyW');
    const brake = this.btnBrake || this.keys.has('ArrowDown') || this.keys.has('KeyS');
    const nitro = this.btnNitro || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');

    const snap: InputSnapshot = {
      steerValue: this.wheelSteerAccum,
      isSteeringHeld,
      gas,
      brake,
      nitro,
      hornPressed: this.hornQueued,
      toggleLockPressed: this.lockQueued,
      toggleCameraPressed: this.cameraQueued,
      toggleWipersPressed: this.wipersQueued,
      requestedGear: this.gearQueued,
    };

    this.hornQueued = false;
    this.lockQueued = false;
    this.cameraQueued = false;
    this.wipersQueued = false;
    this.gearQueued = null;
    return snap;
  }

  public resetAll(): void {
    this.keys.clear();
    this.wheelPointerId = null;
    this.wheelActive = false;
    this.wheelSteerAccum = 0;
    this.btnLeft = false;
    this.btnRight = false;
    this.btnGas = false;
    this.btnBrake = false;
    this.btnNitro = false;
    this.hornQueued = false;
    this.lockQueued = false;
    this.cameraQueued = false;
    this.wipersQueued = false;
    this.gearQueued = null;
    this.wheelEl?.classList.remove('is-grabbed');
  }

  public destroy(): void {
    for (const fn of this.cleanupFns) fn();
    this.cleanupFns = [];
  }
}
