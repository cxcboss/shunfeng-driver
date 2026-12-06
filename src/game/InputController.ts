/**
 * 移动端竖屏 + 桌面键盘双模丝滑输入控制器
 * 支持：
 * 1. 画布单指相对拖动转向（Drag 模式，不遮挡视野，极度跟手）
 * 2. 按钮左右转向模式（Buttons 模式，适合习惯双拇指点击的玩家）
 * 3. 多点独立踏板控制（油门 / 刹车 / 鸣笛 / 氮气超车）
 * 4. 键盘全支持（WASD / 方向键 / Space 鸣笛 / Shift 氮气）
 */

export interface InputSnapshot {
  /** 离散转向指令 -1..1（用于按键或键盘模式） */
  steerAxis: number;
  /** 单帧手指横向拖动像素增量（已归一化到逻辑宽度比例） */
  dragDeltaNormalized: number;
  /** 是否正在踩油门 */
  gas: boolean;
  /** 是否正在踩刹车 */
  brake: boolean;
  /** 是否触发了氮气超车 */
  nitro: boolean;
  /** 本帧是否刚按下喇叭 */
  hornPressed: boolean;
}

export class InputController {
  private canvas: HTMLCanvasElement;
  private keys = new Set<string>();
  private activeDragPointerId: number | null = null;
  private lastDragX = 0;
  private lastDragY = 0;
  private accumulatedDragX = 0;
  private dragVerticalBias = 0;

  private btnLeft = false;
  private btnRight = false;
  private btnGas = false;
  private btnBrake = false;
  private btnNitro = false;
  private hornQueued = false;

  private cleanupFns: Array<() => void> = [];

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.bindCanvasPointers();
    this.bindKeyboard();
  }

  /** 绑定外部 DOM 触控踏板按钮 */
  public bindControlButton(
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
        // 某些模拟器不支持 capture
      }
      el.classList.add('is-pressed');
      if (action === 'horn') {
        this.hornQueued = true;
      } else {
        this.setButtonState(action, true);
      }
    };

    const onUp = (e: PointerEvent) => {
      e.preventDefault();
      el.classList.remove('is-pressed');
      if (action !== 'horn') {
        this.setButtonState(action, false);
      }
    };

    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onUp);
    el.addEventListener('pointerleave', (e) => {
      if (e.buttons === 0) onUp(e);
    });

    this.cleanupFns.push(() => {
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onUp);
    });
  }

  private setButtonState(action: 'left' | 'right' | 'gas' | 'brake' | 'nitro', active: boolean): void {
    if (action === 'left') this.btnLeft = active;
    else if (action === 'right') this.btnRight = active;
    else if (action === 'gas') this.btnGas = active;
    else if (action === 'brake') this.btnBrake = active;
    else if (action === 'nitro') this.btnNitro = active;
  }

  private bindCanvasPointers(): void {
    const onDown = (e: PointerEvent) => {
      if (this.activeDragPointerId !== null) return;
      e.preventDefault();
      this.activeDragPointerId = e.pointerId;
      this.lastDragX = e.clientX;
      this.lastDragY = e.clientY;
      this.dragVerticalBias = 0;
      try {
        this.canvas.setPointerCapture(e.pointerId);
      } catch {
        // 忽略
      }
    };

    const onMove = (e: PointerEvent) => {
      if (e.pointerId !== this.activeDragPointerId) return;
      e.preventDefault();
      const rect = this.canvas.getBoundingClientRect();
      const width = Math.max(220, rect.width);
      const dx = e.clientX - this.lastDragX;
      const dy = e.clientY - this.lastDragY;
      this.lastDragX = e.clientX;
      this.lastDragY = e.clientY;

      // 相对滑动：手感微放大 1.32 倍，拇指小幅摆动即可丝滑横跨四车道
      this.accumulatedDragX += (dx / width) * 1.32;
      this.dragVerticalBias = Math.max(-1, Math.min(1, this.dragVerticalBias * 0.85 - dy * 0.015));
    };

    const onUp = (e: PointerEvent) => {
      if (e.pointerId !== this.activeDragPointerId) return;
      this.activeDragPointerId = null;
      this.dragVerticalBias = 0;
    };

    this.canvas.addEventListener('pointerdown', onDown);
    this.canvas.addEventListener('pointermove', onMove);
    this.canvas.addEventListener('pointerup', onUp);
    this.canvas.addEventListener('pointercancel', onUp);

    this.cleanupFns.push(() => {
      this.canvas.removeEventListener('pointerdown', onDown);
      this.canvas.removeEventListener('pointermove', onMove);
      this.canvas.removeEventListener('pointerup', onUp);
      this.canvas.removeEventListener('pointercancel', onUp);
    });
  }

  private bindKeyboard(): void {
    const onKeyDown = (e: KeyboardEvent) => {
      const code = e.code;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
        // 仅在驾驶页屏蔽滚动
        if (document.body.classList.contains('in-driving')) {
          e.preventDefault();
        }
      }
      if (code === 'Space' && !this.keys.has(code)) {
        this.hornQueued = true;
      }
      this.keys.add(code);
    };

    const onKeyUp = (e: KeyboardEvent) => {
      this.keys.delete(e.code);
    };

    const onBlur = () => {
      this.resetAll();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);

    this.cleanupFns.push(() => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    });
  }

  /** 读取并消费一帧输入快照 */
  public sample(): InputSnapshot {
    let steerAxis = 0;
    if (this.btnLeft || this.keys.has('ArrowLeft') || this.keys.has('KeyA')) steerAxis -= 1;
    if (this.btnRight || this.keys.has('ArrowRight') || this.keys.has('KeyD')) steerAxis += 1;

    const gas =
      this.btnGas ||
      this.keys.has('ArrowUp') ||
      this.keys.has('KeyW') ||
      this.dragVerticalBias > 0.35;
    const brake =
      this.btnBrake ||
      this.keys.has('ArrowDown') ||
      this.keys.has('KeyS') ||
      this.dragVerticalBias < -0.35;
    const nitro = this.btnNitro || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');

    const snap: InputSnapshot = {
      steerAxis,
      dragDeltaNormalized: this.accumulatedDragX,
      gas,
      brake,
      nitro,
      hornPressed: this.hornQueued,
    };

    this.accumulatedDragX = 0;
    this.hornQueued = false;
    return snap;
  }

  public resetAll(): void {
    this.keys.clear();
    this.activeDragPointerId = null;
    this.accumulatedDragX = 0;
    this.dragVerticalBias = 0;
    this.btnLeft = false;
    this.btnRight = false;
    this.btnGas = false;
    this.btnBrake = false;
    this.btnNitro = false;
    this.hornQueued = false;
  }

  public destroy(): void {
    for (const fn of this.cleanupFns) fn();
    this.cleanupFns = [];
  }
}
