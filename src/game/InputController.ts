import type { GearShift } from '../types';

/**
 * 3D 横屏拟真汽车输入控制器
 * 支持：
 * 1. 非线性高细腻手感手搓方向盘（绕圆搓动 + 水平滑动双兼容，松手速度自适应回正）
 * 2. 长按一直响的真实喇叭（hornHeld，按住持续响、松开即停！）
 * 3. 画布滑动 / Q·E 键左右转头看左右后视镜与两侧车窗（松手柔和回中）
 * 4. 独立多点触控油门 / 刹车 / 弹射 / P·R·D 档位 / 开锁落锁 / 视角 / 雨刮
 */

export interface InputSnapshot {
  /** 方向盘连续转向值 -1..+1（左负右正） */
  steerValue: number;
  /** 是否按住油门 */
  gas: boolean;
  /** 是否按住刹车 */
  brake: boolean;
  /** 是否按住氮气弹射 */
  nitro: boolean;
  /** 是否正在长按喇叭（长按一直响！） */
  hornHeld: boolean;
  /** 司机头部左右瞄后视镜偏角 (-0.75..+0.75 rad) */
  lookYawOffset: number;
  /** 单次触发事件 */
  toggleLockPressed: boolean;
  toggleCameraPressed: boolean;
  toggleWipersPressed: boolean;
  requestedGear: GearShift | null;
}

export class InputController {
  private keys = new Set<string>();

  // 方向盘触控
  private wheelEl: HTMLElement | null = null;
  private wheelPointerId: number | null = null;
  private wheelStartX = 0;
  private wheelLastAngle = 0;
  private wheelSteerAccum = 0;
  private wheelActive = false;

  // 画布滑动看左右后视镜/侧窗
  private lookPointerId: number | null = null;
  private lookStartX = 0;
  private lookYawTarget = 0;
  private lookYawCurrent = 0;

  // 持续按压状态
  private btnLeft = false;
  private btnRight = false;
  private btnGas = false;
  private btnBrake = false;
  private btnNitro = false;
  private btnHorn = false;

  // 单次动作队列
  private lockQueued = false;
  private cameraQueued = false;
  private wipersQueued = false;
  private gearQueued: GearShift | null = null;

  private cleanupFns: Array<() => void> = [];

  constructor(canvas?: HTMLCanvasElement) {
    this.bindKeyboard();
    if (canvas) this.bindCanvasLook(canvas);
  }

  /** 在画布空白处左右滑动可自由转头看左/右后视镜和两侧窗外车流 */
  private bindCanvasLook(canvas: HTMLCanvasElement): void {
    const onDown = (e: PointerEvent) => {
      if (this.lookPointerId !== null) return;
      this.lookPointerId = e.pointerId;
      this.lookStartX = e.clientX;
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerId !== this.lookPointerId) return;
      const dx = e.clientX - this.lookStartX;
      this.lookYawTarget = Math.max(-0.78, Math.min(0.78, -dx * 0.0045));
    };
    const onUp = (e: PointerEvent) => {
      if (e.pointerId !== this.lookPointerId) return;
      this.lookPointerId = null;
      this.lookYawTarget = 0;
    };
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
    this.cleanupFns.push(() => {
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
    });
  }

  /** 绑定左下角拟真旋转大方向盘 */
  public bindSteeringWheel(el: HTMLElement | null): void {
    if (!el) return;
    this.wheelEl = el;

    const getAngle = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      return Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2));
    };

    const onDown = (e: PointerEvent) => {
      if (this.wheelPointerId !== null) return;
      e.preventDefault();
      e.stopPropagation();
      this.wheelPointerId = e.pointerId;
      this.wheelActive = true;
      this.wheelStartX = e.clientX;
      this.wheelLastAngle = getAngle(e);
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
      const r = el.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      const dist = Math.hypot(e.clientX - cx, e.clientY - cy);

      if (dist > r.width * 0.24) {
        const ang = getAngle(e);
        let dAng = ang - this.wheelLastAngle;
        if (dAng > Math.PI) dAng -= Math.PI * 2;
        if (dAng < -Math.PI) dAng += Math.PI * 2;
        this.wheelLastAngle = ang;
        this.wheelSteerAccum = Math.max(-1, Math.min(1, this.wheelSteerAccum + dAng / 1.55));
      } else {
        const dx = e.clientX - this.wheelStartX;
        this.wheelSteerAccum = Math.max(-1, Math.min(1, dx / (r.width * 0.56)));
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

  /** 绑定持续按住控件（油门 / 刹车 / 弹射 / 长按喇叭 / 左右转向按钮） */
  public bindHoldButton(
    el: HTMLElement | null,
    action: 'left' | 'right' | 'gas' | 'brake' | 'nitro' | 'horn'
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
      this.setHold(action, true);
    };

    const onUp = (e: PointerEvent) => {
      e.preventDefault();
      el.classList.remove('is-pressed');
      this.setHold(action, false);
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

  /** 绑定瞬时点击按钮（开锁关锁 / 切视角 / 雨刮） */
  public bindTapButton(el: HTMLElement | null, action: 'lock' | 'camera' | 'wipers'): void {
    if (!el) return;
    const onClick = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
      if (action === 'lock') this.lockQueued = true;
      else if (action === 'camera') this.cameraQueued = true;
      else if (action === 'wipers') this.wipersQueued = true;
    };
    el.addEventListener('click', onClick);
    this.cleanupFns.push(() => el.removeEventListener('click', onClick));
  }

  public requestGear(gear: GearShift): void {
    this.gearQueued = gear;
  }

  private setHold(action: 'left' | 'right' | 'gas' | 'brake' | 'nitro' | 'horn', active: boolean): void {
    if (action === 'left') this.btnLeft = active;
    else if (action === 'right') this.btnRight = active;
    else if (action === 'gas') this.btnGas = active;
    else if (action === 'brake') this.btnBrake = active;
    else if (action === 'nitro') this.btnNitro = active;
    else if (action === 'horn') this.btnHorn = active;
  }

  private bindKeyboard(): void {
    const onKeyDown = (e: KeyboardEvent) => {
      const code = e.code;
      const inDriving = document.body.classList.contains('in-driving');
      if (inDriving && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
        e.preventDefault();
      }
      if (!this.keys.has(code) && inDriving) {
        if (code === 'KeyL') this.lockQueued = true;
        if (code === 'KeyC' || code === 'KeyV') this.cameraQueued = true;
        if (code === 'KeyK') this.wipersQueued = true;
        if (code === 'KeyP' || code === 'Digit1') this.gearQueued = 'P';
        if (code === 'KeyR' || code === 'Digit2') this.gearQueued = 'R';
        if (code === 'KeyF' || code === 'Digit3') this.gearQueued = 'D';
      }
      this.keys.add(code);
    };

    const onKeyUp = (e: KeyboardEvent) => this.keys.delete(e.code);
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

  public sample(dt: number): InputSnapshot {
    let keySteer = 0;
    if (this.btnLeft || this.keys.has('ArrowLeft') || this.keys.has('KeyA')) keySteer -= 1;
    if (this.btnRight || this.keys.has('ArrowRight') || this.keys.has('KeyD')) keySteer += 1;

    if (keySteer !== 0) {
      this.wheelSteerAccum += (keySteer - this.wheelSteerAccum) * Math.min(1, dt * 7.8);
    } else if (!this.wheelActive) {
      // 柔和助力回正
      this.wheelSteerAccum *= Math.exp(-8.5 * dt);
      if (Math.abs(this.wheelSteerAccum) < 0.004) this.wheelSteerAccum = 0;
    }

    // Q / E 快捷键可左右转头瞄后视镜与侧窗！
    let keyLook = 0;
    if (this.keys.has('KeyQ')) keyLook += 0.65;
    if (this.keys.has('KeyE')) keyLook -= 0.65;
    const desiredLook = this.lookPointerId !== null ? this.lookYawTarget : keyLook;
    this.lookYawCurrent += (desiredLook - this.lookYawCurrent) * Math.min(1, dt * 11);

    // 非线性柔和手感曲线（微调精准，大打方向过路口顺畅）
    const sign = Math.sign(this.wheelSteerAccum);
    const mag = Math.abs(this.wheelSteerAccum);
    const smoothSteer = sign * (0.45 * mag + 0.55 * mag * mag);

    const snap: InputSnapshot = {
      steerValue: smoothSteer,
      gas: this.btnGas || this.keys.has('ArrowUp') || this.keys.has('KeyW'),
      brake: this.btnBrake || this.keys.has('ArrowDown') || this.keys.has('KeyS'),
      nitro: this.btnNitro || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'),
      hornHeld: this.btnHorn || this.keys.has('Space'),
      lookYawOffset: this.lookYawCurrent,
      toggleLockPressed: this.lockQueued,
      toggleCameraPressed: this.cameraQueued,
      toggleWipersPressed: this.wipersQueued,
      requestedGear: this.gearQueued,
    };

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
    this.lookPointerId = null;
    this.lookYawTarget = 0;
    this.lookYawCurrent = 0;
    this.btnLeft = false;
    this.btnRight = false;
    this.btnGas = false;
    this.btnBrake = false;
    this.btnNitro = false;
    this.btnHorn = false;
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
