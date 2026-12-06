import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type {
  BoardingStatus,
  CameraViewMode,
  CarDefinition,
  GearShift,
  MapZoneConfig,
  TimePeriodConfig,
  WeatherType,
} from '../types';
import type { TrafficCarSpec } from '../core/trafficModel';
import {
  buildCockpit3D,
  buildPassenger3D,
  buildPlayerCar3D,
  buildSpeedCamera3D,
  buildTrafficCar3D,
  buildTrafficLightGantry3D,
  createBuildingTexture,
  createRoadTexture,
  type CockpitRig,
  type Passenger3DRig,
  type PlayerCarMeshRig,
} from './SceneFactory3D';

export interface RenderTraffic3D {
  id: number;
  spec: TrafficCarSpec;
  xMeters: number;
  worldMeters: number;
  yaw: number;
  braking: boolean;
  turnSignal: -1 | 0 | 1;
}

export interface RenderIntersection3D {
  id: number;
  worldMeters: number;
  state: 'green' | 'yellow' | 'red';
  countdown: number;
}

export interface RenderCamera3D {
  id: number;
  worldMeters: number;
  side: 'left' | 'right';
  flashAlpha: number;
}

export interface RenderStop3D {
  worldMeters: number;
  isPickup: boolean;
  label: string;
  /** 0 = 站在路边挥手，0..1 = 走向右侧车门，1 = 已上车消失 */
  passengerWalkProgress: number;
  passengerVisible: boolean;
}

export interface Render3DFrameState {
  timeSec: number;
  cameraMode: CameraViewMode;
  playerXMeters: number;
  playerWorldMeters: number;
  playerSpeedKmh: number;
  signedSpeedKmh: number;
  playerYaw: number;
  playerPitch: number;
  playerRoll: number;
  steerAngleRad: number;
  gear: GearShift;
  braking: boolean;
  nitroActive: boolean;
  doorsLocked: boolean;
  doorOpenAmount: number; // 0..1
  wipersOn: boolean;
  boardingStatus: BoardingStatus;
  targetLabel: string;
  distanceRemaining: number;
  passengerAvatar: string;
  passengerMood: string;
  traffic: RenderTraffic3D[];
  intersections: RenderIntersection3D[];
  cameras: RenderCamera3D[];
  stopMarker: RenderStop3D | null;
  shakeOffsetX: number;
  shakeOffsetY: number;
  shakeRoll: number;
  cameraFlashAlpha: number;
  damageFlashAlpha: number;
}

interface SceneryChunk {
  group: THREE.Group;
  zMeters: number;
}

/**
 * 真 3D WebGL 双视角渲染引擎（Three.js PBR）
 * 支持：
 * - 第一人称沉浸式驾驶舱视角（车内方向盘/液晶仪表/手机支架/后视镜/雨刮/A柱/引擎盖）
 * - 第三人称车外追尾视角（完整 3D 车体、可转车轮、真实开门铰链、氮气尾焰、尾灯）
 */
export class DrivingRenderer3D {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private overlayFlashEl: HTMLElement | null;

  private sunLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private roadMesh!: THREE.Mesh;
  private roadTexture!: THREE.CanvasTexture;
  private groundMesh!: THREE.Mesh;
  private waterMesh: THREE.Mesh | null = null;
  private rainPoints: THREE.Points | null = null;

  private playerCarRig!: PlayerCarMeshRig;
  private cockpitRig!: CockpitRig;
  private sceneryChunks: SceneryChunk[] = [];
  private trafficMeshes = new Map<
    number,
    {
      root: THREE.Group;
      brakeLightMat: THREE.MeshStandardMaterial;
      leftSignalMat: THREE.MeshStandardMaterial;
      rightSignalMat: THREE.MeshStandardMaterial;
    }
  >();
  private intersectionMeshes = new Map<
    number,
    {
      root: THREE.Group;
      redMat: THREE.MeshStandardMaterial;
      yellowMat: THREE.MeshStandardMaterial;
      greenMat: THREE.MeshStandardMaterial;
    }
  >();
  private cameraMeshes = new Map<
    number,
    { root: THREE.Group; flashLight: THREE.PointLight; lensMat: THREE.MeshStandardMaterial }
  >();
  private stopPassengerRig: Passenger3DRig | null = null;
  private currentStopIsPickup: boolean | null = null;

  private zone!: MapZoneConfig;
  private period!: TimePeriodConfig;
  private weather: WeatherType = 'clear';
  private roadWidthMeters = 14.0;
  private currentCamMode: CameraViewMode = 'cockpit';
  private chaseCamPos = new THREE.Vector3(0, 3.8, 7.2);
  private lastDashDrawSec = -1;
  private wheelSpinRad = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.container = canvas.parentElement ?? document.body;
    this.overlayFlashEl = document.getElementById('drive-screen-flash');

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = false; // 移动端优先 60fps 极致流畅

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(62, 9 / 16, 0.1, 280);

    // 使用 RoomEnvironment 生成轻量化 PBR 反射环境，让 3D 车漆拥有逼真清漆光泽
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.scene.environment = pmrem.fromScene(roomEnv, 0.04).texture;
    this.scene.environmentIntensity = 0.65;
    roomEnv.dispose();
    pmrem.dispose();

    this.resize();
  }

  public resize(): void {
    const rect = this.container.getBoundingClientRect();
    const w = Math.max(300, Math.round(rect.width || 420));
    const h = Math.max(500, Math.round(rect.height || 760));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /** 为每一局新订单初始化对应城市区域、昼夜时段、天气和玩家座驾的完整 3D 场景 */
  public setupTripScene(
    zone: MapZoneConfig,
    period: TimePeriodConfig,
    weather: WeatherType,
    carDef: CarDefinition,
    roadWidthMeters: number
  ): void {
    this.clearDynamicEntities();
    this.zone = zone;
    this.period = period;
    this.weather = weather;
    this.roadWidthMeters = roadWidthMeters;

    // 1. 昼夜天空色 & 大气透视雾
    const skyColors: Record<TimePeriodConfig['id'], number> = {
      morning_rush: 0x93c5fd,
      midday: 0x60a5fa,
      evening_rush: 0xf97316,
      midnight: 0x070d1f,
    };
    let skyHex = skyColors[period.id];
    if (weather === 'fog') skyHex = period.isNight ? 0x1e293b : 0xcbd5e1;
    if (weather === 'rain' && !period.isNight) skyHex = 0x475569;

    this.scene.background = new THREE.Color(skyHex);
    const fogDensity = weather === 'fog' ? 0.0145 : period.isNight ? 0.0085 : 0.0062;
    this.scene.fog = new THREE.FogExp2(skyHex, fogDensity);

    // 2. 光照系统（遵循 threejs-lighting）
    if (this.sunLight) this.scene.remove(this.sunLight);
    if (this.hemiLight) this.scene.remove(this.hemiLight);

    const hemiSky = period.isNight ? 0x3b82f6 : period.id === 'evening_rush' ? 0xfdba74 : 0xdbeafe;
    const hemiGround = period.isNight ? 0x0f172a : 0x334155;
    this.hemiLight = new THREE.HemisphereLight(hemiSky, hemiGround, period.isNight ? 0.65 : 1.15);
    this.scene.add(this.hemiLight);

    const sunColor = period.isNight ? 0x93c5fd : period.id === 'evening_rush' ? 0xfb923c : 0xfffbeb;
    this.sunLight = new THREE.DirectionalLight(sunColor, period.isNight ? 0.85 : 2.25);
    this.sunLight.position.set(24, 42, 18);
    this.scene.add(this.sunLight);
    this.scene.environmentIntensity = period.isNight ? 0.42 : 0.78;

    // 3. 无限滚动的 3D 柏油主路 & 两侧地面/海域
    if (this.roadMesh) this.scene.remove(this.roadMesh);
    if (this.groundMesh) this.scene.remove(this.groundMesh);
    if (this.waterMesh) {
      this.scene.remove(this.waterMesh);
      this.waterMesh = null;
    }

    this.roadTexture = createRoadTexture(zone);
    const roadMat = new THREE.MeshStandardMaterial({
      map: this.roadTexture,
      roughness: weather === 'rain' ? 0.28 : 0.78,
      metalness: weather === 'rain' ? 0.22 : 0.04,
    });
    this.roadMesh = new THREE.Mesh(new THREE.PlaneGeometry(roadWidthMeters, 320), roadMat);
    this.roadMesh.rotation.x = -Math.PI / 2;
    this.scene.add(this.roadMesh);

    const groundColor = zone.id === 'mountain_airport' ? 0x1b3b2b : zone.id === 'coastal' ? 0xd6c6a5 : 0x262e3d;
    this.groundMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(240, 320),
      new THREE.MeshStandardMaterial({ color: groundColor, roughness: 0.92 })
    );
    this.groundMesh.rotation.x = -Math.PI / 2;
    this.groundMesh.position.y = -0.04;
    this.scene.add(this.groundMesh);

    if (zone.palette.waterSide) {
      this.waterMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(140, 320),
        new THREE.MeshStandardMaterial({
          color: new THREE.Color(zone.palette.waterSide),
          roughness: 0.16,
          metalness: 0.55,
        })
      );
      this.waterMesh.rotation.x = -Math.PI / 2;
      this.waterMesh.position.set(zone.id === 'coastal' ? roadWidthMeters / 2 + 74 : 0, -0.02, 0);
      this.scene.add(this.waterMesh);
    }

    // 4. 构建循环复用的 3D 城市建筑/路灯/椰树/山松块（覆盖前方 210m 无缝循环）
    this.buildSceneryChunks();

    // 5. 构建玩家 3D 车体模型 + 第一人称 3D 驾驶舱
    if (this.playerCarRig) this.scene.remove(this.playerCarRig.root);
    if (this.cockpitRig) this.scene.remove(this.cockpitRig.root);

    this.playerCarRig = buildPlayerCar3D(carDef);
    this.scene.add(this.playerCarRig.root);

    this.cockpitRig = buildCockpit3D(carDef);
    this.scene.add(this.cockpitRig.root);

    // 夜晚开启明亮前大灯光束，白天调柔
    for (const hl of this.playerCarRig.headlights) {
      hl.intensity = period.isNight ? 360 : weather === 'fog' ? 180 : 35;
    }

    // 6. 阵雨 3D 雨滴粒子
    if (this.rainPoints) {
      this.scene.remove(this.rainPoints);
      this.rainPoints = null;
    }
    if (weather === 'rain') {
      const count = 420;
      const positions = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        positions[i * 3] = (Math.random() - 0.5) * 26;
        positions[i * 3 + 1] = Math.random() * 14;
        positions[i * 3 + 2] = -Math.random() * 48;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      this.rainPoints = new THREE.Points(
        geo,
        new THREE.PointsMaterial({ color: 0xbae6fd, size: 0.14, transparent: true, opacity: 0.72 })
      );
      this.scene.add(this.rainPoints);
    }

    this.chaseCamPos.set(0, 3.8, 7.5);
    this.lastDashDrawSec = -1;
    this.resize();
  }

  private buildSceneryChunks(): void {
    const chunkLen = 22;
    const numChunks = 12;
    const isNightMarket = this.zone.id === 'night_market';
    const bTextures = this.zone.palette.buildingPrimary.map((c) =>
      createBuildingTexture(c, this.zone.palette.accentNeon, this.period.isNight, isNightMarket)
    );
    const curbMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.85 });
    const lampPoleMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.7, roughness: 0.3 });
    const lampBulbMat = new THREE.MeshBasicMaterial({ color: this.period.isNight ? 0xfef08a : 0xe2e8f0 });

    for (let i = 0; i < numChunks; i++) {
      const group = new THREE.Group();
      const halfW = this.roadWidthMeters / 2;

      // 两侧立体路缘石
      const curbL = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.22, chunkLen), curbMat);
      curbL.position.set(-halfW - 0.22, 0.11, 0);
      const curbR = curbL.clone();
      curbR.position.x = halfW + 0.22;
      group.add(curbL, curbR);

      // 路灯杆
      const lampL = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 6.2, 8), lampPoleMat);
      lampL.position.set(-halfW - 0.7, 3.1, 0);
      const bulbL = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.14, 0.24), lampBulbMat);
      bulbL.position.set(-halfW - 0.2, 6.1, 0);
      group.add(lampL, bulbL);

      const lampR = lampL.clone();
      lampR.position.x = halfW + 0.7;
      const bulbR = bulbL.clone();
      bulbR.position.x = halfW + 0.2;
      group.add(lampR, bulbR);

      // 两侧风格迥异的 3D 建筑 / 树林 / 桥塔
      if (this.zone.id === 'viaduct') {
        const railMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.5, roughness: 0.4 });
        const railL = new THREE.Mesh(new THREE.BoxGeometry(0.28, 1.05, chunkLen), railMat);
        railL.position.set(-halfW - 0.55, 0.55, 0);
        const railR = railL.clone();
        railR.position.x = halfW + 0.55;
        group.add(railL, railR);
      } else if (this.zone.id === 'mountain_airport') {
        for (const side of [-1, 1]) {
          for (let t = 0; t < 3; t++) {
            const tree = this.makePineTree();
            tree.position.set(side * (halfW + 3.2 + Math.random() * 5), 0, (t - 1) * 7.2);
            group.add(tree);
          }
        }
      } else {
        // 左侧大楼
        const hL = isNightMarket ? 8 + (i % 3) * 3 : 16 + ((i * 7) % 18);
        const bMatL = new THREE.MeshStandardMaterial({ map: bTextures[i % bTextures.length], roughness: 0.65 });
        const bL = new THREE.Mesh(new THREE.BoxGeometry(10, hL, chunkLen - 2.6), bMatL);
        bL.position.set(-halfW - 6.6, hL / 2, 0);
        group.add(bL);

        // 右侧：滨海区放椰树看海，其余放建筑
        if (this.zone.id === 'coastal') {
          const palm = this.makePalmTree();
          palm.position.set(halfW + 2.8, 0, 0);
          group.add(palm);
        } else {
          const hR = isNightMarket ? 7 + ((i + 1) % 3) * 3 : 15 + ((i * 11) % 20);
          const bMatR = new THREE.MeshStandardMaterial({ map: bTextures[(i + 2) % bTextures.length], roughness: 0.65 });
          const bR = new THREE.Mesh(new THREE.BoxGeometry(10, hR, chunkLen - 2.6), bMatR);
          bR.position.set(halfW + 6.6, hR / 2, 0);
          group.add(bR);
        }
      }

      const zMeters = -i * chunkLen + 22;
      group.position.z = zMeters;
      this.scene.add(group);
      this.sceneryChunks.push({ group, zMeters });
    }
  }

  private makePineTree(): THREE.Group {
    const g = new THREE.Group();
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.3, 1.8, 7),
      new THREE.MeshStandardMaterial({ color: 0x78350f })
    );
    trunk.position.y = 0.9;
    const crown = new THREE.Mesh(
      new THREE.ConeGeometry(1.75, 4.8, 8),
      new THREE.MeshStandardMaterial({ color: 0x166534, roughness: 0.85 })
    );
    crown.position.y = 3.8;
    g.add(trunk, crown);
    return g;
  }

  private makePalmTree(): THREE.Group {
    const g = new THREE.Group();
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.28, 6.2, 8),
      new THREE.MeshStandardMaterial({ color: 0x92400e })
    );
    trunk.position.y = 3.1;
    trunk.rotation.z = -0.08;
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.7 });
    for (let i = 0; i < 6; i++) {
      const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.08, 2.4), leafMat);
      leaf.position.set(0.25, 6.1, 0);
      leaf.rotation.y = (i * Math.PI) / 3;
      leaf.rotation.x = 0.35;
      g.add(leaf);
    }
    g.add(trunk);
    return g;
  }

  /** 渲染一帧 3D 世界 */
  public render(frame: Render3DFrameState): void {
    this.currentCamMode = frame.cameraMode;
    const playerZ = -frame.playerWorldMeters;

    // 1. 无限路面、地面、建筑循环滚动跟随玩家
    this.roadMesh.position.z = playerZ - 85;
    this.roadTexture.offset.y = -(frame.playerWorldMeters / 13.33);
    this.groundMesh.position.z = playerZ - 85;
    if (this.waterMesh) this.waterMesh.position.z = playerZ - 85;

    const chunkLen = 22;
    const span = this.sceneryChunks.length * chunkLen;
    for (const chunk of this.sceneryChunks) {
      while (chunk.zMeters > playerZ + 32) {
        chunk.zMeters -= span;
      }
      while (chunk.zMeters < playerZ - span + 32) {
        chunk.zMeters += span;
      }
      chunk.group.position.z = chunk.zMeters;
    }

    // 2. 更新玩家 3D 车辆状态（位置、倾角、车轮滚动、前轮转向、车门真实打开、尾灯、氮气焰）
    this.playerCarRig.root.position.set(frame.playerXMeters, 0, playerZ);
    this.playerCarRig.root.rotation.y = -frame.playerYaw;
    this.playerCarRig.bodyGroup.rotation.x = frame.playerPitch;
    this.playerCarRig.bodyGroup.rotation.z = frame.playerRoll;

    // 车轮滚动 & 前轮转向
    this.wheelSpinRad -= (frame.signedSpeedKmh / 3.6) * 0.045;
    for (const w of this.playerCarRig.wheels) {
      w.rotation.x = this.wheelSpinRad;
    }
    const wheelTurn = Math.max(-0.42, Math.min(0.42, -frame.steerAngleRad * 0.22));
    for (const piv of this.playerCarRig.frontWheelPivots) {
      piv.rotation.y = wheelTurn;
    }

    // 右侧车门平滑开合动画（最大打开 68°！）
    this.playerCarRig.rightDoorPivot.rotation.y = frame.doorOpenAmount * 1.18;

    // 刹车尾灯 & 倒车灯 & 氮气火焰
    for (const bl of this.playerCarRig.brakeLights) {
      (bl.material as THREE.MeshStandardMaterial).emissiveIntensity = frame.braking ? 3.2 : 0.35;
    }
    for (const rl of this.playerCarRig.reverseLights) {
      (rl.material as THREE.MeshStandardMaterial).emissiveIntensity = frame.gear === 'R' ? 2.6 : 0;
    }
    for (const fl of this.playerCarRig.nitroFlames) {
      fl.visible = frame.nitroActive;
      if (frame.nitroActive) {
        fl.scale.set(1, 0.75 + Math.random() * 0.55, 1);
      }
    }

    // 3. 同步所有 3D 社会车辆、红绿灯、电子眼、3D 站台乘客
    this.syncTrafficMeshes(frame);
    this.syncIntersections(frame);
    this.syncSpeedCameras(frame);
    this.syncStopPassenger(frame);

    // 4. 更新阵雨粒子跟随
    if (this.rainPoints) {
      this.rainPoints.position.set(frame.playerXMeters, 0, playerZ);
      const posAttr = this.rainPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < posAttr.count; i++) {
        let y = posAttr.getY(i) - 0.55;
        let z = posAttr.getZ(i) + (frame.playerSpeedKmh * 0.015 + 0.15);
        if (y < 0 || z > 4) {
          y = 10 + Math.random() * 4;
          z = -Math.random() * 44;
        }
        posAttr.setY(i, y);
        posAttr.setZ(i, z);
      }
      posAttr.needsUpdate = true;
    }

    // 5. 切换并定位第一人称 3D 驾驶舱 / 第三人称车外追尾摄像机
    const isCockpit = this.currentCamMode === 'cockpit';
    this.cockpitRig.root.visible = isCockpit;
    this.playerCarRig.bodyGroup.visible = !isCockpit; // 车内视角不遮挡车壳，只用专属高精度驾驶舱！

    const targetFov = isCockpit
      ? 78 + Math.min(8, frame.playerSpeedKmh * 0.045) + (frame.nitroActive ? 6 : 0)
      : 62 + Math.min(12, frame.playerSpeedKmh * 0.07) + (frame.nitroActive ? 8 : 0);
    if (Math.abs(this.camera.fov - targetFov) > 0.1) {
      this.camera.fov += (targetFov - this.camera.fov) * 0.12;
      this.camera.updateProjectionMatrix();
    }

    if (isCockpit) {
      // 驾驶座头部位置（9:16 竖屏黄金车内构图，确保 3D 方向盘/仪表/手机支架/A柱/后视镜全部完美呈现在安全视窗！）
      const eyeX = frame.playerXMeters - 0.14 + frame.shakeOffsetX * 0.012;
      const eyeY = 1.48 + frame.shakeOffsetY * 0.01 + Math.sin(frame.timeSec * 14) * Math.min(0.005, frame.playerSpeedKmh * 0.00007);
      const eyeZ = playerZ - 0.08;

      this.camera.position.set(eyeX, eyeY, eyeZ);
      this.camera.rotation.set(
        -0.05 + frame.playerPitch * 0.55,
        -frame.playerYaw * 0.9,
        frame.playerRoll * 0.75 + frame.shakeRoll * 0.55,
        'YXZ'
      );

      // 让 3D 驾驶舱紧贴相机坐标系
      this.cockpitRig.root.position.copy(this.camera.position);
      this.cockpitRig.root.rotation.copy(this.camera.rotation);

      // 3D 方向盘随玩家操作同步大角度旋转！
      this.cockpitRig.steeringWheel.rotation.z = -frame.steerAngleRad * 1.45;

      // 3D 双雨刮器摆动
      const wiperAngle = frame.wipersOn
        ? -1.28 + (Math.sin(frame.timeSec * 5.2) * 0.5 + 0.5) * 1.48
        : -1.28;
      this.cockpitRig.wiperLeft.rotation.z = wiperAngle;
      this.cockpitRig.wiperRight.rotation.z = wiperAngle;

      // 车内门锁 LED 指示灯（绿色已落锁 / 橙红未锁）
      (this.cockpitRig.doorLockLed.material as THREE.MeshBasicMaterial).color.setHex(
        frame.doorsLocked ? 0x22c55e : 0xf43f5e
      );

      // 节流刷新 3D 液晶仪表盘、手机导航屏与后视镜画布（约 12Hz）
      if (frame.timeSec - this.lastDashDrawSec >= 0.08) {
        this.lastDashDrawSec = frame.timeSec;
        this.drawCockpitScreens(frame);
      }
    } else {
      // 第三人称高机位追尾视角：将整辆 3D 座驾稳稳托举在底部中控操作栏正上方，车轮、尾灯、车门开合纤毫毕现！
      const desiredX = frame.playerXMeters + frame.playerYaw * 1.6;
      const desiredY = 5.45 + (frame.nitroActive ? -0.2 : 0);
      const desiredZ = playerZ + 10.6 + (frame.nitroActive ? 0.75 : 0);

      this.chaseCamPos.x += (desiredX - this.chaseCamPos.x) * 0.14;
      this.chaseCamPos.y += (desiredY - this.chaseCamPos.y) * 0.12;
      this.chaseCamPos.z += (desiredZ - this.chaseCamPos.z) * 0.25;

      this.camera.position.set(
        this.chaseCamPos.x + frame.shakeOffsetX * 0.025,
        this.chaseCamPos.y + frame.shakeOffsetY * 0.02,
        this.chaseCamPos.z
      );
      this.camera.lookAt(frame.playerXMeters, -0.35, playerZ - 11.5);
      this.camera.rotation.z += frame.shakeRoll * 0.45;
    }

    // 6. 闪拍白光 & 撞击红闪 DOM 覆层
    if (this.overlayFlashEl) {
      if (frame.cameraFlashAlpha > 0.02) {
        this.overlayFlashEl.style.background = `rgba(255,255,255,${frame.cameraFlashAlpha * 0.82})`;
      } else if (frame.damageFlashAlpha > 0.02) {
        this.overlayFlashEl.style.background = `rgba(239,68,68,${frame.damageFlashAlpha * 0.42})`;
      } else {
        this.overlayFlashEl.style.background = 'transparent';
      }
    }

    this.renderer.render(this.scene, this.camera);
  }

  /** 实时绘制车内 3D 液晶仪表屏、手机接单导航屏与车内后视镜 */
  private drawCockpitScreens(frame: Render3DFrameState): void {
    // A. 3D 液晶仪表盘
    const dctx = this.cockpitRig.dashCtx;
    dctx.fillStyle = '#050b16';
    dctx.fillRect(0, 0, 256, 128);

    // 转速弧条
    const rpmPct = Math.min(1, frame.playerSpeedKmh / 140);
    dctx.fillStyle = '#1e293b';
    dctx.fillRect(14, 16, 228, 12);
    dctx.fillStyle = frame.nitroActive ? '#38bdf8' : rpmPct > 0.78 ? '#f43f5e' : '#22c55e';
    dctx.fillRect(14, 16, 228 * rpmPct, 12);

    // 居中数字时速
    dctx.fillStyle = '#f8fafc';
    dctx.font = 'bold 54px monospace';
    dctx.textAlign = 'center';
    dctx.fillText(`${Math.round(frame.playerSpeedKmh)}`, 128, 86);
    dctx.font = '16px sans-serif';
    dctx.fillStyle = '#94a3b8';
    dctx.fillText('km/h', 128, 108);

    // 左侧档位指示
    dctx.fillStyle = frame.gear === 'R' ? '#f43f5e' : frame.gear === 'P' ? '#facc15' : '#38bdf8';
    dctx.font = 'bold 34px monospace';
    dctx.fillText(frame.gear, 36, 84);

    // 右侧门锁状态
    dctx.font = 'bold 18px sans-serif';
    dctx.fillStyle = frame.doorsLocked ? '#4ade80' : '#fb7185';
    dctx.fillText(frame.doorsLocked ? '🔒已锁' : '🔓解锁', 214, 82);
    this.cockpitRig.dashTexture.needsUpdate = true;

    // B. 右侧车载网约车手机导航屏
    const pctx = this.cockpitRig.phoneCtx;
    pctx.fillStyle = '#0f172a';
    pctx.fillRect(0, 0, 160, 280);
    pctx.fillStyle = '#1e3a5f';
    pctx.fillRect(10, 14, 140, 155);
    // 发光路线箭头
    pctx.strokeStyle = '#38bdf8';
    pctx.lineWidth = 10;
    pctx.beginPath();
    pctx.moveTo(80, 150);
    pctx.lineTo(80, 42);
    pctx.stroke();
    pctx.fillStyle = '#4ade80';
    pctx.beginPath();
    pctx.moveTo(80, 22);
    pctx.lineTo(54, 58);
    pctx.lineTo(106, 58);
    pctx.closePath();
    pctx.fill();

    pctx.fillStyle = '#f8fafc';
    pctx.font = 'bold 24px sans-serif';
    pctx.textAlign = 'center';
    pctx.fillText(`${frame.distanceRemaining}m`, 80, 206);
    pctx.font = '16px sans-serif';
    pctx.fillStyle = '#fde047';
    pctx.fillText(frame.targetLabel.slice(0, 8), 80, 240);
    this.cockpitRig.phoneTexture.needsUpdate = true;

    // C. 车内后视镜（显示后排乘客动态表情！）
    const mctx = this.cockpitRig.mirrorCtx;
    mctx.fillStyle = '#141e33';
    mctx.fillRect(0, 0, 256, 80);
    mctx.strokeStyle = '#38bdf8';
    mctx.lineWidth = 3;
    mctx.strokeRect(3, 3, 250, 74);
    mctx.fillStyle = '#e2e8f0';
    mctx.font = 'bold 22px sans-serif';
    mctx.textAlign = 'center';
    mctx.textBaseline = 'middle';
    mctx.fillText(`${frame.passengerAvatar} ${frame.passengerMood}`, 128, 42);
    this.cockpitRig.mirrorTexture.needsUpdate = true;
  }

  private syncTrafficMeshes(frame: Render3DFrameState): void {
    const activeIds = new Set<number>();
    const blinkOn = Math.floor(frame.timeSec * 8) % 2 === 0;

    for (const npc of frame.traffic) {
      activeIds.add(npc.id);
      let entry = this.trafficMeshes.get(npc.id);
      if (!entry) {
        entry = buildTrafficCar3D(npc.spec);
        this.scene.add(entry.root);
        this.trafficMeshes.set(npc.id, entry);
      }
      entry.root.position.set(npc.xMeters, 0, -npc.worldMeters);
      entry.root.rotation.y = -npc.yaw;
      entry.brakeLightMat.emissiveIntensity = npc.braking ? 2.8 : 0.35;
      entry.leftSignalMat.emissiveIntensity = npc.turnSignal < 0 && blinkOn ? 2.5 : 0;
      entry.rightSignalMat.emissiveIntensity = npc.turnSignal > 0 && blinkOn ? 2.5 : 0;
    }

    for (const [id, entry] of this.trafficMeshes.entries()) {
      if (!activeIds.has(id)) {
        this.scene.remove(entry.root);
        this.trafficMeshes.delete(id);
      }
    }
  }

  private syncIntersections(frame: Render3DFrameState): void {
    const activeIds = new Set<number>();
    for (const inter of frame.intersections) {
      if (Math.abs(inter.worldMeters - frame.playerWorldMeters) > 220) continue;
      activeIds.add(inter.id);
      let entry = this.intersectionMeshes.get(inter.id);
      if (!entry) {
        entry = buildTrafficLightGantry3D(this.roadWidthMeters);
        entry.root.position.set(0, 0, -inter.worldMeters);
        this.scene.add(entry.root);
        this.intersectionMeshes.set(inter.id, entry);
      }
      entry.redMat.emissiveIntensity = inter.state === 'red' ? 3.2 : 0;
      entry.yellowMat.emissiveIntensity = inter.state === 'yellow' ? 3.2 : 0;
      entry.greenMat.emissiveIntensity = inter.state === 'green' ? 3.2 : 0;
    }

    for (const [id, entry] of this.intersectionMeshes.entries()) {
      if (!activeIds.has(id)) {
        this.scene.remove(entry.root);
        this.intersectionMeshes.delete(id);
      }
    }
  }

  private syncSpeedCameras(frame: Render3DFrameState): void {
    const activeIds = new Set<number>();
    const blink = Math.sin(frame.timeSec * 10) > 0;
    for (const cam of frame.cameras) {
      if (Math.abs(cam.worldMeters - frame.playerWorldMeters) > 200) continue;
      activeIds.add(cam.id);
      let entry = this.cameraMeshes.get(cam.id);
      if (!entry) {
        entry = buildSpeedCamera3D(cam.side, this.roadWidthMeters);
        entry.root.position.set(0, 0, -cam.worldMeters);
        this.scene.add(entry.root);
        this.cameraMeshes.set(cam.id, entry);
      }
      entry.lensMat.emissiveIntensity = blink ? 2.4 : 0.4;
      entry.flashLight.intensity = cam.flashAlpha * 500;
    }

    for (const [id, entry] of this.cameraMeshes.entries()) {
      if (!activeIds.has(id)) {
        this.scene.remove(entry.root);
        this.cameraMeshes.delete(id);
      }
    }
  }

  private syncStopPassenger(frame: Render3DFrameState): void {
    if (!frame.stopMarker) {
      if (this.stopPassengerRig) this.stopPassengerRig.root.visible = false;
      return;
    }

    if (!this.stopPassengerRig || this.currentStopIsPickup !== frame.stopMarker.isPickup) {
      if (this.stopPassengerRig) this.scene.remove(this.stopPassengerRig.root);
      this.stopPassengerRig = buildPassenger3D(frame.stopMarker.isPickup);
      this.currentStopIsPickup = frame.stopMarker.isPickup;
      this.scene.add(this.stopPassengerRig.root);
    }

    const rig = this.stopPassengerRig;
    rig.root.visible = true;
    const baseSideX = this.roadWidthMeters / 2 + 1.1;
    const carRightX = frame.playerXMeters + 1.25;
    const walkT = frame.stopMarker.passengerWalkProgress;

    // 光柱固定在右侧车道停靠区，3D 乘客在路边挥手并在解锁后走近/离开车门！
    rig.root.position.set(baseSideX, 0, -frame.stopMarker.worldMeters);
    const bodyXOffset = frame.stopMarker.passengerVisible
      ? (carRightX - baseSideX) * walkT
      : 0;
    const zOffset = frame.stopMarker.passengerVisible
      ? (-frame.playerWorldMeters - -frame.stopMarker.worldMeters) * walkT
      : 0;

    for (const part of [rig.head, rig.leftArm, rig.rightArm, rig.leftLeg, rig.rightLeg]) {
      part.visible = frame.stopMarker.passengerVisible;
    }
    // 挥手 & 迈步小跑动画
    const wave = Math.sin(frame.timeSec * 8) * 0.45;
    rig.rightArm.rotation.z = walkT > 0.05 ? Math.sin(frame.timeSec * 14) * 0.5 : 2.5 + wave;
    rig.leftLeg.rotation.x = walkT > 0.05 ? Math.sin(frame.timeSec * 14) * 0.65 : 0;
    rig.rightLeg.rotation.x = walkT > 0.05 ? -Math.sin(frame.timeSec * 14) * 0.65 : 0;

    // 仅偏移乘客身体子部件，保留发光停车区在原地
    rig.root.children.forEach((child) => {
      if (child !== rig.beaconBeam && child !== rig.ringMesh) {
        child.visible = frame.stopMarker!.passengerVisible;
        child.position.z = zOffset;
      }
    });
    rig.head.position.x = bodyXOffset;
    rig.leftArm.position.x = -0.29 + bodyXOffset;
    rig.rightArm.position.x = 0.29 + bodyXOffset;
    rig.leftLeg.position.x = -0.11 + bodyXOffset;
    rig.rightLeg.position.x = 0.11 + bodyXOffset;
    // torso 是第 1 个子物体
    if (rig.root.children[1]) {
      rig.root.children[1].position.x = bodyXOffset;
    }

    // 停靠光环呼吸脉冲
    const pulse = 0.92 + Math.sin(frame.timeSec * 6) * 0.12;
    rig.ringMesh.scale.set(pulse, pulse, 1);
  }

  private clearDynamicEntities(): void {
    for (const c of this.sceneryChunks) this.scene.remove(c.group);
    this.sceneryChunks = [];
    for (const t of this.trafficMeshes.values()) this.scene.remove(t.root);
    this.trafficMeshes.clear();
    for (const i of this.intersectionMeshes.values()) this.scene.remove(i.root);
    this.intersectionMeshes.clear();
    for (const c of this.cameraMeshes.values()) this.scene.remove(c.root);
    this.cameraMeshes.clear();
    if (this.stopPassengerRig) {
      this.scene.remove(this.stopPassengerRig.root);
      this.stopPassengerRig = null;
      this.currentStopIsPickup = null;
    }
  }
}
