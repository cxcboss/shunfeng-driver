import * as THREE from 'three';
import type { CarDefinition, MapZoneConfig } from '../types';
import type { TrafficCarSpec } from '../core/trafficModel';

/** 玩家 3D 车辆外观模型引用（第三人称车外视角使用） */
export interface PlayerCarMeshRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  wheels: THREE.Mesh[];
  frontWheelPivots: THREE.Group[];
  rightDoorPivot: THREE.Group;
  brakeLights: THREE.Mesh[];
  reverseLights: THREE.Mesh[];
  nitroFlames: THREE.Mesh[];
  headlights: THREE.SpotLight[];
}

/** 玩家 3D 第一人称车内驾驶舱模型引用 */
export interface CockpitRig {
  root: THREE.Group;
  steeringWheel: THREE.Group;
  wiperLeft: THREE.Group;
  wiperRight: THREE.Group;
  dashCanvas: HTMLCanvasElement;
  dashCtx: CanvasRenderingContext2D;
  dashTexture: THREE.CanvasTexture;
  phoneCanvas: HTMLCanvasElement;
  phoneCtx: CanvasRenderingContext2D;
  phoneTexture: THREE.CanvasTexture;
  mirrorCanvas: HTMLCanvasElement;
  mirrorCtx: CanvasRenderingContext2D;
  mirrorTexture: THREE.CanvasTexture;
  doorLockLed: THREE.Mesh;
  hoodMesh: THREE.Mesh;
  ambientStrip: THREE.Mesh;
}

/** 3D 立体乘客小人模型引用 */
export interface Passenger3DRig {
  root: THREE.Group;
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  head: THREE.Mesh;
  beaconBeam: THREE.Mesh;
  ringMesh: THREE.Mesh;
}

/** 创建带车道标线与细颗粒沥青质感的程序化道路贴图 */
export function createRoadTexture(zone: MapZoneConfig): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // 沥青底色
  ctx.fillStyle = zone.palette.asphalt;
  ctx.fillRect(0, 0, 512, 512);

  // 细微沥青颗粒噪点（提升高速穿行的真实速度感）
  for (let i = 0; i < 2400; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.08)';
    ctx.fillRect(x, y, 2, 3);
  }

  // 每条车道轻微轮胎压痕深色带
  const lanePx = 512 / zone.lanes;
  for (let l = 0; l < zone.lanes; l++) {
    const cx = (l + 0.5) * lanePx;
    ctx.fillStyle = 'rgba(0,0,0,0.09)';
    ctx.fillRect(cx - lanePx * 0.24, 0, lanePx * 0.14, 512);
    ctx.fillRect(cx + lanePx * 0.1, 0, lanePx * 0.14, 512);
  }

  // 两侧白色/黄色边实线
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(8, 0, 7, 512);
  ctx.fillRect(497, 0, 7, 512);

  // 车道虚线
  ctx.fillStyle = zone.palette.laneLine;
  for (let l = 1; l < zone.lanes; l++) {
    const lx = l * lanePx - 3;
    ctx.fillRect(lx, 30, 6, 175);
    ctx.fillRect(lx, 286, 6, 175);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 24);
  tex.anisotropy = 8;
  return tex;
}

/** 创建城市建筑立面贴图（支持昼夜发光窗格与接地气夜市霓虹招牌） */
export function createBuildingTexture(baseColor: string, accentNeon: string, isNight: boolean, isNightMarket: boolean): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, 256, 512);

  // 水平楼层线条
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  for (let y = 0; y < 512; y += 32) {
    ctx.fillRect(0, y, 256, 3);
  }

  // 发光窗户矩阵
  for (let row = 1; row < 15; row++) {
    for (let col = 0; col < 5; col++) {
      const lit = isNight ? Math.random() > 0.34 : Math.random() > 0.7;
      if (lit) {
        ctx.fillStyle = isNight
          ? Math.random() > 0.25
            ? 'rgba(254, 243, 199, 0.88)'
            : accentNeon
          : 'rgba(186, 230, 253, 0.65)';
      } else {
        ctx.fillStyle = 'rgba(15, 23, 42, 0.68)';
      }
      ctx.fillRect(16 + col * 46, row * 32 + 7, 30, 18);
    }
  }

  // 底层商铺招牌（夜市或商业街极有烟火气）
  ctx.fillStyle = isNightMarket ? '#7f1d1d' : '#1e293b';
  ctx.fillRect(0, 446, 256, 66);
  ctx.fillStyle = isNightMarket ? '#facc15' : accentNeon;
  ctx.fillRect(10, 452, 236, 4);

  const signs = isNightMarket
    ? ['老王小龙虾', '凌晨烧烤摊', '24H 便利店', '东北烤冷面', '重庆老火锅']
    : ['星耀国际', '咖啡 COFFEE', '24H 便利', '金融中心', '精品酒店'];
  const label = signs[Math.floor(Math.random() * signs.length)];
  ctx.font = 'bold 24px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = isNightMarket ? '#fef08a' : '#e0f2fe';
  ctx.fillText(label, 128, 484);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** 构建玩家 3D 立体车辆外观模型（支持 6 款不同造型与右侧车门真实开合！） */
export function buildPlayerCar3D(car: CarDefinition): PlayerCarMeshRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const isVan = car.styleTag === 'van';
  const isSupercar = car.styleTag === 'supercar';
  const isTaxi = car.styleTag === 'taxi';
  const isLuxury = car.styleTag === 'luxury';

  const paintMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(car.bodyColor),
    metalness: isSupercar || isLuxury ? 0.55 : 0.25,
    roughness: isSupercar || isLuxury ? 0.18 : 0.3,
    clearcoat: 0.9,
    clearcoatRoughness: 0.12,
  });

  const accentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(car.accentColor),
    metalness: 0.4,
    roughness: 0.35,
  });

  const darkTrimMat = new THREE.MeshStandardMaterial({
    color: 0x111827,
    roughness: 0.7,
    metalness: 0.2,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0f172a,
    metalness: 0.1,
    roughness: 0.08,
    transmission: 0.25,
    transparent: true,
    opacity: 0.86,
  });

  const bodyW = isSupercar ? 2.02 : 1.9;
  const bodyH = isVan ? 0.72 : isSupercar ? 0.48 : 0.58;
  const bodyL = isLuxury ? 4.7 : isSupercar ? 4.5 : 4.35;

  // 车底柔和接触阴影（Contact Shadow，让 3D 车辆稳稳贴合地面）
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 128;
  shadowCanvas.height = 128;
  const sctx = shadowCanvas.getContext('2d')!;
  const grad = sctx.createRadialGradient(64, 64, 14, 64, 64, 60);
  grad.addColorStop(0, 'rgba(0,0,0,0.68)');
  grad.addColorStop(0.65, 'rgba(0,0,0,0.34)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  sctx.fillStyle = grad;
  sctx.fillRect(0, 0, 128, 128);
  const shadowTex = new THREE.CanvasTexture(shadowCanvas);
  const contactShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(bodyW * 1.48, bodyL * 1.24),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.04;
  root.add(contactShadow);

  // 下车身主体 + 略收窄流线引擎盖
  const lowerBody = new THREE.Mesh(new THREE.BoxGeometry(bodyW, bodyH, bodyL), paintMat);
  lowerBody.position.set(0, 0.36 + bodyH / 2, 0);
  bodyGroup.add(lowerBody);

  // 引擎盖/车顶腰线装饰条
  const stripe = new THREE.Mesh(
    new THREE.BoxGeometry(isSupercar ? 0.42 : bodyW + 0.03, 0.07, bodyL - 0.12),
    accentMat
  );
  stripe.position.set(0, isSupercar ? 0.36 + bodyH + 0.02 : 0.66, 0);
  bodyGroup.add(stripe);

  // 流线梯形座舱（使用 4 边棱台 CylinderGeometry 做出倾斜前后挡风玻璃，告别方块感！）
  const cabinH = isVan ? 0.78 : isSupercar ? 0.44 : 0.58;
  const cabinZ = isVan ? 0.12 : 0.2;
  const cabinGeo = new THREE.CylinderGeometry(0.62, 0.88, cabinH, 4, 1);
  cabinGeo.rotateY(Math.PI / 4);
  cabinGeo.scale(bodyW * 0.74, 1, (isVan ? 2.55 : isSupercar ? 1.55 : 1.92));
  const cabin = new THREE.Mesh(cabinGeo, glassMat);
  cabin.position.set(0, 0.36 + bodyH + cabinH / 2 - 0.04, cabinZ);
  bodyGroup.add(cabin);

  // 车顶金属盖板 + 鲨鱼鳍天线
  const roof = new THREE.Mesh(
    new THREE.BoxGeometry(bodyW * 0.72, 0.06, isVan ? 2.2 : isSupercar ? 1.15 : 1.5),
    paintMat
  );
  roof.position.set(0, 0.36 + bodyH + cabinH - 0.04, isVan ? 0.12 : 0.2);
  const fin = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.18, 4), darkTrimMat);
  fin.position.set(0, 0.36 + bodyH + cabinH + 0.06, isVan ? 0.85 : 0.72);
  fin.rotation.x = -0.35;
  bodyGroup.add(roof, fin);

  // 左右外后视镜（立体细节瞬间提神！）
  for (const sx of [-1, 1]) {
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, 0.14), paintMat);
    mirror.position.set(sx * (bodyW / 2 + 0.1), 0.36 + bodyH + 0.14, -0.58);
    bodyGroup.add(mirror);
  }

  // 后扩散器 & 双出镀铬排气管
  const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(bodyW + 0.04, 0.22, 0.2), darkTrimMat);
  rearBumper.position.set(0, 0.42, bodyL / 2 + 0.02);
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.15 });
  const exhaustL = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.18, 10), chromeMat);
  exhaustL.rotation.x = Math.PI / 2;
  exhaustL.position.set(-0.52, 0.36, bodyL / 2 + 0.1);
  const exhaustR = exhaustL.clone();
  exhaustR.position.x = 0.52;
  bodyGroup.add(rearBumper, exhaustL, exhaustR);

  // 独立右侧车门（带真实铰链枢轴，按解锁键可向外打开！）
  const rightDoorPivot = new THREE.Group();
  rightDoorPivot.position.set(bodyW / 2 + 0.01, 0.38 + bodyH / 2, -0.42);
  const rightDoorPanel = new THREE.Mesh(new THREE.BoxGeometry(0.08, bodyH * 0.92, 1.05), paintMat);
  rightDoorPanel.position.set(0, 0, 0.52);
  const doorHandle = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.05, 0.18), darkTrimMat);
  doorHandle.position.set(0.04, 0.12, 0.82);
  rightDoorPivot.add(rightDoorPanel, doorHandle);
  bodyGroup.add(rightDoorPivot);

  // 出租车专属发光 TAXI 顶灯
  if (isTaxi) {
    const signMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xfacc15,
      emissiveIntensity: 1.6,
    });
    const taxiSign = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.22, 0.26), signMat);
    taxiSign.position.set(0, 0.38 + bodyH + cabinH + 0.12, cabinZ - 0.1);
    bodyGroup.add(taxiSign);
  }

  // 超跑大尾翼
  if (isSupercar) {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(bodyW + 0.08, 0.06, 0.32), darkTrimMat);
    wing.position.set(0, 0.38 + bodyH + 0.26, bodyL / 2 - 0.28);
    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.26, 0.16), darkTrimMat);
    legL.position.set(-0.55, 0.38 + bodyH + 0.12, bodyL / 2 - 0.28);
    const legR = legL.clone();
    legR.position.x = 0.55;
    bodyGroup.add(wing, legL, legR);
  }

  // 前保险杠 & 散热格栅
  const bumper = new THREE.Mesh(new THREE.BoxGeometry(bodyW + 0.06, 0.26, 0.22), darkTrimMat);
  bumper.position.set(0, 0.44, -bodyL / 2 - 0.02);
  bodyGroup.add(bumper);

  // 前大灯灯珠 + 实际照亮路面的双 SpotLight
  const headMat = new THREE.MeshStandardMaterial({
    color: 0xfef9c3,
    emissive: 0xfef08a,
    emissiveIntensity: 2.2,
  });
  const headL = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.16, 0.08), headMat);
  headL.position.set(-bodyW * 0.32, 0.68, -bodyL / 2 - 0.03);
  const headR = headL.clone();
  headR.position.x = bodyW * 0.32;
  bodyGroup.add(headL, headR);

  const headlights: THREE.SpotLight[] = [];
  for (const sx of [-0.6, 0.6]) {
    const spot = new THREE.SpotLight(0xfff4d2, 220, 58, Math.PI / 5.2, 0.55, 1.5);
    spot.position.set(sx, 0.72, -bodyL / 2);
    spot.target.position.set(sx * 1.3, 0, -bodyL / 2 - 22);
    bodyGroup.add(spot, spot.target);
    headlights.push(spot);
  }

  // 刹车高亮红尾灯 & 倒车白灯
  const brakeLights: THREE.Mesh[] = [];
  const reverseLights: THREE.Mesh[] = [];
  for (const sx of [-bodyW * 0.33, bodyW * 0.33]) {
    const bMat = new THREE.MeshStandardMaterial({
      color: 0x991b1b,
      emissive: 0xef4444,
      emissiveIntensity: 0.4,
    });
    const bl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.15, 0.08), bMat);
    bl.position.set(sx, 0.72, bodyL / 2 + 0.03);
    bodyGroup.add(bl);
    brakeLights.push(bl);

    const rMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      emissive: 0xffffff,
      emissiveIntensity: 0,
    });
    const rl = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.1, 0.08), rMat);
    rl.position.set(sx * 0.58, 0.56, bodyL / 2 + 0.03);
    bodyGroup.add(rl);
    reverseLights.push(rl);
  }

  // 车牌（沪A·老司机）
  const plateMat = new THREE.MeshStandardMaterial({
    color: car.tier === 'electric' ? 0x22c55e : 0x2563eb,
    roughness: 0.4,
  });
  const rearPlate = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.14, 0.04), plateMat);
  rearPlate.position.set(0, 0.52, bodyL / 2 + 0.04);
  bodyGroup.add(rearPlate);

  // 氮气喷射火焰锥
  const nitroFlames: THREE.Mesh[] = [];
  const flameMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.85,
  });
  for (const sx of [-0.42, 0.42]) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.16, 1.35, 10), flameMat);
    cone.rotation.x = Math.PI / 2;
    cone.position.set(sx, 0.42, bodyL / 2 + 0.65);
    cone.visible = false;
    bodyGroup.add(cone);
    nitroFlames.push(cone);
  }

  // 4 个 3D 轮子（前轮带转向枢轴）
  const wheelGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.26, 16);
  wheelGeo.rotateZ(Math.PI / 2);
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x09090b, roughness: 0.85 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.8, roughness: 0.2 });

  const wheels: THREE.Mesh[] = [];
  const frontWheelPivots: THREE.Group[] = [];
  const wheelCoords: Array<[number, number, boolean]> = [
    [-bodyW / 2 - 0.02, -bodyL * 0.31, true],
    [bodyW / 2 + 0.02, -bodyL * 0.31, true],
    [-bodyW / 2 - 0.02, bodyL * 0.31, false],
    [bodyW / 2 + 0.02, bodyL * 0.31, false],
  ];

  for (const [wx, wz, isFront] of wheelCoords) {
    const wheelMesh = new THREE.Mesh(wheelGeo, tireMat);
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.28, 12), rimMat);
    rim.rotation.z = Math.PI / 2;
    wheelMesh.add(rim);
    wheels.push(wheelMesh);

    if (isFront) {
      const pivot = new THREE.Group();
      pivot.position.set(wx, 0.36, wz);
      pivot.add(wheelMesh);
      root.add(pivot);
      frontWheelPivots.push(pivot);
    } else {
      wheelMesh.position.set(wx, 0.36, wz);
      root.add(wheelMesh);
    }
  }

  return {
    root,
    bodyGroup,
    wheels,
    frontWheelPivots,
    rightDoorPivot,
    brakeLights,
    reverseLights,
    nitroFlames,
    headlights,
  };
}

/** 构建第一人称沉浸式 3D 驾驶舱（方向盘、液晶仪表、中控手机支架、A柱、后视镜、双雨刮、引擎盖！） */
export function buildCockpit3D(car: CarDefinition): CockpitRig {
  const root = new THREE.Group();

  const isLuxury = car.styleTag === 'luxury';
  const isSuper = car.styleTag === 'supercar';
  const isEv = car.styleTag === 'ev';

  const dashMainMat = new THREE.MeshStandardMaterial({
    color: isLuxury ? 0x2b1d14 : isSuper ? 0x111318 : 0x1e2530,
    roughness: 0.62,
    metalness: 0.15,
  });

  const trimMat = new THREE.MeshStandardMaterial({
    color: isLuxury ? 0xd97706 : isEv ? 0x38bdf8 : isSuper ? 0xf43f5e : 0x64748b,
    metalness: 0.65,
    roughness: 0.25,
  });

  const pillarMat = new THREE.MeshStandardMaterial({ color: 0x171c26, roughness: 0.8 });

  // 1. 透过前挡风玻璃下方清晰可见的车头引擎盖（带中心立体筋线）
  const hoodMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(car.bodyColor),
    metalness: 0.42,
    roughness: 0.2,
    clearcoat: 0.9,
  });
  const hoodMesh = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.08, 1.35), hoodMat);
  hoodMesh.position.set(0.06, -0.34, -1.65);
  hoodMesh.rotation.x = 0.08;
  root.add(hoodMesh);

  // 2. 专为 9:16 手机竖屏黄金构图定位的 3D 中控台（稳居底部触控操作栏正上方！）
  const dashBase = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.34, 0.65), dashMainMat);
  dashBase.position.set(0.04, -0.38, -0.92);
  root.add(dashBase);

  // 仪表盘上沿遮光罩
  const binnacle = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.14, 0.28), dashMainMat);
  binnacle.position.set(-0.14, -0.2, -0.84);
  root.add(binnacle);

  // 车内发光氛围灯饰条（一眼辨识座驾豪华质感）
  const stripMat = new THREE.MeshStandardMaterial({
    color: isLuxury ? 0xfbbf24 : isSuper ? 0xf43f5e : 0x38bdf8,
    emissive: isLuxury ? 0xf59e0b : isSuper ? 0xf43f5e : 0x0ea5e9,
    emissiveIntensity: 1.6,
  });
  const ambientStrip = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.016, 0.03), stripMat);
  ambientStrip.position.set(0.02, -0.21, -0.66);
  root.add(ambientStrip);

  // 3. 左右立体 A 柱与车顶边缘（精准贴合 9:16 竖屏左右边缘，极强驾驶舱框感！）
  const leftPillar = new THREE.Mesh(new THREE.BoxGeometry(0.075, 1.08, 0.09), pillarMat);
  leftPillar.position.set(-0.44, 0.08, -0.86);
  leftPillar.rotation.set(-0.24, 0, -0.1);
  root.add(leftPillar);

  const rightPillar = new THREE.Mesh(new THREE.BoxGeometry(0.075, 1.08, 0.09), pillarMat);
  rightPillar.position.set(0.46, 0.08, -0.86);
  rightPillar.rotation.set(-0.24, 0, 0.1);
  root.add(rightPillar);

  const roofEdge = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.1, 0.36), pillarMat);
  roofEdge.position.set(0.01, 0.56, -0.78);
  root.add(roofEdge);

  // 4. 清晰可见的 3D 动态液晶仪表盘（居于底部中控按钮之上、3D 方向盘后方）
  const dashCanvas = document.createElement('canvas');
  dashCanvas.width = 256;
  dashCanvas.height = 128;
  const dashCtx = dashCanvas.getContext('2d')!;
  const dashTexture = new THREE.CanvasTexture(dashCanvas);
  dashTexture.colorSpace = THREE.SRGBColorSpace;
  const dashScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.36, 0.135),
    new THREE.MeshBasicMaterial({ map: dashTexture })
  );
  dashScreen.position.set(-0.14, -0.175, -0.72);
  dashScreen.rotation.x = -0.12;
  root.add(dashScreen);

  // 中控实体门锁 LED 指示灯
  const doorLockLed = new THREE.Mesh(
    new THREE.SphereGeometry(0.016, 10, 10),
    new THREE.MeshBasicMaterial({ color: 0x22c55e })
  );
  doorLockLed.position.set(0.07, -0.18, -0.68);
  root.add(doorLockLed);

  // 5. 右侧车载网约车接单手机支架（竖屏清晰露在右下方仪表台上！）
  const phoneHolder = new THREE.Group();
  phoneHolder.position.set(0.24, -0.09, -0.78);
  phoneHolder.rotation.set(-0.06, -0.22, 0);
  const phoneFrame = new THREE.Mesh(new THREE.BoxGeometry(0.165, 0.27, 0.018), pillarMat);
  const phoneStand = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.14, 8), pillarMat);
  phoneStand.position.y = -0.16;
  phoneHolder.add(phoneFrame, phoneStand);

  const phoneCanvas = document.createElement('canvas');
  phoneCanvas.width = 160;
  phoneCanvas.height = 280;
  const phoneCtx = phoneCanvas.getContext('2d')!;
  const phoneTexture = new THREE.CanvasTexture(phoneCanvas);
  phoneTexture.colorSpace = THREE.SRGBColorSpace;
  const phoneScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.146, 0.245),
    new THREE.MeshBasicMaterial({ map: phoneTexture })
  );
  phoneScreen.position.z = 0.011;
  phoneHolder.add(phoneScreen);
  root.add(phoneHolder);

  // 6. 顶部车内后视镜（优雅悬挂在顶部 HUD 正下方，随时看后排乘客表情！）
  const mirrorGroup = new THREE.Group();
  mirrorGroup.position.set(0.02, 0.34, -0.82);
  const mirrorStem = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.14, 8), pillarMat);
  mirrorStem.position.y = 0.09;
  const mirrorFrame = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.088, 0.022), pillarMat);
  const mirrorCanvas = document.createElement('canvas');
  mirrorCanvas.width = 256;
  mirrorCanvas.height = 80;
  const mirrorCtx = mirrorCanvas.getContext('2d')!;
  const mirrorTexture = new THREE.CanvasTexture(mirrorCanvas);
  mirrorTexture.colorSpace = THREE.SRGBColorSpace;
  const mirrorGlass = new THREE.Mesh(
    new THREE.PlaneGeometry(0.295, 0.072),
    new THREE.MeshBasicMaterial({ map: mirrorTexture })
  );
  mirrorGlass.position.z = 0.013;
  mirrorGroup.add(mirrorStem, mirrorFrame, mirrorGlass);
  root.add(mirrorGroup);

  // 7. 真 3D 立体旋转大方向盘（清晰悬浮在底部操作栏正上方，转动视觉极其拉风！）
  const steeringWheel = new THREE.Group();
  steeringWheel.position.set(-0.14, -0.205, -0.58);
  steeringWheel.rotation.x = -0.26;

  const rimMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.42,
    metalness: 0.25,
  });
  const wheelTorus = new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.019, 14, 42), rimMat);
  steeringWheel.add(wheelTorus);

  // 12 点钟方向运动回正红标
  const topMarker = new THREE.Mesh(
    new THREE.BoxGeometry(0.02, 0.042, 0.042),
    new THREE.MeshStandardMaterial({ color: 0xf43f5e, emissive: 0xf43f5e, emissiveIntensity: 0.7 })
  );
  topMarker.position.set(0, 0.165, 0);
  steeringWheel.add(topMarker);

  // 三辐金属条 + 中心气囊盖 + 车标
  const spokeL = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.028, 0.02), trimMat);
  spokeL.position.set(-0.075, -0.012, 0);
  spokeL.rotation.z = 0.14;
  const spokeR = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.028, 0.02), trimMat);
  spokeR.position.set(0.075, -0.012, 0);
  spokeR.rotation.z = -0.14;
  const spokeB = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.145, 0.02), trimMat);
  spokeB.position.set(0, -0.08, 0);

  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.064, 0.036, 20), rimMat);
  hub.rotation.x = Math.PI / 2;
  const badge = new THREE.Mesh(
    new THREE.CylinderGeometry(0.022, 0.022, 0.042, 16),
    new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.85, roughness: 0.18 })
  );
  badge.rotation.x = Math.PI / 2;
  steeringWheel.add(spokeL, spokeR, spokeB, hub, badge);
  root.add(steeringWheel);

  // 8. 前挡风玻璃双 3D 雨刮器（清晰贴着前窗下沿左右扫水）
  const wiperMat = new THREE.MeshStandardMaterial({ color: 0x09090b, roughness: 0.6 });
  const wiperLeft = new THREE.Group();
  wiperLeft.position.set(-0.24, -0.22, -0.94);
  const wBladeL = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.44, 0.016), wiperMat);
  wBladeL.position.y = 0.22;
  wiperLeft.add(wBladeL);
  wiperLeft.rotation.z = -1.28;
  root.add(wiperLeft);

  const wiperRight = new THREE.Group();
  wiperRight.position.set(0.18, -0.22, -0.94);
  const wBladeR = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.42, 0.016), wiperMat);
  wBladeR.position.y = 0.21;
  wiperRight.add(wBladeR);
  wiperRight.rotation.z = -1.28;
  root.add(wiperRight);

  return {
    root,
    steeringWheel,
    wiperLeft,
    wiperRight,
    dashCanvas,
    dashCtx,
    dashTexture,
    phoneCanvas,
    phoneCtx,
    phoneTexture,
    mirrorCanvas,
    mirrorCtx,
    mirrorTexture,
    doorLockLed,
    hoodMesh,
    ambientStrip,
  };
}

/** 构建 3D 社会车辆模型（轿车/SUV/货车/电瓶车/金色预警豪车） */
export function buildTrafficCar3D(spec: TrafficCarSpec): {
  root: THREE.Group;
  brakeLightMat: THREE.MeshStandardMaterial;
  leftSignalMat: THREE.MeshStandardMaterial;
  rightSignalMat: THREE.MeshStandardMaterial;
} {
  const root = new THREE.Group();

  const brakeLightMat = new THREE.MeshStandardMaterial({
    color: 0x7f1d1d,
    emissive: 0xef4444,
    emissiveIntensity: 0.35,
  });
  const leftSignalMat = new THREE.MeshStandardMaterial({
    color: 0x92400e,
    emissive: 0xfbbf24,
    emissiveIntensity: 0,
  });
  const rightSignalMat = leftSignalMat.clone();

  if (spec.isEbike) {
    // 3D 外卖电瓶车 + 骑手 + 醒目黄外卖箱
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(0.62, 0.72, 1.7),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6 })
    );
    body.position.set(0, 0.52, 0);
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(0.56, 0.52, 0.56),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.35 })
    );
    box.position.set(0, 1.12, 0.42);
    const riderBody = new THREE.Mesh(
      new THREE.BoxGeometry(0.5, 0.7, 0.38),
      new THREE.MeshStandardMaterial({ color: 0x0284c7 })
    );
    riderBody.position.set(0, 1.18, -0.15);
    const helmet = new THREE.Mesh(
      new THREE.SphereGeometry(0.22, 12, 12),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.25 })
    );
    helmet.position.set(0, 1.68, -0.15);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.1, 0.06), brakeLightMat);
    tail.position.set(0, 0.68, 0.87);
    root.add(body, box, riderBody, helmet, tail);
    return { root, brakeLightMat, leftSignalMat, rightSignalMat };
  }

  const isTruck = spec.kind === 'truck';
  const isSuv = spec.kind === 'suv';
  const w = isTruck ? 2.45 : isSuv ? 1.98 : 1.84;
  const l = isTruck ? 7.4 : isSuv ? 4.65 : 4.25;
  const h = isTruck ? 2.65 : isSuv ? 0.82 : 0.64;

  const paintMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(spec.color),
    metalness: spec.isLuxury ? 0.75 : 0.28,
    roughness: spec.isLuxury ? 0.14 : 0.35,
    clearcoat: spec.isLuxury ? 1.0 : 0.6,
  });

  if (isTruck) {
    // 重型集装箱大货车
    const cargo = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, l * 0.74),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.55 })
    );
    cargo.position.set(0, 0.6 + h / 2, l * 0.12);
    const cab = new THREE.Mesh(new THREE.BoxGeometry(w - 0.12, h * 0.78, l * 0.24), paintMat);
    cab.position.set(0, 0.55 + (h * 0.78) / 2, -l * 0.38);
    root.add(cargo, cab);
  } else {
    const lower = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), paintMat);
    lower.position.set(0, 0.35 + h / 2, 0);
    const glass = new THREE.Mesh(
      new THREE.BoxGeometry(w - 0.18, isSuv ? 0.65 : 0.54, l * 0.52),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.15, metalness: 0.4 })
    );
    glass.position.set(0, 0.35 + h + (isSuv ? 0.3 : 0.24), 0.15);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(w - 0.24, 0.08, l * 0.44), paintMat);
    roof.position.set(0, 0.35 + h + (isSuv ? 0.62 : 0.52), 0.15);
    root.add(lower, glass, roof);

    if (spec.kind === 'taxi_npc') {
      const top = new THREE.Mesh(
        new THREE.BoxGeometry(0.62, 0.18, 0.24),
        new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfacc15, emissiveIntensity: 1.3 })
      );
      top.position.set(0, 0.35 + h + 0.65, 0.1);
      root.add(top);
    }
  }

  // 豪车专属悬浮金色警示标 + 地面金色光圈（一眼看出撞不起！）
  if (spec.isLuxury) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(1.45, 1.72, 28),
      new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.06;
    root.add(ring);

    const badgeCanvas = document.createElement('canvas');
    badgeCanvas.width = 256;
    badgeCanvas.height = 64;
    const bctx = badgeCanvas.getContext('2d')!;
    bctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
    bctx.fillRect(6, 6, 244, 52);
    bctx.strokeStyle = '#facc15';
    bctx.lineWidth = 4;
    bctx.strokeRect(6, 6, 244, 52);
    bctx.fillStyle = '#fde047';
    bctx.font = 'bold 28px sans-serif';
    bctx.textAlign = 'center';
    bctx.textBaseline = 'middle';
    bctx.fillText('💎 天价豪车 慎撞', 128, 33);

    const badgeTex = new THREE.CanvasTexture(badgeCanvas);
    badgeTex.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: badgeTex, transparent: true }));
    sprite.position.set(0, 2.35, 0);
    sprite.scale.set(2.5, 0.65, 1);
    root.add(sprite);
  }

  // 尾灯与转向灯
  for (const sx of [-w * 0.34, w * 0.34]) {
    const bl = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.15, 0.08), brakeLightMat);
    bl.position.set(sx, 0.72, l / 2 + 0.04);
    root.add(bl);
  }
  const sigL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.12), leftSignalMat);
  sigL.position.set(-w / 2 - 0.01, 0.68, l / 2 - 0.15);
  const sigR = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.12), rightSignalMat);
  sigR.position.set(w / 2 + 0.01, 0.68, l / 2 - 0.15);
  root.add(sigL, sigR);

  // 车轮
  const wheelGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.26, 12);
  wheelGeo.rotateZ(Math.PI / 2);
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x09090b, roughness: 0.9 });
  for (const wx of [-w / 2, w / 2]) {
    for (const wz of [-l * 0.32, l * 0.32]) {
      const wm = new THREE.Mesh(wheelGeo, tireMat);
      wm.position.set(wx, 0.36, wz);
      root.add(wm);
    }
  }

  return { root, brakeLightMat, leftSignalMat, rightSignalMat };
}

/** 构建 3D 招手立体乘客小人 + 发光全息接驾光柱 */
export function buildPassenger3D(isPickup: boolean): Passenger3DRig {
  const root = new THREE.Group();

  const skinMat = new THREE.MeshStandardMaterial({ color: 0xfdba74, roughness: 0.6 });
  const shirtMat = new THREE.MeshStandardMaterial({
    color: isPickup ? 0x38bdf8 : 0x22c55e,
    roughness: 0.5,
  });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.8 });

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 14), skinMat);
  head.position.set(0, 1.56, 0);
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.56, 0.24), shirtMat);
  torso.position.set(0, 1.06, 0);

  const armGeo = new THREE.BoxGeometry(0.13, 0.48, 0.13);
  const leftArm = new THREE.Mesh(armGeo, shirtMat);
  leftArm.position.set(-0.29, 1.08, 0);
  const rightArm = new THREE.Mesh(armGeo, shirtMat);
  rightArm.position.set(0.29, 1.24, 0);
  rightArm.rotation.z = 2.4; // 高举右手挥手拦车！

  const legGeo = new THREE.BoxGeometry(0.16, 0.62, 0.16);
  const leftLeg = new THREE.Mesh(legGeo, pantsMat);
  leftLeg.position.set(-0.11, 0.36, 0);
  const rightLeg = new THREE.Mesh(legGeo, pantsMat);
  rightLeg.position.set(0.11, 0.36, 0);

  // 发光全息站台光柱与停靠指示框
  const colorHex = isPickup ? 0x38bdf8 : 0x22c55e;
  const beaconBeam = new THREE.Mesh(
    new THREE.CylinderGeometry(1.6, 1.6, 14, 24, 1, true),
    new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.18,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  beaconBeam.position.set(-2.3, 7, 0);

  const ringMesh = new THREE.Mesh(
    new THREE.RingGeometry(1.6, 2.05, 32),
    new THREE.MeshBasicMaterial({ color: colorHex, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
  );
  ringMesh.rotation.x = -Math.PI / 2;
  ringMesh.position.set(-2.3, 0.06, 0);

  root.add(head, torso, leftArm, rightArm, leftLeg, rightLeg, beaconBeam, ringMesh);
  return { root, leftArm, rightArm, leftLeg, rightLeg, head, beaconBeam, ringMesh };
}

/** 构建横跨车道的 3D 立体红绿灯龙门架 */
export function buildTrafficLightGantry3D(roadWidth: number): {
  root: THREE.Group;
  redMat: THREE.MeshStandardMaterial;
  yellowMat: THREE.MeshStandardMaterial;
  greenMat: THREE.MeshStandardMaterial;
} {
  const root = new THREE.Group();
  const metalMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.6, roughness: 0.35 });

  // 左右立柱与横梁
  const poleH = 6.2;
  const poleL = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, poleH, 10), metalMat);
  poleL.position.set(-roadWidth / 2 - 0.8, poleH / 2, 0);
  const poleR = poleL.clone();
  poleR.position.x = roadWidth / 2 + 0.8;
  const beam = new THREE.Mesh(new THREE.BoxGeometry(roadWidth + 2.0, 0.28, 0.28), metalMat);
  beam.position.set(0, poleH - 0.2, 0);

  // 中央信号灯箱
  const housing = new THREE.Mesh(
    new THREE.BoxGeometry(2.6, 0.92, 0.45),
    new THREE.MeshStandardMaterial({ color: 0x09090b, roughness: 0.5 })
  );
  housing.position.set(0, poleH - 0.55, 0.15);

  const redMat = new THREE.MeshStandardMaterial({ color: 0x450a0a, emissive: 0xef4444, emissiveIntensity: 0 });
  const yellowMat = new THREE.MeshStandardMaterial({ color: 0x451a03, emissive: 0xf59e0b, emissiveIntensity: 0 });
  const greenMat = new THREE.MeshStandardMaterial({ color: 0x052e16, emissive: 0x22c55e, emissiveIntensity: 2.2 });

  const bulbGeo = new THREE.SphereGeometry(0.28, 16, 16);
  const rBulb = new THREE.Mesh(bulbGeo, redMat);
  rBulb.position.set(-0.78, poleH - 0.55, 0.36);
  const yBulb = new THREE.Mesh(bulbGeo, yellowMat);
  yBulb.position.set(0, poleH - 0.55, 0.36);
  const gBulb = new THREE.Mesh(bulbGeo, greenMat);
  gBulb.position.set(0.78, poleH - 0.55, 0.36);

  // 地面粗白停止线与斑马线
  const whiteMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
  const stopLine = new THREE.Mesh(new THREE.PlaneGeometry(roadWidth - 0.6, 0.55), whiteMat);
  stopLine.rotation.x = -Math.PI / 2;
  stopLine.position.set(0, 0.03, 1.5);

  for (let x = -roadWidth / 2 + 1.0; x < roadWidth / 2 - 0.5; x += 1.45) {
    const zebra = new THREE.Mesh(new THREE.PlaneGeometry(0.65, 3.2), whiteMat);
    zebra.rotation.x = -Math.PI / 2;
    zebra.position.set(x, 0.03, -2.1);
    root.add(zebra);
  }

  root.add(poleL, poleR, beam, housing, rBulb, yBulb, gBulb, stopLine);
  return { root, redMat, yellowMat, greenMat };
}

/** 构建路边 3D 测速电子眼 */
export function buildSpeedCamera3D(side: 'left' | 'right', roadWidth: number): {
  root: THREE.Group;
  flashLight: THREE.PointLight;
  lensMat: THREE.MeshStandardMaterial;
} {
  const root = new THREE.Group();
  const dir = side === 'left' ? -1 : 1;
  const xBase = dir * (roadWidth / 2 + 0.9);
  const metal = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.7, roughness: 0.3 });

  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.13, 5.2, 10), metal);
  pole.position.set(xBase, 2.6, 0);
  const arm = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.12, 0.12), metal);
  arm.position.set(xBase - dir * 0.9, 5.0, 0);
  const camBox = new THREE.Mesh(
    new THREE.BoxGeometry(0.55, 0.36, 0.62),
    new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4 })
  );
  camBox.position.set(xBase - dir * 1.6, 4.88, 0);
  const lensMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    emissive: 0xef4444,
    emissiveIntensity: 1.5,
  });
  const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.1, 12), lensMat);
  lens.rotation.x = Math.PI / 2;
  lens.position.set(xBase - dir * 1.6, 4.88, 0.34);

  const flashLight = new THREE.PointLight(0xffffff, 0, 28, 1.5);
  flashLight.position.set(xBase - dir * 1.6, 4.7, 0.6);

  root.add(pole, arm, camBox, lens, flashLight);
  return { root, flashLight, lensMat };
}
