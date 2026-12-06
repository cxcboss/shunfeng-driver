import type { CarDefinition, MapZoneConfig, TimePeriodConfig, WeatherType } from '../types';
import type { TrafficCarSpec } from '../core/trafficModel';

/** 渲染器使用的世界状态实体定义 */
export interface RenderTrafficCar {
  id: number;
  spec: TrafficCarSpec;
  x: number; // 像素 X（逻辑坐标系 420 宽）
  worldY: number; // 世界前方米数
  speedMs: number;
  yaw: number;
  braking: boolean;
  turnSignal: -1 | 0 | 1;
  honkedReactTimer: number;
}

export interface RenderIntersection {
  id: number;
  worldY: number; // 停止线位置（米）
  state: 'green' | 'yellow' | 'red';
  countdown: number;
  triggeredFine: boolean;
}

export interface RenderSpeedCamera {
  id: number;
  worldY: number;
  side: 'left' | 'right';
  triggered: boolean;
  flashAlpha: number;
}

export interface RenderQuietZone {
  startY: number;
  endY: number;
  label: string;
}

export interface RenderStopMarker {
  worldY: number;
  kind: 'pickup' | 'dropoff' | 'carpool_pickup' | 'carpool_dropoff';
  label: string;
  avatar: string;
}

export interface RenderParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  life: number;
  maxLife: number;
  color: string;
}

export interface RenderSkidMark {
  x1: number;
  worldY1: number;
  x2: number;
  worldY2: number;
  alpha: number;
}

export interface RenderFloatingText {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  scale: number;
}

export interface RenderWorldFrame {
  zone: MapZoneConfig;
  period: TimePeriodConfig;
  weather: WeatherType;
  carDef: CarDefinition;
  timeSec: number;
  playerX: number;
  playerWorldY: number;
  playerSpeedKmh: number;
  playerYaw: number;
  playerBraking: boolean;
  playerNitro: boolean;
  playerHornFlash: number;
  roadLeft: number;
  roadWidth: number;
  laneWidth: number;
  traffic: RenderTrafficCar[];
  intersections: RenderIntersection[];
  cameras: RenderSpeedCamera[];
  quietZones: RenderQuietZone[];
  stopMarker: RenderStopMarker | null;
  particles: RenderParticle[];
  skidMarks: RenderSkidMark[];
  floatingTexts: RenderFloatingText[];
  shakeOffsetX: number;
  shakeOffsetY: number;
  shakeRoll: number;
  cameraFlashAlpha: number;
  damageFlashAlpha: number;
}

/** 逻辑画布参考尺寸（竖屏 9:16） */
export const LOGICAL_WIDTH = 420;
export const LOGICAL_HEIGHT = 760;
export const PLAYER_SCREEN_Y = 555;
/** 1 米映射为多少逻辑像素 */
export const PIXELS_PER_METER = 10.5;

/** 高颜值 2.5D 竖屏都市驾驶 Canvas 渲染器 */
export class DrivingRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private rainDrops: Array<{ x: number; y: number; len: number; speed: number }> = [];

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('无法初始化 Canvas 2D 上下文');
    }
    this.ctx = ctx;

    for (let i = 0; i < 75; i++) {
      this.rainDrops.push({
        x: Math.random() * LOGICAL_WIDTH,
        y: Math.random() * LOGICAL_HEIGHT,
        len: 12 + Math.random() * 14,
        speed: 480 + Math.random() * 260,
      });
    }
  }

  /** 自适应 DPR 清晰度 */
  public resize(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.round(LOGICAL_WIDTH * dpr);
    const targetH = Math.round(LOGICAL_HEIGHT * dpr);
    if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
      this.canvas.width = targetW;
      this.canvas.height = targetH;
    }
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  private worldYToScreenY(worldY: number, playerWorldY: number): number {
    return PLAYER_SCREEN_Y - (worldY - playerWorldY) * PIXELS_PER_METER;
  }

  public render(frame: RenderWorldFrame): void {
    this.resize();
    const ctx = this.ctx;
    ctx.save();

    // 1. 屏幕震动（作用在镜头视觉偏移，永不影响物理）
    if (frame.shakeOffsetX !== 0 || frame.shakeOffsetY !== 0) {
      ctx.translate(LOGICAL_WIDTH / 2 + frame.shakeOffsetX, LOGICAL_HEIGHT / 2 + frame.shakeOffsetY);
      ctx.rotate(frame.shakeRoll);
      ctx.translate(-LOGICAL_WIDTH / 2, -LOGICAL_HEIGHT / 2);
    }

    // 2. 路侧场景（海面/草坪/都市建筑/夜市招牌）
    this.drawScenerySides(ctx, frame);

    // 3. 主路面、车道标线、静音区提示
    this.drawRoadSurface(ctx, frame);

    // 4. 轮胎漂移黑印
    this.drawSkidMarks(ctx, frame);

    // 5. 路边停车接客/下客发光区域
    if (frame.stopMarker) {
      this.drawStopMarker(ctx, frame, frame.stopMarker);
    }

    // 6. 红绿灯路口与斑马线
    for (const inter of frame.intersections) {
      this.drawIntersection(ctx, frame, inter);
    }

    // 7. 路边电子眼测速杆
    for (const cam of frame.cameras) {
      this.drawSpeedCamera(ctx, frame, cam);
    }

    // 8. 社会车辆（由远及近绘制）
    const sortedTraffic = [...frame.traffic].sort((a, b) => b.worldY - a.worldY);
    for (const npc of sortedTraffic) {
      this.drawTrafficVehicle(ctx, frame, npc);
    }

    // 9. 玩家座驾
    this.drawPlayerCar(ctx, frame);

    // 10. 粒子特效（尾气/氮气焰/碰撞火花/漂移烟）
    this.drawParticles(ctx, frame.particles);

    // 11. 昼夜环境光与天气（阵雨 / 浓雾 / 速度线）
    this.drawAtmosphereAndWeather(ctx, frame);

    // 12. 飘字提示（擦肩 / 违章 / 赔付 / 鸣笛）
    this.drawFloatingTexts(ctx, frame.floatingTexts);

    // 13. 违章闪光抓拍白光 & 撞击红闪
    if (frame.cameraFlashAlpha > 0.01) {
      ctx.fillStyle = `rgba(255, 255, 255, ${frame.cameraFlashAlpha})`;
      ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    }
    if (frame.damageFlashAlpha > 0.01) {
      ctx.fillStyle = `rgba(239, 68, 68, ${frame.damageFlashAlpha * 0.45})`;
      ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    }

    ctx.restore();
  }

  private drawScenerySides(ctx: CanvasRenderingContext2D, frame: RenderWorldFrame): void {
    const { zone, period, playerWorldY, roadLeft, roadWidth, timeSec } = frame;
    const roadRight = roadLeft + roadWidth;

    // 背景底色
    ctx.fillStyle = zone.palette.sidewalk;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    // 滨海 / 跨江水景
    if (zone.palette.waterSide) {
      ctx.fillStyle = zone.palette.waterSide;
      if (zone.id === 'coastal') {
        // 右侧是蔚蓝大海 + 动态海浪白边
        ctx.fillRect(roadRight + 14, 0, LOGICAL_WIDTH - roadRight, LOGICAL_HEIGHT);
        ctx.fillStyle = '#fde68a';
        ctx.fillRect(roadRight + 4, 0, 14, LOGICAL_HEIGHT);

        // 动态海浪线条
        ctx.strokeStyle = 'rgba(255,255,255,0.45)';
        ctx.lineWidth = 2;
        const scrollPx = (playerWorldY * PIXELS_PER_METER) % 90;
        for (let y = -90 + scrollPx; y < LOGICAL_HEIGHT + 90; y += 90) {
          const waveX = roadRight + 26 + Math.sin(timeSec * 2.2 + y * 0.03) * 5;
          ctx.beginPath();
          ctx.moveTo(waveX, y);
          ctx.quadraticCurveTo(waveX + 10, y + 22, waveX, y + 45);
          ctx.stroke();
        }
      } else {
        // 高架桥两侧都是波光粼粼的江水
        ctx.fillRect(0, 0, roadLeft - 6, LOGICAL_HEIGHT);
        ctx.fillRect(roadRight + 6, 0, LOGICAL_WIDTH - roadRight, LOGICAL_HEIGHT);
        ctx.fillStyle = 'rgba(56, 189, 248, 0.25)';
        const scrollPx = (playerWorldY * PIXELS_PER_METER) % 70;
        for (let y = -70 + scrollPx; y < LOGICAL_HEIGHT + 70; y += 70) {
          ctx.fillRect(10, y, Math.max(8, roadLeft - 24), 4);
          ctx.fillRect(roadRight + 16, y + 28, Math.max(8, LOGICAL_WIDTH - roadRight - 24), 4);
        }
      }
    } else if (zone.palette.grassSide) {
      ctx.fillStyle = zone.palette.grassSide;
      ctx.fillRect(0, 0, roadLeft, LOGICAL_HEIGHT);
      ctx.fillRect(roadRight, 0, LOGICAL_WIDTH - roadRight, LOGICAL_HEIGHT);
    }

    // 周期滚动的城市立体建筑 / 树木 / 夜市灯笼 / 路灯
    const blockMeters = 18;
    const firstIdx = Math.floor((playerWorldY - 25) / blockMeters);
    const lastIdx = Math.ceil((playerWorldY + 85) / blockMeters);

    for (let idx = firstIdx; idx <= lastIdx; idx++) {
      const worldY = idx * blockMeters;
      const screenY = this.worldYToScreenY(worldY, playerWorldY);
      const blockH = blockMeters * PIXELS_PER_METER - 16;
      const hash = Math.abs(Math.sin(idx * 12.9898) * 43758.5453);
      const colorArr = zone.palette.buildingPrimary;
      const leftColor = colorArr[Math.floor(hash * 10) % colorArr.length];
      const rightColor = colorArr[Math.floor(hash * 23) % colorArr.length];

      // 左侧建筑 / 景观
      if (zone.id === 'viaduct') {
        // 高架钢构桥塔灯柱
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(roadLeft - 11, screenY - 12, 8, 22);
        ctx.fillStyle = period.isNight ? '#38bdf8' : '#e2e8f0';
        ctx.beginPath();
        ctx.arc(roadLeft - 7, screenY - 1, 3.5, 0, Math.PI * 2);
        ctx.fill();
      } else if (zone.id === 'mountain_airport') {
        // 盘山青松树丛
        this.drawTree(ctx, Math.max(18, roadLeft - 32), screenY, 22, '#14532d', '#22c55e');
        this.drawTree(ctx, Math.max(12, roadLeft - 18), screenY + 46, 17, '#166534', '#4ade80');
      } else {
        // 建筑屋顶 + 立体侧影 + 窗户发光
        const bw = Math.max(20, roadLeft - 14);
        ctx.fillStyle = 'rgba(0,0,0,0.28)';
        ctx.fillRect(4, screenY - blockH + 8, bw + 4, blockH);
        ctx.fillStyle = leftColor;
        ctx.fillRect(0, screenY - blockH, bw, blockH);

        // 建筑霓虹边条 / 窗户网格
        if (period.isNight || zone.id === 'night_market') {
          ctx.fillStyle = zone.id === 'night_market' ? '#fb7185' : zone.palette.accentNeon;
          ctx.fillRect(bw - 4, screenY - blockH + 8, 4, blockH - 16);
          ctx.fillStyle = 'rgba(254, 240, 138, 0.72)';
          for (let wy = screenY - blockH + 14; wy < screenY - 16; wy += 22) {
            if ((Math.floor(wy + idx * 7) % 3) !== 0) {
              ctx.fillRect(8, wy, Math.max(6, bw - 20), 6);
            }
          }
        }
        // 夜市红灯笼
        if (zone.id === 'night_market') {
          ctx.fillStyle = '#ef4444';
          ctx.beginPath();
          ctx.arc(roadLeft - 7, screenY - blockH * 0.35, 5, 0, Math.PI * 2);
          ctx.arc(roadLeft - 7, screenY - blockH * 0.72, 5, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // 右侧建筑 / 椰树 / 桥柱
      if (zone.id === 'coastal') {
        // 滨海椰树点缀
        if (idx % 2 === 0) {
          this.drawPalmTree(ctx, roadRight + 18, screenY - 20);
        }
      } else if (zone.id === 'viaduct') {
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(roadRight + 3, screenY - 12, 8, 22);
        ctx.fillStyle = period.isNight ? '#38bdf8' : '#e2e8f0';
        ctx.beginPath();
        ctx.arc(roadRight + 7, screenY - 1, 3.5, 0, Math.PI * 2);
        ctx.fill();
      } else if (zone.id === 'mountain_airport') {
        this.drawTree(ctx, Math.min(LOGICAL_WIDTH - 18, roadRight + 30), screenY + 12, 21, '#14532d', '#16a34a');
      } else {
        const rx = roadRight + 12;
        const rw = Math.max(20, LOGICAL_WIDTH - rx);
        ctx.fillStyle = 'rgba(0,0,0,0.25)';
        ctx.fillRect(rx - 4, screenY - blockH + 8, rw + 4, blockH);
        ctx.fillStyle = rightColor;
        ctx.fillRect(rx, screenY - blockH, rw, blockH);
        if (period.isNight || zone.id === 'night_market') {
          ctx.fillStyle = zone.id === 'night_market' ? '#f59e0b' : zone.palette.accentNeon;
          ctx.fillRect(rx, screenY - blockH + 8, 4, blockH - 16);
        }
      }
    }
  }

  private drawTree(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, dark: string, light: string): void {
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.arc(x + 4, y + 5, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = dark;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = light;
    ctx.beginPath();
    ctx.arc(x - r * 0.25, y - r * 0.25, r * 0.62, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawPalmTree(ctx: CanvasRenderingContext2D, x: number, y: number): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = '#15803d';
    ctx.lineWidth = 4;
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(Math.cos(a) * 12, Math.sin(a) * 12, Math.cos(a) * 20, Math.sin(a) * 18);
      ctx.stroke();
    }
    ctx.fillStyle = '#92400e';
    ctx.beginPath();
    ctx.arc(0, 0, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawRoadSurface(ctx: CanvasRenderingContext2D, frame: RenderWorldFrame): void {
    const { zone, roadLeft, roadWidth, laneWidth, playerWorldY } = frame;

    // 路肩护栏底边
    ctx.fillStyle = zone.palette.shoulder;
    ctx.fillRect(roadLeft - 6, 0, roadWidth + 12, LOGICAL_HEIGHT);

    // 柏油主路面
    ctx.fillStyle = zone.palette.asphalt;
    ctx.fillRect(roadLeft, 0, roadWidth, LOGICAL_HEIGHT);

    // 交替质感纹理段（极大增强速度流动感）
    const stripeMeters = 10;
    const first = Math.floor((playerWorldY - 20) / stripeMeters);
    const last = Math.ceil((playerWorldY + 80) / stripeMeters);
    ctx.fillStyle = zone.palette.asphaltAlt;
    for (let i = first; i <= last; i++) {
      if (i % 2 === 0) {
        const yBottom = this.worldYToScreenY(i * stripeMeters, playerWorldY);
        const h = stripeMeters * PIXELS_PER_METER;
        ctx.fillRect(roadLeft, yBottom - h, roadWidth, h);
      }
    }

    // 禁鸣区蓝色地面提示带
    for (const qz of frame.quietZones) {
      const yBottom = this.worldYToScreenY(qz.startY, playerWorldY);
      const yTop = this.worldYToScreenY(qz.endY, playerWorldY);
      if (yBottom < -40 || yTop > LOGICAL_HEIGHT + 40) continue;
      ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
      ctx.fillRect(roadLeft + 2, yTop, roadWidth - 4, yBottom - yTop);
      ctx.fillStyle = 'rgba(125, 211, 252, 0.85)';
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`🔇 ${qz.label} · 禁止鸣笛`, roadLeft + roadWidth / 2, (yTop + yBottom) / 2);
    }

    // 道路左右实线边线
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(roadLeft + 2, 0, 3, LOGICAL_HEIGHT);
    ctx.fillRect(roadLeft + roadWidth - 5, 0, 3, LOGICAL_HEIGHT);

    // 车道虚线
    const dashStep = 56;
    const dashOffset = (playerWorldY * PIXELS_PER_METER) % dashStep;
    ctx.strokeStyle = zone.palette.laneLine;
    ctx.globalAlpha = 0.65;
    ctx.lineWidth = 2.5;
    ctx.setLineDash([24, 32]);
    ctx.lineDashOffset = -dashOffset;
    for (let lane = 1; lane < zone.lanes; lane++) {
      const lx = roadLeft + lane * laneWidth;
      ctx.beginPath();
      ctx.moveTo(lx, -dashStep);
      ctx.lineTo(lx, LOGICAL_HEIGHT + dashStep);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
  }

  private drawSkidMarks(ctx: CanvasRenderingContext2D, frame: RenderWorldFrame): void {
    ctx.lineWidth = 3.5;
    for (const s of frame.skidMarks) {
      const y1 = this.worldYToScreenY(s.worldY1, frame.playerWorldY);
      const y2 = this.worldYToScreenY(s.worldY2, frame.playerWorldY);
      if (Math.max(y1, y2) < -20 || Math.min(y1, y2) > LOGICAL_HEIGHT + 20) continue;
      ctx.strokeStyle = `rgba(15, 15, 20, ${s.alpha * 0.55})`;
      ctx.beginPath();
      ctx.moveTo(s.x1, y1);
      ctx.lineTo(s.x2, y2);
      ctx.stroke();
    }
  }

  private drawStopMarker(ctx: CanvasRenderingContext2D, frame: RenderWorldFrame, marker: RenderStopMarker): void {
    const sy = this.worldYToScreenY(marker.worldY, frame.playerWorldY);
    if (sy < -160 || sy > LOGICAL_HEIGHT + 160) return;

    const isPickup = marker.kind === 'pickup' || marker.kind === 'carpool_pickup';
    const color = isPickup ? '#38bdf8' : '#22c55e';
    const pulse = 0.55 + Math.sin(frame.timeSec * 6) * 0.3;
    const zoneH = 128;

    // 发光停靠泊位框（横跨右侧两车道，便于玩家轻松靠边停稳）
    const boxW = Math.min(frame.roadWidth - 16, frame.laneWidth * 2.1);
    const boxX = frame.roadLeft + frame.roadWidth - boxW - 6;

    ctx.save();
    ctx.fillStyle = isPickup ? `rgba(56, 189, 248, ${0.22 * pulse + 0.1})` : `rgba(34, 197, 94, ${0.22 * pulse + 0.1})`;
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.setLineDash([10, 6]);
    ctx.fillRect(boxX, sy - zoneH / 2, boxW, zoneH);
    ctx.strokeRect(boxX, sy - zoneH / 2, boxW, zoneH);
    ctx.setLineDash([]);

    // 提示文字
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(
      isPickup ? '▼ 减速停靠接驾 ▼' : '▼ 减速停靠下车 ▼',
      boxX + boxW / 2,
      sy - 6
    );
    ctx.font = '12px sans-serif';
    ctx.fillStyle = color;
    ctx.fillText(marker.label, boxX + boxW / 2, sy + 16);

    // 路边招手的乘客头像气泡
    const px = Math.min(LOGICAL_WIDTH - 22, frame.roadLeft + frame.roadWidth + 16);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(px, sy, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = '18px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(marker.avatar, px, sy + 1);
    ctx.restore();
  }

  private drawIntersection(ctx: CanvasRenderingContext2D, frame: RenderWorldFrame, inter: RenderIntersection): void {
    const sy = this.worldYToScreenY(inter.worldY, frame.playerWorldY);
    if (sy < -140 || sy > LOGICAL_HEIGHT + 160) return;

    const { roadLeft, roadWidth } = frame;

    // 粗白停止线
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(roadLeft + 4, sy - 3, roadWidth - 8, 6);

    // 斑马线（在停止线前方）
    ctx.fillStyle = 'rgba(248, 250, 252, 0.72)';
    const zebraY = sy - 38;
    for (let zx = roadLeft + 12; zx < roadLeft + roadWidth - 18; zx += 24) {
      ctx.fillRect(zx, zebraY, 12, 28);
    }

    // 悬空龙门架 + 醒目红绿灯盒
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(roadLeft - 8, sy - 58, roadWidth + 16, 8);

    const boxW = 92;
    const boxH = 30;
    const bx = roadLeft + roadWidth / 2 - boxW / 2;
    const by = sy - 74;

    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = inter.state === 'red' ? '#ef4444' : inter.state === 'yellow' ? '#f59e0b' : '#22c55e';
    ctx.lineWidth = 2;
    this.roundRect(ctx, bx, by, boxW, boxH, 8);
    ctx.fill();
    ctx.stroke();

    // 红黄绿三盏灯
    const lights: Array<{ s: 'red' | 'yellow' | 'green'; color: string; x: number }> = [
      { s: 'red', color: '#ef4444', x: bx + 16 },
      { s: 'yellow', color: '#f59e0b', x: bx + 38 },
      { s: 'green', color: '#22c55e', x: bx + 60 },
    ];
    for (const l of lights) {
      const lit = inter.state === l.s;
      ctx.save();
      if (lit) {
        ctx.shadowColor = l.color;
        ctx.shadowBlur = 12;
      }
      ctx.fillStyle = lit ? l.color : '#334155';
      ctx.beginPath();
      ctx.arc(l.x, by + boxH / 2, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 倒计时数字
    ctx.fillStyle = inter.state === 'red' ? '#fca5a5' : inter.state === 'yellow' ? '#fde68a' : '#86efac';
    ctx.font = 'bold 13px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${inter.countdown}`, bx + 79, by + boxH / 2 + 1);
  }

  private drawSpeedCamera(ctx: CanvasRenderingContext2D, frame: RenderWorldFrame, cam: RenderSpeedCamera): void {
    const sy = this.worldYToScreenY(cam.worldY, frame.playerWorldY);
    if (sy < -80 || sy > LOGICAL_HEIGHT + 80) return;

    const { roadLeft, roadWidth } = frame;
    const poleX = cam.side === 'left' ? roadLeft - 14 : roadLeft + roadWidth + 14;

    // 路面隐约测速检测线
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.35)';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.moveTo(roadLeft + 4, sy);
    ctx.lineTo(roadLeft + roadWidth - 4, sy);
    ctx.stroke();
    ctx.setLineDash([]);

    // 电子眼杆与摄像头
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(poleX - 3, sy - 6, 6, 12);
    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 2;
    this.roundRect(ctx, poleX - 11, sy - 16, 22, 16, 4);
    ctx.fill();
    ctx.stroke();

    // 雷达闪烁指示点
    const blink = Math.sin(frame.timeSec * 12) > 0;
    ctx.fillStyle = blink ? '#ef4444' : '#f59e0b';
    ctx.beginPath();
    ctx.arc(poleX, sy - 8, 3.5, 0, Math.PI * 2);
    ctx.fill();

    // 抓拍闪光圈
    if (cam.flashAlpha > 0.05) {
      ctx.fillStyle = `rgba(255, 255, 255, ${cam.flashAlpha})`;
      ctx.beginPath();
      ctx.arc(poleX, sy - 8, 42 * (1 - cam.flashAlpha * 0.4), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawTrafficVehicle(ctx: CanvasRenderingContext2D, frame: RenderWorldFrame, npc: RenderTrafficCar): void {
    const sy = this.worldYToScreenY(npc.worldY, frame.playerWorldY);
    if (sy < -120 || sy > LOGICAL_HEIGHT + 120) return;

    const { width: w, length: l, color, accentColor, isLuxury, isEbike, kind } = npc.spec;

    ctx.save();
    ctx.translate(npc.x, sy);
    ctx.rotate(npc.yaw);

    // 夜晚前大灯微光锥
    if (frame.period.isNight) {
      this.drawHeadlightBeams(ctx, w, l, 0.24, 90);
    }

    // 豪车金色预警光环（提醒玩家千万别撞！）
    if (isLuxury) {
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.85)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, 0, w * 0.72, l * 0.62, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 立体阴影
    ctx.fillStyle = 'rgba(0,0,0,0.34)';
    this.roundRect(ctx, -w / 2 + 4, -l / 2 + 5, w, l, isEbike ? 6 : 8);
    ctx.fill();

    // 车身主体
    ctx.fillStyle = color;
    this.roundRect(ctx, -w / 2, -l / 2, w, l, isEbike ? 6 : 9);
    ctx.fill();

    if (isEbike) {
      // 外卖骑士头盔 + 黄色外卖箱
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(0, -4, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#facc15';
      this.roundRect(ctx, -7, 4, 14, 11, 3);
      ctx.fill();
    } else if (kind === 'truck') {
      // 货车车厢分色与反光条
      ctx.fillStyle = '#e2e8f0';
      this.roundRect(ctx, -w / 2 + 2, -l / 2 + 22, w - 4, l - 25, 4);
      ctx.fill();
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(-w / 2 + 4, -l / 2 + 12, w - 8, 8);
    } else {
      // 轿车的挡风玻璃与车顶高光
      ctx.fillStyle = '#0f172a';
      this.roundRect(ctx, -w / 2 + 4, -l / 2 + 11, w - 8, l * 0.23, 3);
      ctx.fill();
      this.roundRect(ctx, -w / 2 + 5, l / 2 - 18, w - 10, l * 0.16, 2);
      ctx.fill();

      ctx.fillStyle = accentColor;
      ctx.globalAlpha = isLuxury ? 0.9 : 0.35;
      this.roundRect(ctx, -w / 2 + 6, -l * 0.14, w - 12, l * 0.3, 4);
      ctx.fill();
      ctx.globalAlpha = 1;

      if (kind === 'taxi_npc') {
        ctx.fillStyle = '#fef08a';
        this.roundRect(ctx, -6, -4, 12, 6, 2);
        ctx.fill();
      }
    }

    // 刹车高亮尾灯
    if (npc.braking) {
      ctx.save();
      ctx.shadowColor = '#ef4444';
      ctx.shadowBlur = 10;
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(-w / 2 + 3, l / 2 - 4, 7, 4);
      ctx.fillRect(w / 2 - 10, l / 2 - 4, 7, 4);
      ctx.restore();
    }

    // 变道转向灯闪烁
    if (npc.turnSignal !== 0 && Math.floor(frame.timeSec * 8) % 2 === 0) {
      ctx.fillStyle = '#fbbf24';
      const sx = npc.turnSignal < 0 ? -w / 2 - 1 : w / 2 - 4;
      ctx.fillRect(sx, -l / 2 + 4, 5, 6);
      ctx.fillRect(sx, l / 2 - 10, 5, 6);
    }

    ctx.restore();

    // 豪车浮标警示（不随旋转歪斜）
    if (isLuxury) {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      this.roundRect(ctx, npc.x - 24, sy - l / 2 - 22, 48, 16, 6);
      ctx.fill();
      ctx.fillStyle = '#fde047';
      ctx.font = 'bold 10px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('💎豪车', npc.x, sy - l / 2 - 14);
    }
  }

  private drawPlayerCar(ctx: CanvasRenderingContext2D, frame: RenderWorldFrame): void {
    const { carDef, playerX, playerYaw, playerBraking, playerNitro, playerHornFlash, period } = frame;
    const w = 34;
    const l = 64;

    ctx.save();
    ctx.translate(playerX, PLAYER_SCREEN_Y);
    ctx.rotate(playerYaw);

    // 鸣笛声波扩散圈
    if (playerHornFlash > 0) {
      ctx.strokeStyle = `rgba(250, 204, 21, ${playerHornFlash})`;
      ctx.lineWidth = 2.5;
      const rad = 24 + (1 - playerHornFlash) * 44;
      ctx.beginPath();
      ctx.arc(0, -l / 2, rad, -Math.PI * 0.85, -Math.PI * 0.15);
      ctx.stroke();
    }

    // 车头大灯光锥（夜晚或浓雾更亮）
    const beamAlpha = period.isNight ? 0.42 : frame.weather === 'fog' ? 0.25 : 0.1;
    this.drawHeadlightBeams(ctx, w, l, beamAlpha, period.isNight ? 165 : 105);

    // 氮气喷射双蓝紫火焰
    if (playerNitro) {
      const flameLen = 22 + Math.random() * 18;
      const grad = ctx.createLinearGradient(0, l / 2, 0, l / 2 + flameLen);
      grad.addColorStop(0, '#e0f2fe');
      grad.addColorStop(0.4, '#38bdf8');
      grad.addColorStop(1, 'rgba(139, 92, 246, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(-10, l / 2);
      ctx.lineTo(-6, l / 2 + flameLen);
      ctx.lineTo(-2, l / 2);
      ctx.moveTo(2, l / 2);
      ctx.lineTo(6, l / 2 + flameLen);
      ctx.lineTo(10, l / 2);
      ctx.fill();
    }

    // 车身阴影
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    this.roundRect(ctx, -w / 2 + 4, -l / 2 + 6, w, l, 10);
    ctx.fill();

    // 四个轮胎微露
    ctx.fillStyle = '#09090b';
    ctx.fillRect(-w / 2 - 2, -l / 2 + 10, 4, 13);
    ctx.fillRect(w / 2 - 2, -l / 2 + 10, 4, 13);
    ctx.fillRect(-w / 2 - 2, l / 2 - 23, 4, 13);
    ctx.fillRect(w / 2 - 2, l / 2 - 23, 4, 13);

    // 车身底漆
    ctx.fillStyle = carDef.bodyColor;
    this.roundRect(ctx, -w / 2, -l / 2, w, l, carDef.styleTag === 'supercar' ? 13 : 9);
    ctx.fill();

    // 车身中线拉花 / 配色特色
    ctx.fillStyle = carDef.accentColor;
    if (carDef.styleTag === 'supercar') {
      ctx.fillRect(-4, -l / 2 + 2, 8, l - 4);
      // 炫酷后尾翼
      ctx.fillStyle = '#0f172a';
      this.roundRect(ctx, -w / 2 - 2, l / 2 - 8, w + 4, 5, 2);
      ctx.fill();
    } else if (carDef.styleTag === 'van') {
      ctx.fillRect(-w / 2 + 2, -2, w - 4, 4);
    } else if (carDef.styleTag === 'luxury') {
      ctx.strokeStyle = carDef.accentColor;
      ctx.lineWidth = 1.5;
      this.roundRect(ctx, -w / 2 + 2, -l / 2 + 2, w - 4, l - 4, 8);
      ctx.stroke();
    }

    // 前挡风玻璃与天窗
    ctx.fillStyle = '#0f172a';
    this.roundRect(ctx, -w / 2 + 4, -l / 2 + 12, w - 8, 16, 4);
    ctx.fill();
    // 玻璃反光条
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(-w / 2 + 7, -l / 2 + 14, 7, 11);

    // 后窗
    ctx.fillStyle = '#0f172a';
    this.roundRect(ctx, -w / 2 + 5, l / 2 - 19, w - 10, 10, 3);
    ctx.fill();

    // 出租车专属发光顶灯 / 顺风车顶标
    if (carDef.styleTag === 'taxi') {
      ctx.save();
      ctx.shadowColor = '#facc15';
      ctx.shadowBlur = 10;
      ctx.fillStyle = '#fef08a';
      this.roundRect(ctx, -9, -4, 18, 8, 3);
      ctx.fill();
      ctx.restore();
    } else if (carDef.styleTag === 'ev') {
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(-w / 2 + 5, l / 2 - 4, w - 10, 3);
    }

    // 前灯
    ctx.fillStyle = '#fef9c3';
    ctx.fillRect(-w / 2 + 4, -l / 2 + 1, 7, 3);
    ctx.fillRect(w / 2 - 11, -l / 2 + 1, 7, 3);

    // 刹车高亮红色尾灯
    ctx.save();
    if (playerBraking) {
      ctx.shadowColor = '#ef4444';
      ctx.shadowBlur = 14;
      ctx.fillStyle = '#ff2a2a';
    } else {
      ctx.fillStyle = '#991b1b';
    }
    ctx.fillRect(-w / 2 + 4, l / 2 - 4, 8, 4);
    ctx.fillRect(w / 2 - 12, l / 2 - 4, 8, 4);
    ctx.restore();

    ctx.restore();
  }

  private drawHeadlightBeams(ctx: CanvasRenderingContext2D, w: number, l: number, alpha: number, length: number): void {
    const grad = ctx.createLinearGradient(0, -l / 2, 0, -l / 2 - length);
    grad.addColorStop(0, `rgba(254, 249, 195, ${alpha})`);
    grad.addColorStop(1, 'rgba(254, 249, 195, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(-w * 0.36, -l / 2);
    ctx.lineTo(-w * 1.15, -l / 2 - length);
    ctx.lineTo(w * 1.15, -l / 2 - length);
    ctx.lineTo(w * 0.36, -l / 2);
    ctx.closePath();
    ctx.fill();
  }

  private drawParticles(ctx: CanvasRenderingContext2D, particles: RenderParticle[]): void {
    for (const p of particles) {
      const ratio = Math.max(0, p.life / p.maxLife);
      ctx.globalAlpha = ratio * p.alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (0.4 + ratio * 0.6), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  private drawAtmosphereAndWeather(ctx: CanvasRenderingContext2D, frame: RenderWorldFrame): void {
    // 昼夜环境色调遮罩
    if (frame.period.ambientOverlay && frame.period.ambientOverlay !== 'rgba(255, 255, 255, 0.0)') {
      ctx.fillStyle = frame.period.ambientOverlay;
      ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    }

    // 高速速度线（车速 > 82 km/h 渐显，带来极爽速度感）
    if (frame.playerSpeedKmh > 82 || frame.playerNitro) {
      const intensity = Math.min(0.65, (frame.playerSpeedKmh - 80) / 85 + (frame.playerNitro ? 0.35 : 0));
      ctx.strokeStyle = frame.playerNitro
        ? `rgba(56, 189, 248, ${intensity})`
        : `rgba(255, 255, 255, ${intensity * 0.55})`;
      ctx.lineWidth = 2;
      for (let i = 0; i < 10; i++) {
        const side = i % 2 === 0 ? 12 + (i * 11) % 36 : LOGICAL_WIDTH - 12 - ((i * 13) % 36);
        const y = ((frame.timeSec * 980 + i * 113) % (LOGICAL_HEIGHT + 120)) - 60;
        ctx.beginPath();
        ctx.moveTo(side, y);
        ctx.lineTo(side, y + 48);
        ctx.stroke();
      }
    }

    // 阵雨雨滴
    if (frame.weather === 'rain') {
      ctx.strokeStyle = 'rgba(186, 230, 253, 0.42)';
      ctx.lineWidth = 1.3;
      const dt = 0.016;
      for (const drop of this.rainDrops) {
        drop.y += (drop.speed + frame.playerSpeedKmh * 3) * dt;
        drop.x -= 45 * dt;
        if (drop.y > LOGICAL_HEIGHT) {
          drop.y = -20;
          drop.x = Math.random() * (LOGICAL_WIDTH + 60);
        }
        ctx.beginPath();
        ctx.moveTo(drop.x, drop.y);
        ctx.lineTo(drop.x - 4, drop.y + drop.len);
        ctx.stroke();
      }
    }

    // 山路薄雾
    if (frame.weather === 'fog') {
      const fogGrad = ctx.createLinearGradient(0, 0, 0, LOGICAL_HEIGHT * 0.52);
      fogGrad.addColorStop(0, 'rgba(203, 213, 225, 0.68)');
      fogGrad.addColorStop(0.55, 'rgba(203, 213, 225, 0.25)');
      fogGrad.addColorStop(1, 'rgba(203, 213, 225, 0)');
      ctx.fillStyle = fogGrad;
      ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT * 0.55);
    }
  }

  private drawFloatingTexts(ctx: CanvasRenderingContext2D, texts: RenderFloatingText[]): void {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const ft of texts) {
      const ratio = Math.max(0, ft.life / ft.maxLife);
      ctx.globalAlpha = Math.min(1, ratio * 1.4);
      const size = Math.round(14 * ft.scale);
      ctx.font = `800 ${size}px -apple-system, BlinkMacSystemFont, sans-serif`;
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.9)';
      ctx.lineWidth = 4;
      ctx.strokeText(ft.text, ft.x, ft.y);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
    }
    ctx.restore();
  }

  private roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }
}
