import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type {
  CameraViewMode,
  CarDefinition,
  GearShift,
  TimePeriodConfig,
  WeatherType,
} from '../types';
import type { TrafficCarSpec } from '../core/trafficModel';
import { cityRoadNetwork, type NavInstruction, type RoadSegment } from './CityRoadNetwork';
import {
  buildDetailedPlayerCar3D,
  buildDetailedTrafficCar3D,
  buildHuman3D,
  buildWidescreenCockpit3D,
  type CockpitRig3D,
  type Human3DRig,
  type PlayerCarRig3D,
} from './VehicleModels3D';

export interface RenderNpcCar {
  id: number;
  spec: TrafficCarSpec;
  x: number;
  y: number;
  z: number;
  heading: number;
  braking: boolean;
}

export interface RenderPedestrian {
  id: number;
  x: number;
  y: number;
  z: number;
  heading: number;
  walkPhase: number;
  shirtColor: number;
}

export interface RenderIntersectionLight {
  nodeId: string;
  nsState: 'green' | 'yellow' | 'red';
  ewState: 'green' | 'yellow' | 'red';
}

export interface RenderStopBeacon {
  x: number;
  y: number;
  z: number;
  isPickup: boolean;
  passengerVisible: boolean;
  passengerX: number;
  passengerZ: number;
  passengerWalkPhase: number;
  passengerWaving: boolean;
}

export interface RenderOpenWorldFrame {
  timeSec: number;
  cameraMode: CameraViewMode;
  /** 司机头部左右瞄视角度（用于看左右后视镜/车窗） */
  lookYawOffset: number;
  playerX: number;
  playerY: number;
  playerZ: number;
  playerHeading: number;
  playerPitch: number;
  playerRoll: number;
  playerSpeedKmh: number;
  signedSpeedKmh: number;
  steerAngleRad: number;
  gear: GearShift;
  braking: boolean;
  nitroActive: boolean;
  doorsLocked: boolean;
  doorOpenAmount: number;
  wipersOn: boolean;
  navInstruction: NavInstruction;
  navPathPoints: Array<{ x: number; y: number; z: number }>;
  targetName: string;
  traffic: RenderNpcCar[];
  pedestrians: RenderPedestrian[];
  lights: RenderIntersectionLight[];
  stopBeacon: RenderStopBeacon | null;
  shakeX: number;
  shakeY: number;
  shakeRoll: number;
  cameraFlashAlpha: number;
  damageFlashAlpha: number;
}

/**
 * 16:9 横屏真 3D 开放都市与实时三后视镜渲染引擎
 * - 完整立体开放路网（16 个十字路口 + 大曲率弯道 + 立体高架桥上下坡 + 街区高楼/夜市/滨海/山林）
 * - 三路 WebGLRenderTarget 实时渲染左外后视镜、中央内后视镜与右外后视镜！
 * - 3D 路面发光流动导航引导箭头
 * - 展厅 360° 实景运镜（供大厅与车库直接全屏展示爱车！）
 */
export class DrivingRenderer3D {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private flashEl: HTMLElement | null;

  // 三路真实后视镜 RenderTarget 与虚拟后向摄像机
  private leftMirrorRT: THREE.WebGLRenderTarget;
  private centerMirrorRT: THREE.WebGLRenderTarget;
  private rightMirrorRT: THREE.WebGLRenderTarget;
  private leftMirrorCam: THREE.PerspectiveCamera;
  private centerMirrorCam: THREE.PerspectiveCamera;
  private rightMirrorCam: THREE.PerspectiveCamera;
  private mirrorFrameCounter = 0;

  private sunLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private worldGroup = new THREE.Group();
  private navArrowGroup = new THREE.Group();
  private navArrowPool: THREE.Mesh[] = [];

  private playerCarRig: PlayerCarRig3D | null = null;
  private cockpitRig: CockpitRig3D | null = null;
  private builtCarId: string | null = null;

  // 动态实体池
  private trafficMeshes = new Map<number, { root: THREE.Group; brakeLightMat: THREE.MeshStandardMaterial }>();
  private pedMeshes = new Map<number, Human3DRig>();
  private lightMats = new Map<
    string,
    {
      nsRed: THREE.MeshStandardMaterial;
      nsYellow: THREE.MeshStandardMaterial;
      nsGreen: THREE.MeshStandardMaterial;
      ewRed: THREE.MeshStandardMaterial;
      ewYellow: THREE.MeshStandardMaterial;
      ewGreen: THREE.MeshStandardMaterial;
    }
  >();

  // 接送站台发光光柱 + 3D 乘客
  private beaconGroup = new THREE.Group();
  private beaconColumn!: THREE.Mesh;
  private beaconRing!: THREE.Mesh;
  private beaconPassenger!: Human3DRig;
  private rainPoints: THREE.Points | null = null;

  private chaseCamPos = new THREE.Vector3(0, 5.2, 10.5);
  private wheelSpin = 0;
  private lastDashDrawSec = -1;
  private showroomAngle = 0.65;
  private cityBuilt = false;

  constructor(canvas: HTMLCanvasElement) {
    this.container = canvas.parentElement ?? document.body;
    this.flashEl = document.getElementById('drive-screen-flash');

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.14;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(64, 16 / 9, 0.1, 420);

    // PBR 环境高光贴图（金属车漆反光灵魂）
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    this.scene.environment = pmrem.fromScene(room, 0.04).texture;
    this.scene.environmentIntensity = 0.72;
    room.dispose();
    pmrem.dispose();

    // 初始化三路实时后视镜 RenderTarget（轻量 224x128，60fps 零卡顿）
    const rtOpts: THREE.RenderTargetOptions = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
    this.leftMirrorRT = new THREE.WebGLRenderTarget(224, 128, rtOpts);
    this.centerMirrorRT = new THREE.WebGLRenderTarget(256, 96, rtOpts);
    this.rightMirrorRT = new THREE.WebGLRenderTarget(224, 128, rtOpts);
    this.leftMirrorCam = new THREE.PerspectiveCamera(56, 224 / 128, 0.25, 190);
    this.centerMirrorCam = new THREE.PerspectiveCamera(48, 256 / 96, 0.25, 200);
    this.rightMirrorCam = new THREE.PerspectiveCamera(56, 224 / 128, 0.25, 190);

    this.scene.add(this.worldGroup);
    this.scene.add(this.navArrowGroup);
    this.initNavArrowPool();
    this.initStopBeacon();
    this.buildStaticOpenCity();
    this.resize();
  }

  public resize(): void {
    const rect = this.container.getBoundingClientRect();
    const w = Math.max(320, Math.round(rect.width || window.innerWidth));
    const h = Math.max(240, Math.round(rect.height || window.innerHeight));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /** 确保玩家 3D 座驾与驾驶舱已按当前车型加载 */
  public ensureCarModel(carDef: CarDefinition): void {
    if (this.builtCarId === carDef.id && this.playerCarRig && this.cockpitRig) return;
    if (this.playerCarRig) this.scene.remove(this.playerCarRig.root);
    if (this.cockpitRig) this.scene.remove(this.cockpitRig.root);

    this.playerCarRig = buildDetailedPlayerCar3D(carDef);
    this.cockpitRig = buildWidescreenCockpit3D(
      carDef,
      this.leftMirrorRT.texture,
      this.centerMirrorRT.texture,
      this.rightMirrorRT.texture
    );
    this.scene.add(this.playerCarRig.root);
    this.scene.add(this.cockpitRig.root);
    this.builtCarId = carDef.id;
  }

  /** 应用昼夜时段与天气氛围 */
  public applyEnvironment(period: TimePeriodConfig, weather: WeatherType): void {
    const skyColors: Record<TimePeriodConfig['id'], number> = {
      morning_rush: 0x8ec5fc,
      midday: 0x5ca9f5,
      evening_rush: 0xea7a42,
      midnight: 0x070c1b,
    };
    let skyHex = skyColors[period.id];
    if (weather === 'fog') skyHex = period.isNight ? 0x1b263b : 0xc5d1de;
    if (weather === 'rain' && !period.isNight) skyHex = 0x4b5c70;

    this.scene.background = new THREE.Color(skyHex);
    const fogDensity = weather === 'fog' ? 0.0095 : period.isNight ? 0.0048 : 0.0034;
    this.scene.fog = new THREE.FogExp2(skyHex, fogDensity);

    if (this.sunLight) this.scene.remove(this.sunLight);
    if (this.hemiLight) this.scene.remove(this.hemiLight);

    const hemiSky = period.isNight ? 0x3b82f6 : period.id === 'evening_rush' ? 0xfdba74 : 0xdbeafe;
    const hemiGround = period.isNight ? 0x0f172a : 0x334155;
    this.hemiLight = new THREE.HemisphereLight(hemiSky, hemiGround, period.isNight ? 0.65 : 1.12);
    this.scene.add(this.hemiLight);

    const sunColor = period.isNight ? 0x93c5fd : period.id === 'evening_rush' ? 0xfb923c : 0xfffdf2;
    this.sunLight = new THREE.DirectionalLight(sunColor, period.isNight ? 0.85 : 2.2);
    this.sunLight.position.set(80, 120, 60);
    this.scene.add(this.sunLight);
    this.scene.environmentIntensity = period.isNight ? 0.45 : 0.82;

    if (this.playerCarRig) {
      for (const hl of this.playerCarRig.headlights) {
        hl.intensity = period.isNight ? 360 : weather === 'fog' ? 170 : 40;
      }
    }

    // 阵雨粒子
    if (this.rainPoints) {
      this.scene.remove(this.rainPoints);
      this.rainPoints = null;
    }
    if (weather === 'rain') {
      const count = 460;
      const pos = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        pos[i * 3] = (Math.random() - 0.5) * 44;
        pos[i * 3 + 1] = Math.random() * 16;
        pos[i * 3 + 2] = (Math.random() - 0.5) * 44;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      this.rainPoints = new THREE.Points(
        geo,
        new THREE.PointsMaterial({ color: 0xbae6fd, size: 0.14, transparent: true, opacity: 0.7 })
      );
      this.scene.add(this.rainPoints);
    }
  }

  /**
   * 3D 实景车展模式（大厅 / 选车改装时全屏呈现流线爱车停在都市街头缓缓环绕运镜！）
   */
  public renderShowroom(dt: number, carDef: CarDefinition, period: TimePeriodConfig): void {
    this.ensureCarModel(carDef);
    if (!this.playerCarRig || !this.cockpitRig) return;

    this.cockpitRig.root.visible = false;
    this.playerCarRig.bodyGroup.visible = true;
    this.beaconGroup.visible = false;
    this.navArrowGroup.visible = false;

    // 把爱车停在星耀 CBD 中心宽阔大道上展示
    const baseNode = cityRoadNetwork.nodes.get('2_2')!;
    const cx = baseNode.x;
    const cy = baseNode.y;
    const cz = baseNode.z;

    this.playerCarRig.root.position.set(cx, cy, cz);
    this.playerCarRig.root.rotation.set(0, 0.4, 0);
    this.playerCarRig.bodyGroup.rotation.set(0, 0, 0);
    this.playerCarRig.rightDoorPivot.rotation.y = 0;
    for (const fl of this.playerCarRig.nitroFlames) fl.visible = false;
    for (const hl of this.playerCarRig.headlights) hl.intensity = period.isNight ? 320 : 80;

    this.showroomAngle += dt * 0.28;
    const radius = 6.2;
    // 略微偏左构图，让右侧极简游戏面板完美避开爱车主体！
    this.camera.fov = 48;
    this.camera.updateProjectionMatrix();
    this.camera.position.set(
      cx + Math.cos(this.showroomAngle) * radius,
      cy + 2.25,
      cz + Math.sin(this.showroomAngle) * radius
    );
    this.camera.lookAt(cx + 0.9, cy + 0.78, cz);

    if (this.flashEl) this.flashEl.style.background = 'transparent';
    this.renderer.render(this.scene, this.camera);
  }

  /** 渲染一帧开放世界 3D 驾驶（含真·三后视镜实时反射！） */
  public renderDriving(frame: RenderOpenWorldFrame, carDef: CarDefinition): void {
    this.ensureCarModel(carDef);
    if (!this.playerCarRig || !this.cockpitRig) return;

    this.navArrowGroup.visible = true;

    // 1. 同步玩家 3D 车辆姿态、车轮与车门开合
    const pRig = this.playerCarRig;
    pRig.root.position.set(frame.playerX, frame.playerY, frame.playerZ);
    pRig.root.rotation.y = frame.playerHeading;
    pRig.bodyGroup.rotation.x = frame.playerPitch;
    pRig.bodyGroup.rotation.z = frame.playerRoll;

    this.wheelSpin -= (frame.signedSpeedKmh / 3.6) * 0.045;
    for (const w of pRig.wheels) w.rotation.x = this.wheelSpin;
    const steerTurn = Math.max(-0.46, Math.min(0.46, -frame.steerAngleRad * 0.24));
    for (const piv of pRig.frontWheelPivots) piv.rotation.y = steerTurn;

    pRig.rightDoorPivot.rotation.y = frame.doorOpenAmount * 1.15;

    for (const bl of pRig.brakeLights) {
      (bl.material as THREE.MeshStandardMaterial).emissiveIntensity = frame.braking ? 3.5 : 0.45;
    }
    for (const rl of pRig.reverseLights) {
      (rl.material as THREE.MeshStandardMaterial).emissiveIntensity = frame.gear === 'R' ? 2.8 : 0;
    }
    for (const fl of pRig.nitroFlames) {
      fl.visible = frame.nitroActive;
      if (frame.nitroActive) fl.scale.set(1, 0.75 + Math.random() * 0.55, 1);
    }

    // 2. 同步社会车辆、行人、红绿灯、路面导航箭头与接人发光光柱
    this.syncTraffic(frame.traffic);
    this.syncPedestrians(frame.pedestrians);
    this.syncTrafficLights(frame.lights);
    this.syncNavArrows(frame.navPathPoints, frame.playerX, frame.playerZ, frame.timeSec);
    this.syncStopBeacon(frame.stopBeacon, frame.timeSec);

    if (this.rainPoints) {
      this.rainPoints.position.set(frame.playerX, frame.playerY, frame.playerZ);
      const attr = this.rainPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < attr.count; i++) {
        let y = attr.getY(i) - 0.52;
        if (y < 0) y = 12 + Math.random() * 4;
        attr.setY(i, y);
      }
      attr.needsUpdate = true;
    }

    const isCockpit = frame.cameraMode === 'cockpit';
    const fwdX = -Math.sin(frame.playerHeading);
    const fwdZ = -Math.cos(frame.playerHeading);
    const rightX = Math.cos(frame.playerHeading);
    const rightZ = -Math.sin(frame.playerHeading);

    // 3. ★ 第一人称时隔帧轮询渲染左/中/右三面真实 3D 后视镜（低 GPU 负载同时丝滑实时映出两旁与后方车辆！）
    if (isCockpit) {
      this.mirrorFrameCounter = (this.mirrorFrameCounter + 1) % 6;
      if (this.mirrorFrameCounter % 2 === 0) {
        this.cockpitRig.root.visible = false;
        pRig.bodyGroup.visible = false;
        const mirrorIdx = this.mirrorFrameCounter / 2;
        const rearOriginY = frame.playerY + 1.28;

        if (mirrorIdx === 0) {
          this.leftMirrorCam.position.set(
            frame.playerX - rightX * 1.1 + fwdX * 0.4,
            rearOriginY,
            frame.playerZ - rightZ * 1.1 + fwdZ * 0.4
          );
          this.leftMirrorCam.lookAt(
            frame.playerX - rightX * 3.8 - fwdX * 26,
            frame.playerY + 0.9,
            frame.playerZ - rightZ * 3.8 - fwdZ * 26
          );
          this.renderer.setRenderTarget(this.leftMirrorRT);
          this.renderer.render(this.scene, this.leftMirrorCam);
        } else if (mirrorIdx === 1) {
          this.centerMirrorCam.position.set(
            frame.playerX - fwdX * 1.3,
            rearOriginY + 0.22,
            frame.playerZ - fwdZ * 1.3
          );
          this.centerMirrorCam.lookAt(
            frame.playerX - fwdX * 30,
            frame.playerY + 1.0,
            frame.playerZ - fwdZ * 30
          );
          this.renderer.setRenderTarget(this.centerMirrorRT);
          this.renderer.render(this.scene, this.centerMirrorCam);
        } else {
          this.rightMirrorCam.position.set(
            frame.playerX + rightX * 1.1 + fwdX * 0.4,
            rearOriginY,
            frame.playerZ + rightZ * 1.1 + fwdZ * 0.4
          );
          this.rightMirrorCam.lookAt(
            frame.playerX + rightX * 3.8 - fwdX * 26,
            frame.playerY + 0.9,
            frame.playerZ + rightZ * 3.8 - fwdZ * 26
          );
          this.renderer.setRenderTarget(this.rightMirrorRT);
          this.renderer.render(this.scene, this.rightMirrorCam);
        }
        this.renderer.setRenderTarget(null);
      }
    }

    // 4. 渲染主视口（第一人称沉浸驾驶舱 / 第三人称车外追尾）
    this.cockpitRig.root.visible = isCockpit;
    pRig.bodyGroup.visible = !isCockpit;

    const aspect = this.camera.aspect;
    const isPortrait = aspect < 1.0;
    const baseFov = isCockpit ? (isPortrait ? 82 : 66) : isPortrait ? 68 : 56;
    const targetFov = baseFov + Math.min(9, frame.playerSpeedKmh * 0.06) + (frame.nitroActive ? 7 : 0);
    if (Math.abs(this.camera.fov - targetFov) > 0.1) {
      this.camera.fov += (targetFov - this.camera.fov) * 0.12;
      this.camera.updateProjectionMatrix();
    }

    if (isCockpit) {
      // 主驾头部位置（支持左右环顾微转头看后视镜与两侧车窗！）
      const eyeX = frame.playerX - rightX * 0.34 + frame.shakeX * 0.012;
      const eyeY = frame.playerY + 1.38 + frame.shakeY * 0.008;
      const eyeZ = frame.playerZ - rightZ * 0.34 + fwdZ * 0.15;

      this.camera.position.set(eyeX, eyeY, eyeZ);
      this.camera.rotation.set(
        -0.04 + frame.playerPitch * 0.55,
        frame.playerHeading + frame.lookYawOffset,
        frame.playerRoll * 0.65 + frame.shakeRoll * 0.5,
        'YXZ'
      );

      // 驾驶舱跟随车体航向（注意：司机转头 lookYawOffset 时，驾驶舱保持相对车体不动，让你真正“扭头看左右后视镜和侧窗”！）
      this.cockpitRig.root.position.set(eyeX, eyeY, eyeZ);
      this.cockpitRig.root.rotation.set(
        -0.04 + frame.playerPitch * 0.55,
        frame.playerHeading,
        frame.playerRoll * 0.65 + frame.shakeRoll * 0.5,
        'YXZ'
      );

      this.cockpitRig.steeringWheel.rotation.z = -frame.steerAngleRad * 1.4;
      const wiperAng = frame.wipersOn
        ? -1.28 + (Math.sin(frame.timeSec * 5.2) * 0.5 + 0.5) * 1.48
        : -1.28;
      this.cockpitRig.wiperLeft.rotation.z = wiperAng;
      this.cockpitRig.wiperRight.rotation.z = wiperAng;
      (this.cockpitRig.doorLockLed.material as THREE.MeshBasicMaterial).color.setHex(
        frame.doorsLocked ? 0x22c55e : 0xf43f5e
      );

      if (frame.timeSec - this.lastDashDrawSec >= 0.08) {
        this.lastDashDrawSec = frame.timeSec;
        this.drawCockpitDisplays(frame);
      }
    } else {
      // 第三人称车外丝滑高机位追尾镜头
      const chaseDist = isPortrait ? 10.2 : 8.4;
      const chaseH = isPortrait ? 4.8 : 3.6;
      const desiredX = frame.playerX - fwdX * chaseDist;
      const desiredY = frame.playerY + chaseH;
      const desiredZ = frame.playerZ - fwdZ * chaseDist;

      this.chaseCamPos.x += (desiredX - this.chaseCamPos.x) * 0.14;
      this.chaseCamPos.y += (desiredY - this.chaseCamPos.y) * 0.14;
      this.chaseCamPos.z += (desiredZ - this.chaseCamPos.z) * 0.14;

      this.camera.position.set(
        this.chaseCamPos.x + frame.shakeX * 0.02,
        this.chaseCamPos.y + frame.shakeY * 0.02,
        this.chaseCamPos.z
      );
      this.camera.lookAt(
        frame.playerX + fwdX * 10,
        frame.playerY + 1.05,
        frame.playerZ + fwdZ * 10
      );
    }

    if (this.flashEl) {
      if (frame.cameraFlashAlpha > 0.02) {
        this.flashEl.style.background = `rgba(255,255,255,${frame.cameraFlashAlpha * 0.8})`;
      } else if (frame.damageFlashAlpha > 0.02) {
        this.flashEl.style.background = `rgba(239,68,68,${frame.damageFlashAlpha * 0.4})`;
      } else {
        this.flashEl.style.background = 'transparent';
      }
    }

    this.renderer.render(this.scene, this.camera);
  }

  /** 绘制车内 3D 液晶仪表盘与中控大屏导航 */
  private drawCockpitDisplays(frame: RenderOpenWorldFrame): void {
    const dctx = this.cockpitRig!.dashCtx;
    dctx.fillStyle = '#050a14';
    dctx.fillRect(0, 0, 256, 128);
    const pct = Math.min(1, frame.playerSpeedKmh / 140);
    dctx.fillStyle = '#1e293b';
    dctx.fillRect(14, 14, 228, 12);
    dctx.fillStyle = frame.nitroActive ? '#38bdf8' : pct > 0.78 ? '#f43f5e' : '#22c55e';
    dctx.fillRect(14, 14, 228 * pct, 12);

    dctx.fillStyle = '#f8fafc';
    dctx.font = 'bold 54px monospace';
    dctx.textAlign = 'center';
    dctx.fillText(`${Math.round(frame.playerSpeedKmh)}`, 128, 86);
    dctx.font = 'bold 34px monospace';
    dctx.fillStyle = frame.gear === 'R' ? '#f43f5e' : frame.gear === 'P' ? '#facc15' : '#38bdf8';
    dctx.fillText(frame.gear, 34, 84);
    dctx.font = 'bold 18px sans-serif';
    dctx.fillStyle = frame.doorsLocked ? '#4ade80' : '#fb7185';
    dctx.fillText(frame.doorsLocked ? '🔒' : '🔓', 222, 82);
    this.cockpitRig!.dashTexture.needsUpdate = true;

    const nctx = this.cockpitRig!.navCtx;
    nctx.fillStyle = '#091224';
    nctx.fillRect(0, 0, 256, 180);
    nctx.strokeStyle = '#38bdf8';
    nctx.lineWidth = 4;
    nctx.strokeRect(4, 4, 248, 172);

    const arrowSymbol =
      frame.navInstruction.turnType === 'left'
        ? '↰'
        : frame.navInstruction.turnType === 'right'
        ? '↱'
        : frame.navInstruction.turnType === 'uturn'
        ? '↺'
        : frame.navInstruction.turnType === 'arrive'
        ? '📍'
        : '⬆';
    nctx.fillStyle = '#4ade80';
    nctx.font = 'bold 68px sans-serif';
    nctx.textAlign = 'center';
    nctx.fillText(arrowSymbol, 128, 86);

    nctx.fillStyle = '#f8fafc';
    nctx.font = 'bold 26px sans-serif';
    nctx.fillText(frame.navInstruction.text.slice(0, 12), 128, 130);
    nctx.fillStyle = '#94a3b8';
    nctx.font = '18px sans-serif';
    nctx.fillText(frame.targetName.slice(0, 12), 128, 162);
    this.cockpitRig!.navTexture.needsUpdate = true;
  }

  /** 构建整座 4×4 开放街区复杂立体都市（十字路口、大曲率弯道、高架上下坡、五大风貌街区） */
  private buildStaticOpenCity(): void {
    if (this.cityBuilt) return;
    this.cityBuilt = true;

    // 1. 广阔基底大地与东侧蔚蓝滨海海面
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(1200, 1200),
      new THREE.MeshStandardMaterial({ color: 0x1e2532, roughness: 0.94 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.08;
    this.worldGroup.add(ground);

    const sea = new THREE.Mesh(
      new THREE.PlaneGeometry(460, 1200),
      new THREE.MeshStandardMaterial({ color: 0x0369a1, roughness: 0.16, metalness: 0.58 })
    );
    sea.rotation.x = -Math.PI / 2;
    sea.position.set(470, -0.03, 0);
    this.worldGroup.add(sea);

    // 2. 铺设每一条道路段（支持弯道曲线条带 + 高架坡道桥墩与护栏！）
    const roadTex = this.createAsphaltRibbonTexture();
    const roadMat = new THREE.MeshStandardMaterial({ map: roadTex, roughness: 0.72, metalness: 0.05 });
    const bridgeRailMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.55, roughness: 0.35 });
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.8 });

    for (const seg of cityRoadNetwork.segments) {
      this.buildRoadRibbonMesh(seg, roadMat, bridgeRailMat, pillarMat);
    }

    // 3. 铺设 16 个路口广场 + 斑马线 + 四向 3D 红绿灯龙门架
    const plazaMat = new THREE.MeshStandardMaterial({ color: 0x2a313e, roughness: 0.76 });
    const whiteMat = new THREE.MeshBasicMaterial({ color: 0xf1f5f9 });

    for (const node of cityRoadNetwork.nodes.values()) {
      const plaza = new THREE.Mesh(new THREE.BoxGeometry(16.2, 0.26, 16.2), plazaMat);
      plaza.position.set(node.x, node.y - 0.12, node.z);
      this.worldGroup.add(plaza);

      if (node.y > 0.5) {
        // 高架枢纽巨型桥墩
        const pier = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.8, node.y, 12), pillarMat);
        pier.position.set(node.x, node.y / 2 - 0.1, node.z);
        this.worldGroup.add(pier);
      }

      if (node.hasTrafficLight) {
        // 四条路口斑马线
        for (const dir of [
          { dx: 0, dz: -9.5, rot: 0 },
          { dx: 0, dz: 9.5, rot: 0 },
          { dx: -9.5, dz: 0, rot: Math.PI / 2 },
          { dx: 9.5, dz: 0, rot: Math.PI / 2 },
        ]) {
          const group = new THREE.Group();
          group.position.set(node.x + dir.dx, node.y + 0.04, node.z + dir.dz);
          group.rotation.y = dir.rot;
          for (let sx = -5.4; sx <= 5.4; sx += 1.5) {
            const stripe = new THREE.Mesh(new THREE.PlaneGeometry(0.65, 3.0), whiteMat);
            stripe.rotation.x = -Math.PI / 2;
            stripe.position.x = sx;
            group.add(stripe);
          }
          this.worldGroup.add(group);
        }

        // 四向真实红绿灯立柱组
        this.buildIntersectionTrafficLights(node.id, node.x, node.y, node.z);
      }
    }

    // 4. 在 3x3 内部街区地块与外圈建造不同风貌的 3D 摩天大楼、夜市商铺、滨海椰树与山林！
    this.buildCityDistrictBlocks();
  }

  private buildRoadRibbonMesh(
    seg: RoadSegment,
    roadMat: THREE.MeshStandardMaterial,
    railMat: THREE.MeshStandardMaterial,
    pillarMat: THREE.MeshStandardMaterial
  ): void {
    const pts = seg.points;
    const halfW = seg.width / 2;
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    let accumLen = 0;

    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const prev = pts[Math.max(0, i - 1)];
      const next = pts[Math.min(pts.length - 1, i + 1)];
      if (i > 0) accumLen += Math.hypot(p.x - prev.x, p.z - prev.z);

      const tx = next.x - prev.x;
      const tz = next.z - prev.z;
      const tl = Math.hypot(tx, tz) || 1;
      // 垂直于道路切向的右向量
      const rx = -tz / tl;
      const rz = tx / tl;

      positions.push(p.x - rx * halfW, p.y + 0.01, p.z - rz * halfW);
      positions.push(p.x + rx * halfW, p.y + 0.01, p.z + rz * halfW);
      uvs.push(0, accumLen / 16);
      uvs.push(1, accumLen / 16);

      if (i < pts.length - 1) {
        const b = i * 2;
        indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }

      // 高架桥护栏与立体桥墩
      if (seg.isOverpass && i > 0 && i < pts.length - 1 && i % 3 === 0 && p.y > 0.6) {
        const pier = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.82, p.y, 10), pillarMat);
        pier.position.set(p.x, p.y / 2 - 0.05, p.z);
        this.worldGroup.add(pier);
      }
      if (seg.isOverpass && i < pts.length - 1) {
        const pNext = pts[i + 1];
        const segLen = Math.hypot(pNext.x - p.x, pNext.z - p.z);
        const ang = Math.atan2(pNext.x - p.x, pNext.z - p.z);
        for (const side of [-1, 1]) {
          const rail = new THREE.Mesh(new THREE.BoxGeometry(0.32, 1.05, segLen + 0.3), railMat);
          rail.position.set(
            (p.x + pNext.x) / 2 + rx * side * (halfW + 0.2),
            (p.y + pNext.y) / 2 + 0.5,
            (p.z + pNext.z) / 2 + rz * side * (halfW + 0.2)
          );
          rail.rotation.y = ang;
          this.worldGroup.add(rail);
        }
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    this.worldGroup.add(new THREE.Mesh(geo, roadMat));

    // 若此路段配有电子眼测速杆，放置 3D 醒目黄色测速立柱
    if (seg.hasSpeedCamera) {
      const c = seg.hasSpeedCamera;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 5.2, 8), railMat);
      pole.position.set(c.x + 8.0, c.y + 2.6, c.z);
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(0.6, 0.4, 0.6),
        new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xca8a04, emissiveIntensity: 0.4 })
      );
      box.position.set(c.x + 7.2, c.y + 4.9, c.z);
      this.worldGroup.add(pole, box);
    }
  }

  private buildIntersectionTrafficLights(nodeId: string, x: number, y: number, z: number): void {
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.65, roughness: 0.35 });
    const housingMat = new THREE.MeshStandardMaterial({ color: 0x09090b });

    const nsRed = new THREE.MeshStandardMaterial({ color: 0x450a0a, emissive: 0xef4444, emissiveIntensity: 0 });
    const nsYellow = new THREE.MeshStandardMaterial({ color: 0x451a03, emissive: 0xf59e0b, emissiveIntensity: 0 });
    const nsGreen = new THREE.MeshStandardMaterial({ color: 0x052e16, emissive: 0x22c55e, emissiveIntensity: 2.5 });
    const ewRed = new THREE.MeshStandardMaterial({ color: 0x450a0a, emissive: 0xef4444, emissiveIntensity: 2.5 });
    const ewYellow = new THREE.MeshStandardMaterial({ color: 0x451a03, emissive: 0xf59e0b, emissiveIntensity: 0 });
    const ewGreen = new THREE.MeshStandardMaterial({ color: 0x052e16, emissive: 0x22c55e, emissiveIntensity: 0 });

    const configs = [
      { ox: 8.6, oz: -8.6, rotY: 0, mats: [nsRed, nsYellow, nsGreen] },
      { ox: -8.6, oz: 8.6, rotY: Math.PI, mats: [nsRed, nsYellow, nsGreen] },
      { ox: 8.6, oz: 8.6, rotY: -Math.PI / 2, mats: [ewRed, ewYellow, ewGreen] },
      { ox: -8.6, oz: -8.6, rotY: Math.PI / 2, mats: [ewRed, ewYellow, ewGreen] },
    ];

    const bulbGeo = new THREE.SphereGeometry(0.24, 10, 10);
    for (const cfg of configs) {
      const g = new THREE.Group();
      g.position.set(x + cfg.ox, y, z + cfg.oz);
      g.rotation.y = cfg.rotY;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 5.4, 8), poleMat);
      pole.position.y = 2.7;
      const arm = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.14, 0.14), poleMat);
      arm.position.set(-1.6, 5.2, 0);
      const box = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.65, 0.35), housingMat);
      box.position.set(-2.6, 5.05, 0);

      const b0 = new THREE.Mesh(bulbGeo, cfg.mats[0]);
      b0.position.set(-3.12, 5.05, 0.18);
      const b1 = new THREE.Mesh(bulbGeo, cfg.mats[1]);
      b1.position.set(-2.6, 5.05, 0.18);
      const b2 = new THREE.Mesh(bulbGeo, cfg.mats[2]);
      b2.position.set(-2.08, 5.05, 0.18);

      g.add(pole, arm, box, b0, b1, b2);
      this.worldGroup.add(g);
    }

    this.lightMats.set(nodeId, { nsRed, nsYellow, nsGreen, ewRed, ewYellow, ewGreen });
  }

  private buildCityDistrictBlocks(): void {
    const texCbd = this.createDistrictFacadeTexture('#1e293b', '#38bdf8', false);
    const texCbd2 = this.createDistrictFacadeTexture('#1e3a5f', '#22d3ee', false);
    const texMarket = this.createDistrictFacadeTexture('#452727', '#fb7185', true);
    const texCoastal = this.createDistrictFacadeTexture('#115e59', '#34d399', false);

    // 3x3 街区内部中心地块 + 外围环城天际线
    const blockCenters: Array<{ cx: number; cz: number; kind: 'cbd' | 'market' | 'coastal' | 'mountain' }> = [];
    for (let bz = 0; bz < 3; bz++) {
      for (let bx = 0; bx < 3; bx++) {
        const cx = (bx - 1) * 135;
        const cz = (bz - 1) * 135;
        const kind = bx === 0 ? 'market' : bx === 2 ? 'coastal' : bz === 0 ? 'mountain' : 'cbd';
        blockCenters.push({ cx, cz, kind });
      }
    }
    // 外圈北/西/南远景天际线建筑
    for (let k = -2; k <= 2; k++) {
      blockCenters.push({ cx: k * 125, cz: -315, kind: 'mountain' });
      blockCenters.push({ cx: -315, cz: k * 125, kind: 'market' });
      blockCenters.push({ cx: k * 125, cz: 315, kind: 'cbd' });
    }

    for (let idx = 0; idx < blockCenters.length; idx++) {
      const { cx, cz, kind } = blockCenters[idx];
      if (kind === 'mountain') {
        // 青松绿坡
        for (let t = 0; t < 6; t++) {
          const px = cx + ((t % 3) - 1) * 26 + ((idx * 7) % 9);
          const pz = cz + (Math.floor(t / 3) - 0.5) * 32;
          const tree = this.makePine(1.2 + (t % 3) * 0.35);
          tree.position.set(px, 0, pz);
          this.worldGroup.add(tree);
        }
        continue;
      }

      const mat = new THREE.MeshStandardMaterial({
        map: kind === 'market' ? texMarket : kind === 'coastal' ? texCoastal : idx % 2 === 0 ? texCbd : texCbd2,
        roughness: 0.62,
      });

      // 每个街区放 2~3 栋错落有致的立体建筑（严格留出离道路中心 > 26m 的安全距离，绝不穿模挡弯道！）
      const offsets = [
        [-22, -22],
        [22, -20],
        [-20, 22],
        [22, 22],
      ];
      for (let j = 0; j < offsets.length; j++) {
        const [ox, oz] = offsets[j];
        const bw = 22 + ((idx + j) % 3) * 4;
        const bd = 22 + ((idx * 3 + j) % 3) * 4;
        const bh =
          kind === 'market'
            ? 10 + ((idx + j * 3) % 4) * 4
            : kind === 'coastal'
            ? 14 + ((idx + j) % 4) * 5
            : 24 + ((idx * 5 + j * 7) % 6) * 8;
        const b = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), mat);
        b.position.set(cx + ox, bh / 2, cz + oz);
        this.worldGroup.add(b);
      }
    }

    // 东侧滨海椰林带
    for (let z = -220; z <= 220; z += 36) {
      const palm = this.makePalm();
      palm.position.set(240, 0, z);
      this.worldGroup.add(palm);
    }
  }

  private makePine(scale: number): THREE.Group {
    const g = new THREE.Group();
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.3, 0.42, 2.5, 7),
      new THREE.MeshStandardMaterial({ color: 0x78350f })
    );
    trunk.position.y = 1.25;
    const crown = new THREE.Mesh(
      new THREE.ConeGeometry(2.6, 7.2, 8),
      new THREE.MeshStandardMaterial({ color: 0x166534, roughness: 0.85 })
    );
    crown.position.y = 5.4;
    g.add(trunk, crown);
    g.scale.setScalar(scale);
    return g;
  }

  private makePalm(): THREE.Group {
    const g = new THREE.Group();
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.36, 7.4, 8),
      new THREE.MeshStandardMaterial({ color: 0x92400e })
    );
    trunk.position.y = 3.7;
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.7 });
    for (let i = 0; i < 6; i++) {
      const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.1, 3.1), leafMat);
      leaf.position.set(0, 7.3, 0);
      leaf.rotation.y = (i * Math.PI) / 3;
      leaf.rotation.x = 0.38;
      g.add(leaf);
    }
    g.add(trunk);
    return g;
  }

  private createAsphaltRibbonTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#282f3b';
    ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 2000; i++) {
      ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.07)';
      ctx.fillRect(Math.random() * 512, Math.random() * 512, 2, 3);
    }
    // 两侧白实线
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(10, 0, 7, 512);
    ctx.fillRect(495, 0, 7, 512);
    // 中央双黄线（双向四车道极清晰！）
    ctx.fillStyle = '#facc15';
    ctx.fillRect(248, 0, 6, 512);
    ctx.fillRect(258, 0, 6, 512);
    // 左右同向车道虚线
    ctx.fillStyle = '#e2e8f0';
    for (const lx of [128, 384]) {
      ctx.fillRect(lx - 3, 28, 6, 170);
      ctx.fillRect(lx - 3, 280, 6, 170);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 8;
    return tex;
  }

  private createDistrictFacadeTexture(base: string, neon: string, isMarket: boolean): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 512;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, 256, 512);
    for (let r = 1; r < 15; r++) {
      for (let col = 0; col < 5; col++) {
        ctx.fillStyle =
          Math.random() > 0.45
            ? Math.random() > 0.3
              ? 'rgba(254,243,199,0.82)'
              : neon
            : 'rgba(15,23,42,0.72)';
        ctx.fillRect(16 + col * 46, r * 32 + 6, 30, 18);
      }
    }
    ctx.fillStyle = isMarket ? '#7f1d1d' : '#111827';
    ctx.fillRect(0, 444, 256, 68);
    ctx.fillStyle = isMarket ? '#facc15' : neon;
    ctx.fillRect(8, 450, 240, 4);
    ctx.font = 'bold 26px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = isMarket ? '#fef08a' : '#e0f2fe';
    ctx.fillText(isMarket ? '夜市烧烤 · 小龙虾' : '星耀国际中心', 128, 482);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  /** 初始化 3D 路面发光流动 V 形导航箭头池 */
  private initNavArrowPool(): void {
    const shape = new THREE.Shape();
    shape.moveTo(0, 1.3);
    shape.lineTo(1.25, -0.5);
    shape.lineTo(0.75, -0.5);
    shape.lineTo(0, 0.52);
    shape.lineTo(-0.75, -0.5);
    shape.lineTo(-1.25, -0.5);
    shape.closePath();

    const geo = new THREE.ShapeGeometry(shape);
    geo.rotateX(-Math.PI / 2);

    for (let i = 0; i < 42; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const m = new THREE.Mesh(geo, mat);
      m.visible = false;
      this.navArrowGroup.add(m);
      this.navArrowPool.push(m);
    }
  }

  private syncNavArrows(
    pathPts: Array<{ x: number; y: number; z: number }>,
    px: number,
    pz: number,
    timeSec: number
  ): void {
    for (const m of this.navArrowPool) m.visible = false;
    if (pathPts.length < 2) return;

    // 找距离车最近的路径点，向前铺设 140m 流动发光箭头！
    let nearest = 0;
    let bestD = Infinity;
    for (let i = 0; i < pathPts.length; i++) {
      const d = Math.hypot(pathPts[i].x - px, pathPts[i].z - pz);
      if (d < bestD) {
        bestD = d;
        nearest = i;
      }
    }

    let poolIdx = 0;
    let distAccum = 0;
    let nextSpawn = 8;
    for (let i = nearest; i < pathPts.length - 1 && poolIdx < this.navArrowPool.length; i++) {
      const a = pathPts[i];
      const b = pathPts[i + 1];
      const segLen = Math.hypot(b.x - a.x, b.z - a.z);
      if (segLen < 0.01) continue;
      const yaw = Math.atan2(-(b.x - a.x), -(b.z - a.z));

      while (nextSpawn <= distAccum + segLen && poolIdx < this.navArrowPool.length) {
        const t = (nextSpawn - distAccum) / segLen;
        const arrow = this.navArrowPool[poolIdx];
        arrow.visible = true;
        arrow.position.set(
          a.x + (b.x - a.x) * t,
          a.y + (b.y - a.y) * t + 0.12,
          a.z + (b.z - a.z) * t
        );
        arrow.rotation.y = yaw;
        const pulse = 0.45 + 0.5 * Math.sin(timeSec * 6.5 - poolIdx * 0.7);
        (arrow.material as THREE.MeshBasicMaterial).opacity = pulse;
        poolIdx++;
        nextSpawn += 9.5;
      }
      distAccum += segLen;
      if (distAccum > 180) break;
    }
  }

  private initStopBeacon(): void {
    this.beaconColumn = new THREE.Mesh(
      new THREE.CylinderGeometry(2.2, 2.2, 22, 24, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.22,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.beaconColumn.position.y = 11;

    this.beaconRing = new THREE.Mesh(
      new THREE.RingGeometry(2.2, 2.85, 32),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide, transparent: true, opacity: 0.9 })
    );
    this.beaconRing.rotation.x = -Math.PI / 2;
    this.beaconRing.position.y = 0.09;

    this.beaconPassenger = buildHuman3D(0x38bdf8, 0x0f172a);
    this.beaconGroup.add(this.beaconColumn, this.beaconRing, this.beaconPassenger.root);
    this.beaconGroup.visible = false;
    this.scene.add(this.beaconGroup);
  }

  private syncStopBeacon(beacon: RenderStopBeacon | null, timeSec: number): void {
    if (!beacon) {
      this.beaconGroup.visible = false;
      return;
    }
    this.beaconGroup.visible = true;
    const hex = beacon.isPickup ? 0x38bdf8 : 0x22c55e;
    (this.beaconColumn.material as THREE.MeshBasicMaterial).color.setHex(hex);
    (this.beaconRing.material as THREE.MeshBasicMaterial).color.setHex(hex);
    this.beaconColumn.position.set(beacon.x, beacon.y + 11, beacon.z);
    this.beaconRing.position.set(beacon.x, beacon.y + 0.09, beacon.z);
    const pulse = 0.92 + Math.sin(timeSec * 6) * 0.14;
    this.beaconRing.scale.set(pulse, pulse, 1);

    const p = this.beaconPassenger;
    p.root.visible = beacon.passengerVisible;
    p.root.position.set(beacon.passengerX, beacon.y, beacon.passengerZ);
    p.rightArm.rotation.z = beacon.passengerWaving
      ? 2.5 + Math.sin(timeSec * 9) * 0.45
      : Math.sin(beacon.passengerWalkPhase) * 0.55;
    p.leftLeg.rotation.x = Math.sin(beacon.passengerWalkPhase) * 0.6;
    p.rightLeg.rotation.x = -Math.sin(beacon.passengerWalkPhase) * 0.6;
  }

  private syncTraffic(traffic: RenderNpcCar[]): void {
    const alive = new Set<number>();
    for (const npc of traffic) {
      alive.add(npc.id);
      let item = this.trafficMeshes.get(npc.id);
      if (!item) {
        item = buildDetailedTrafficCar3D(npc.spec);
        this.scene.add(item.root);
        this.trafficMeshes.set(npc.id, item);
      }
      item.root.position.set(npc.x, npc.y, npc.z);
      item.root.rotation.y = npc.heading;
      item.brakeLightMat.emissiveIntensity = npc.braking ? 3.2 : 0.4;
    }
    for (const [id, item] of this.trafficMeshes.entries()) {
      if (!alive.has(id)) {
        this.scene.remove(item.root);
        this.trafficMeshes.delete(id);
      }
    }
  }

  private syncPedestrians(peds: RenderPedestrian[]): void {
    const alive = new Set<number>();
    for (const ped of peds) {
      alive.add(ped.id);
      let rig = this.pedMeshes.get(ped.id);
      if (!rig) {
        rig = buildHuman3D(ped.shirtColor);
        this.scene.add(rig.root);
        this.pedMeshes.set(ped.id, rig);
      }
      rig.root.position.set(ped.x, ped.y, ped.z);
      rig.root.rotation.y = ped.heading;
      const swing = Math.sin(ped.walkPhase) * 0.58;
      rig.leftLeg.rotation.x = swing;
      rig.rightLeg.rotation.x = -swing;
      rig.leftArm.rotation.x = -swing * 0.7;
      rig.rightArm.rotation.x = swing * 0.7;
    }
    for (const [id, rig] of this.pedMeshes.entries()) {
      if (!alive.has(id)) {
        this.scene.remove(rig.root);
        this.pedMeshes.delete(id);
      }
    }
  }

  private syncTrafficLights(lights: RenderIntersectionLight[]): void {
    for (const l of lights) {
      const m = this.lightMats.get(l.nodeId);
      if (!m) continue;
      m.nsRed.emissiveIntensity = l.nsState === 'red' ? 3.2 : 0;
      m.nsYellow.emissiveIntensity = l.nsState === 'yellow' ? 3.2 : 0;
      m.nsGreen.emissiveIntensity = l.nsState === 'green' ? 3.2 : 0;
      m.ewRed.emissiveIntensity = l.ewState === 'red' ? 3.2 : 0;
      m.ewYellow.emissiveIntensity = l.ewState === 'yellow' ? 3.2 : 0;
      m.ewGreen.emissiveIntensity = l.ewState === 'green' ? 3.2 : 0;
    }
  }
}
