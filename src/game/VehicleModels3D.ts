import * as THREE from 'three';
import type { CarDefinition } from '../types';
import type { TrafficCarSpec } from '../core/trafficModel';

export interface PlayerCarRig3D {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  wheels: THREE.Group[];
  frontWheelPivots: THREE.Group[];
  rightDoorPivot: THREE.Group;
  brakeLights: THREE.Mesh[];
  reverseLights: THREE.Mesh[];
  nitroFlames: THREE.Mesh[];
  headlights: THREE.SpotLight[];
}

export interface CockpitRig3D {
  root: THREE.Group;
  steeringWheel: THREE.Group;
  wiperLeft: THREE.Group;
  wiperRight: THREE.Group;
  leftMirrorMat: THREE.MeshBasicMaterial;
  rightMirrorMat: THREE.MeshBasicMaterial;
  centerMirrorMat: THREE.MeshBasicMaterial;
  dashCanvas: HTMLCanvasElement;
  dashCtx: CanvasRenderingContext2D;
  dashTexture: THREE.CanvasTexture;
  navCanvas: HTMLCanvasElement;
  navCtx: CanvasRenderingContext2D;
  navTexture: THREE.CanvasTexture;
  doorLockLed: THREE.Mesh;
}

export interface Human3DRig {
  root: THREE.Group;
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  torso: THREE.Mesh;
  head: THREE.Mesh;
}

/** 创建精致 5 辐合金轮毂 + 红色刹车卡钳 + 深胎纹 3D 车轮 */
function createDetailedWheel(radius = 0.36, width = 0.25, sportCaliper = true): THREE.Group {
  const wheel = new THREE.Group();

  // 橡胶外胎
  const tireGeo = new THREE.CylinderGeometry(radius, radius, width, 24);
  tireGeo.rotateZ(Math.PI / 2);
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x111318, roughness: 0.88, metalness: 0.05 });
  const tire = new THREE.Mesh(tireGeo, tireMat);
  wheel.add(tire);

  // 轮毂内凹盘
  const innerRimGeo = new THREE.CylinderGeometry(radius * 0.68, radius * 0.68, width + 0.015, 20);
  innerRimGeo.rotateZ(Math.PI / 2);
  const innerMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.7, roughness: 0.35 });
  wheel.add(new THREE.Mesh(innerRimGeo, innerMat));

  // 亮银 5 辐条（两侧）
  const spokeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.16 });
  for (let i = 0; i < 5; i++) {
    const a = (i * Math.PI * 2) / 5;
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(width + 0.025, radius * 0.62, 0.045), spokeMat);
    spoke.position.set(0, Math.cos(a) * radius * 0.3, Math.sin(a) * radius * 0.3);
    spoke.rotation.x = a;
    wheel.add(spoke);
  }

  // 中心金属轮毂盖
  const hubGeo = new THREE.CylinderGeometry(radius * 0.2, radius * 0.2, width + 0.035, 14);
  hubGeo.rotateZ(Math.PI / 2);
  wheel.add(new THREE.Mesh(hubGeo, spokeMat));

  // 高性能红色刹车卡钳
  if (sportCaliper) {
    const caliper = new THREE.Mesh(
      new THREE.BoxGeometry(width * 0.72, radius * 0.32, radius * 0.24),
      new THREE.MeshStandardMaterial({ color: 0xef4444, metalness: 0.4, roughness: 0.3 })
    );
    caliper.position.set(0, 0.02, radius * 0.34);
    wheel.add(caliper);
  }

  return wheel;
}

/** 创建车底柔和接触投影（Contact Shadow Blob，大幅增强 3D 贴地实感） */
function createContactShadow(width: number, length: number): THREE.Mesh {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 16, 64, 64, 62);
  grad.addColorStop(0, 'rgba(0,0,0,0.72)');
  grad.addColorStop(0.65, 'rgba(0,0,0,0.34)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(width, length),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false })
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.035;
  return mesh;
}

/**
 * 用 THREE.Shape + ExtrudeGeometry 挤出真正流线型、带圆润倒角的侧面汽车轮廓！
 * 局部坐标：X 为车宽方向，Y 为高度，-Z 为车头方向
 */
function createSculptedCarBodyGeometry(style: CarDefinition['styleTag'], width: number): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  // 在 2D Shape (u=车长方向从车头-L/2到车尾+L/2, v=高度) 绘制流线侧剖面
  if (style === 'supercar') {
    // 霓虹 GT 超跑：极低楔形车头 + 流线大斜角挡风 + 优雅溜背
    shape.moveTo(-2.25, 0.34);
    shape.lineTo(-2.15, 0.66);
    shape.quadraticCurveTo(-1.55, 0.84, -0.95, 0.86);
    shape.lineTo(-0.22, 1.24);
    shape.quadraticCurveTo(0.45, 1.27, 1.08, 1.05);
    shape.lineTo(2.15, 0.94);
    shape.lineTo(2.26, 0.64);
    shape.lineTo(2.18, 0.32);
    shape.closePath();
  } else if (style === 'van') {
    // 五菱宏光 MPV：实用圆润车头 + 高挑宽敞厢体
    shape.moveTo(-2.12, 0.36);
    shape.lineTo(-2.06, 0.86);
    shape.lineTo(-1.38, 0.98);
    shape.lineTo(-0.88, 1.66);
    shape.lineTo(1.68, 1.66);
    shape.quadraticCurveTo(2.08, 1.64, 2.12, 1.15);
    shape.lineTo(2.12, 0.38);
    shape.closePath();
  } else if (style === 'ev') {
    // 极光 EV 轿跑：流线无边界掀背造型
    shape.moveTo(-2.22, 0.35);
    shape.lineTo(-2.15, 0.78);
    shape.quadraticCurveTo(-1.5, 0.94, -1.0, 0.96);
    shape.lineTo(-0.32, 1.44);
    shape.quadraticCurveTo(0.35, 1.49, 1.28, 1.26);
    shape.lineTo(2.14, 0.98);
    shape.lineTo(2.22, 0.42);
    shape.closePath();
  } else if (style === 'luxury') {
    // 迈尊 S 修长行政三厢
    shape.moveTo(-2.42, 0.36);
    shape.lineTo(-2.36, 0.86);
    shape.lineTo(-1.18, 0.96);
    shape.lineTo(-0.56, 1.48);
    shape.lineTo(0.95, 1.48);
    shape.lineTo(1.58, 1.04);
    shape.lineTo(2.36, 0.96);
    shape.lineTo(2.42, 0.42);
    shape.closePath();
  } else {
    // 轩逸 / 经典出租：经典三厢家轿流线
    shape.moveTo(-2.18, 0.36);
    shape.lineTo(-2.12, 0.82);
    shape.lineTo(-1.12, 0.92);
    shape.lineTo(-0.52, 1.44);
    shape.lineTo(0.84, 1.44);
    shape.lineTo(1.42, 0.98);
    shape.lineTo(2.12, 0.92);
    shape.lineTo(2.18, 0.4);
    shape.closePath();
  }

  const extrudeWidth = width - 0.16;
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: extrudeWidth,
    bevelEnabled: true,
    bevelSegments: 4,
    steps: 1,
    bevelSize: 0.075,
    bevelThickness: 0.08,
  });
  // 将默认 X-Y-Z 挤出体旋转对齐到：宽度沿 X、高度沿 Y、车头朝 -Z
  geo.translate(0, 0, -extrudeWidth / 2);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/** 精雕玩家 3D 座驾（流线倒角车身 + 高光车漆 + 多辐轮毂 + 刹车卡钳 + 立体灯组 + 真实可开右车门） */
export function buildDetailedPlayerCar3D(car: CarDefinition): PlayerCarRig3D {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const isSupercar = car.styleTag === 'supercar';
  const isLuxury = car.styleTag === 'luxury';
  const isVan = car.styleTag === 'van';
  const isTaxi = car.styleTag === 'taxi';
  const isEv = car.styleTag === 'ev';

  const carW = isSupercar ? 1.98 : isLuxury ? 1.92 : 1.84;
  const carL = isLuxury ? 4.84 : isSupercar ? 4.5 : 4.38;

  root.add(createContactShadow(carW * 1.55, carL * 1.28));

  // 高级清漆金属车漆材质
  const paintMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(car.bodyColor),
    metalness: isSupercar || isLuxury ? 0.62 : 0.36,
    roughness: isSupercar || isLuxury ? 0.14 : 0.24,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
  });

  const darkTrimMat = new THREE.MeshStandardMaterial({ color: 0x11151f, roughness: 0.65, metalness: 0.25 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, metalness: 0.92, roughness: 0.14 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b1324,
    metalness: 0.15,
    roughness: 0.05,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.88,
  });

  // 1. 挤出流线主体车身
  const bodyMesh = new THREE.Mesh(createSculptedCarBodyGeometry(car.styleTag, carW), paintMat);
  bodyGroup.add(bodyMesh);

  // 2. 深色环绕玻璃窗带（前风挡 + 侧窗 + 后风挡）
  const winW = carW - 0.04;
  const winGeo = new THREE.BoxGeometry(winW, isSupercar ? 0.34 : isVan ? 0.52 : 0.42, isVan ? 2.65 : isSupercar ? 1.55 : 1.88);
  const winBand = new THREE.Mesh(winGeo, glassMat);
  winBand.position.set(0, isSupercar ? 1.04 : isVan ? 1.32 : 1.18, isVan ? 0.16 : 0.15);
  bodyGroup.add(winBand);

  // 前后倾斜高光玻璃板（精准贴合流线倾角）
  const frontGlass = new THREE.Mesh(new THREE.PlaneGeometry(carW - 0.34, isSupercar ? 0.82 : 0.72), glassMat);
  frontGlass.position.set(0, isSupercar ? 1.06 : isVan ? 1.34 : 1.2, isVan ? -1.16 : -0.84);
  frontGlass.rotation.x = isSupercar ? -1.04 : isVan ? -0.68 : -0.88;
  bodyGroup.add(frontGlass);

  const rearGlass = new THREE.Mesh(new THREE.PlaneGeometry(carW - 0.36, isSupercar ? 0.88 : 0.68), glassMat);
  rearGlass.position.set(0, isSupercar ? 1.12 : isVan ? 1.32 : 1.22, isVan ? 1.98 : 1.12);
  rearGlass.rotation.x = isSupercar ? 1.08 : isVan ? 0.25 : 0.82;
  bodyGroup.add(rearGlass);

  // 3. 车身强调拉花 / 侧裙 / 前唇
  const accentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(car.accentColor),
    metalness: 0.5,
    roughness: 0.25,
  });
  if (isSupercar) {
    const raceStripe = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.03, 3.85), accentMat);
    raceStripe.position.set(0, 0.9, -0.1);
    bodyGroup.add(raceStripe);
  }
  const frontSplitter = new THREE.Mesh(new THREE.BoxGeometry(carW + 0.05, 0.12, 0.3), darkTrimMat);
  frontSplitter.position.set(0, 0.38, -carL / 2 + 0.06);
  const rearDiffuser = new THREE.Mesh(new THREE.BoxGeometry(carW + 0.04, 0.18, 0.28), darkTrimMat);
  rearDiffuser.position.set(0, 0.42, carL / 2 - 0.04);
  bodyGroup.add(frontSplitter, rearDiffuser);

  // 前进气格栅 + 镀铬中网边框 + 车标
  const grille = new THREE.Mesh(new THREE.BoxGeometry(carW * 0.56, 0.24, 0.08), darkTrimMat);
  grille.position.set(0, 0.58, -carL / 2 - 0.01);
  const grilleFrame = new THREE.Mesh(new THREE.BoxGeometry(carW * 0.6, 0.27, 0.04), chromeMat);
  grilleFrame.position.set(0, 0.58, -carL / 2 + 0.01);
  bodyGroup.add(grilleFrame, grille);

  // 4. 立体左右外后视镜 + 门把手 + 鲨鱼鳍天线
  for (const sx of [-1, 1]) {
    const mirrorStem = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.05, 0.08), darkTrimMat);
    mirrorStem.position.set(sx * (carW / 2 + 0.05), 0.98, -0.58);
    const mirrorCap = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.11, 0.14), paintMat);
    mirrorCap.position.set(sx * (carW / 2 + 0.14), 1.0, -0.58);
    bodyGroup.add(mirrorStem, mirrorCap);
  }
  const sharkFin = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.16, 4), darkTrimMat);
  sharkFin.position.set(0, isSupercar ? 1.32 : isVan ? 1.74 : 1.54, 0.62);
  sharkFin.rotation.x = -0.35;
  bodyGroup.add(sharkFin);

  // 5. 独立可开合右侧 3D 车门（按解锁键真实向外摆动 65°！）
  const rightDoorPivot = new THREE.Group();
  rightDoorPivot.position.set(carW / 2 + 0.01, 0.72, -0.38);
  const doorPanel = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.58, 1.06), paintMat);
  doorPanel.position.set(0, 0, 0.53);
  const doorHandle = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.045, 0.18), chromeMat);
  doorHandle.position.set(0.04, 0.16, 0.84);
  rightDoorPivot.add(doorPanel, doorHandle);
  bodyGroup.add(rightDoorPivot);

  // 出租车发光 TAXI 顶灯 / 超跑碳纤大尾翼
  if (isTaxi) {
    const taxiLamp = new THREE.Mesh(
      new THREE.BoxGeometry(0.68, 0.2, 0.26),
      new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfacc15, emissiveIntensity: 1.8 })
    );
    taxiLamp.position.set(0, 1.56, 0.1);
    bodyGroup.add(taxiLamp);
  }
  if (isSupercar) {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(carW + 0.1, 0.055, 0.34), darkTrimMat);
    wing.position.set(0, 1.18, carL / 2 - 0.32);
    for (const sx of [-0.56, 0.56]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.28, 0.16), darkTrimMat);
      leg.position.set(sx, 1.03, carL / 2 - 0.32);
      bodyGroup.add(leg);
    }
    bodyGroup.add(wing);
  }

  // 6. 精致 LED 前大灯 + 真实照亮前方道路的双 SpotLight
  const headMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xe0f2fe,
    emissiveIntensity: 2.5,
  });
  for (const sx of [-carW * 0.34, carW * 0.34]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.13, 0.1), headMat);
    hl.position.set(sx, 0.68, -carL / 2);
    bodyGroup.add(hl);
  }
  const headlights: THREE.SpotLight[] = [];
  for (const sx of [-0.62, 0.62]) {
    const spot = new THREE.SpotLight(0xfff5d6, 260, 62, Math.PI / 5, 0.55, 1.5);
    spot.position.set(sx, 0.72, -carL / 2);
    spot.target.position.set(sx * 1.2, 0, -carL / 2 - 24);
    bodyGroup.add(spot, spot.target);
    headlights.push(spot);
  }

  // 7. 贯穿式 / 双组高亮刹车尾灯 + 白色倒车灯 + 车牌 + 双出镀铬排气管
  const brakeLights: THREE.Mesh[] = [];
  const reverseLights: THREE.Mesh[] = [];
  if (isEv || isSupercar) {
    const barMat = new THREE.MeshStandardMaterial({ color: 0x991b1b, emissive: 0xef4444, emissiveIntensity: 0.65 });
    const bar = new THREE.Mesh(new THREE.BoxGeometry(carW - 0.24, 0.08, 0.08), barMat);
    bar.position.set(0, 0.78, carL / 2 + 0.01);
    bodyGroup.add(bar);
    brakeLights.push(bar);
  }
  for (const sx of [-carW * 0.34, carW * 0.34]) {
    const bMat = new THREE.MeshStandardMaterial({ color: 0x991b1b, emissive: 0xef4444, emissiveIntensity: 0.55 });
    const bl = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.15, 0.08), bMat);
    bl.position.set(sx, 0.76, carL / 2 + 0.01);
    bodyGroup.add(bl);
    brakeLights.push(bl);

    const rMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, emissive: 0xffffff, emissiveIntensity: 0 });
    const rl = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.09, 0.08), rMat);
    rl.position.set(sx * 0.58, 0.6, carL / 2 + 0.01);
    bodyGroup.add(rl);
    reverseLights.push(rl);

    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.22, 12), chromeMat);
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(sx * 0.75, 0.36, carL / 2 + 0.06);
    bodyGroup.add(pipe);
  }

  // 绿色新能源 / 蓝色燃油车牌
  const plate = new THREE.Mesh(
    new THREE.BoxGeometry(0.54, 0.15, 0.04),
    new THREE.MeshStandardMaterial({ color: isEv ? 0x22c55e : 0x2563eb, roughness: 0.35 })
  );
  plate.position.set(0, 0.56, carL / 2 + 0.03);
  bodyGroup.add(plate);

  // 氮气喷射双蓝焰
  const nitroFlames: THREE.Mesh[] = [];
  const flameMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.85 });
  for (const sx of [-0.46, 0.46]) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.15, 1.35, 12), flameMat);
    cone.rotation.x = Math.PI / 2;
    cone.position.set(sx, 0.38, carL / 2 + 0.65);
    cone.visible = false;
    bodyGroup.add(cone);
    nitroFlames.push(cone);
  }

  // 8. 四只精致 5 辐合金轮毂（前轮带独立转向枢轴）
  const wheels: THREE.Group[] = [];
  const frontWheelPivots: THREE.Group[] = [];
  const wheelZ = carL * 0.31;
  const wheelX = carW / 2 - 0.02;
  const coords: Array<[number, number, boolean]> = [
    [-wheelX, -wheelZ, true],
    [wheelX, -wheelZ, true],
    [-wheelX, wheelZ, false],
    [wheelX, wheelZ, false],
  ];
  for (const [wx, wz, isFront] of coords) {
    const wheelObj = createDetailedWheel(0.36, 0.26, isSupercar || isLuxury || isEv);
    wheels.push(wheelObj);
    if (isFront) {
      const piv = new THREE.Group();
      piv.position.set(wx, 0.36, wz);
      piv.add(wheelObj);
      root.add(piv);
      frontWheelPivots.push(piv);
    } else {
      wheelObj.position.set(wx, 0.36, wz);
      root.add(wheelObj);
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

/**
 * 构建 16:9 横屏沉浸式 3D 驾驶舱（带真实实时反射左/中/右三面后视镜！）
 */
export function buildWidescreenCockpit3D(
  car: CarDefinition,
  leftMirrorTex: THREE.Texture,
  centerMirrorTex: THREE.Texture,
  rightMirrorTex: THREE.Texture
): CockpitRig3D {
  const root = new THREE.Group();

  const isLuxury = car.styleTag === 'luxury';
  const isSuper = car.styleTag === 'supercar';
  const isEv = car.styleTag === 'ev';

  const leatherMat = new THREE.MeshStandardMaterial({
    color: isLuxury ? 0x2c1b12 : isSuper ? 0x0f1218 : 0x1a202c,
    roughness: 0.58,
    metalness: 0.14,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: isLuxury ? 0xd97706 : isEv ? 0x38bdf8 : isSuper ? 0xf43f5e : 0x94a3b8,
    metalness: 0.72,
    roughness: 0.22,
  });
  const pillarMat = new THREE.MeshStandardMaterial({ color: 0x121620, roughness: 0.82 });

  // 1. 透过前挡风玻璃下方可见的流线车头机盖
  const hood = new THREE.Mesh(
    new THREE.BoxGeometry(1.72, 0.08, 1.4),
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(car.bodyColor),
      metalness: 0.45,
      roughness: 0.18,
      clearcoat: 1.0,
    })
  );
  hood.position.set(0.18, -0.44, -1.68);
  hood.rotation.x = 0.07;
  root.add(hood);

  // 2. 宽阔横屏 3D 中控仪表台 + 仪表遮光罩 + 发光氛围灯带
  const dashBody = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.38, 0.76), leatherMat);
  dashBody.position.set(0.22, -0.46, -0.84);
  root.add(dashBody);

  const hoodHood = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.15, 0.3), leatherMat);
  hoodHood.position.set(-0.22, -0.25, -0.78);
  root.add(hoodHood);

  const strip = new THREE.Mesh(
    new THREE.BoxGeometry(2.15, 0.014, 0.025),
    new THREE.MeshStandardMaterial({
      color: isLuxury ? 0xfbbf24 : isSuper ? 0xf43f5e : 0x38bdf8,
      emissive: isLuxury ? 0xf59e0b : isSuper ? 0xf43f5e : 0x0ea5e9,
      emissiveIntensity: 1.8,
    })
  );
  strip.position.set(0.22, -0.27, -0.47);
  root.add(strip);

  // 3. 左右 A 柱 + 车顶框（横屏左右比例恰到好处，视野开阔！）
  const leftPillar = new THREE.Mesh(new THREE.BoxGeometry(0.085, 1.12, 0.1), pillarMat);
  leftPillar.position.set(-0.88, 0.14, -0.78);
  leftPillar.rotation.set(-0.28, 0, -0.16);
  root.add(leftPillar);

  const rightPillar = new THREE.Mesh(new THREE.BoxGeometry(0.085, 1.12, 0.1), pillarMat);
  rightPillar.position.set(1.16, 0.14, -0.78);
  rightPillar.rotation.set(-0.28, 0, 0.16);
  root.add(rightPillar);

  const roofBar = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.12, 0.42), pillarMat);
  roofBar.position.set(0.16, 0.62, -0.66);
  root.add(roofBar);

  // 4. ★ 真实实时反射左外后视镜（伸出左 A 柱窗外，实时观察左侧来车！）
  const leftMirrorMat = new THREE.MeshBasicMaterial({ map: leftMirrorTex });
  const leftMirrorGroup = new THREE.Group();
  leftMirrorGroup.position.set(-0.86, -0.14, -0.82);
  leftMirrorGroup.rotation.y = 0.26;
  const lmShell = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.17, 0.045), pillarMat);
  const lmBorder = new THREE.Mesh(new THREE.BoxGeometry(0.265, 0.155, 0.05), trimMat);
  const lmGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.245, 0.135), leftMirrorMat);
  lmGlass.position.z = 0.028;
  lmGlass.scale.x = -1; // 真实镜面水平翻转！
  leftMirrorGroup.add(lmShell, lmBorder, lmGlass);
  root.add(leftMirrorGroup);

  // 5. ★ 真实实时反射右外后视镜（右窗外，微调位置使其在 16:9 正视时完整可见）
  const rightMirrorMat = new THREE.MeshBasicMaterial({ map: rightMirrorTex });
  const rightMirrorGroup = new THREE.Group();
  rightMirrorGroup.position.set(0.95, -0.1, -0.86);
  rightMirrorGroup.rotation.y = -0.3;
  const rmShell = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.17, 0.045), pillarMat);
  const rmBorder = new THREE.Mesh(new THREE.BoxGeometry(0.265, 0.155, 0.05), trimMat);
  const rmGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.245, 0.135), rightMirrorMat);
  rmGlass.position.z = 0.028;
  rmGlass.scale.x = -1;
  rightMirrorGroup.add(rmShell, rmBorder, rmGlass);
  root.add(rightMirrorGroup);

  // 6. ★ 真实实时反射顶部车内后视镜（随时看正后方来车！）
  const centerMirrorMat = new THREE.MeshBasicMaterial({ map: centerMirrorTex });
  const centerMirrorGroup = new THREE.Group();
  centerMirrorGroup.position.set(0.16, 0.39, -0.74);
  const cmStem = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.16, 8), pillarMat);
  cmStem.position.y = 0.1;
  const cmFrame = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.12, 0.026), pillarMat);
  const cmGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.39, 0.095), centerMirrorMat);
  cmGlass.position.z = 0.015;
  cmGlass.scale.x = -1;
  centerMirrorGroup.add(cmStem, cmFrame, cmGlass);
  root.add(centerMirrorGroup);

  // 7. 主驾高清液晶仪表盘（车速 / 转速 / P·R·D 档位 / 门锁）
  const dashCanvas = document.createElement('canvas');
  dashCanvas.width = 256;
  dashCanvas.height = 128;
  const dashCtx = dashCanvas.getContext('2d')!;
  const dashTexture = new THREE.CanvasTexture(dashCanvas);
  dashTexture.colorSpace = THREE.SRGBColorSpace;
  const dashScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.42, 0.15),
    new THREE.MeshBasicMaterial({ map: dashTexture })
  );
  dashScreen.position.set(-0.22, -0.235, -0.64);
  dashScreen.rotation.x = -0.12;
  root.add(dashScreen);

  // 中控门锁实灯
  const doorLockLed = new THREE.Mesh(
    new THREE.SphereGeometry(0.015, 10, 10),
    new THREE.MeshBasicMaterial({ color: 0x22c55e })
  );
  doorLockLed.position.set(0.06, -0.27, -0.58);
  root.add(doorLockLed);

  // 8. 中控悬浮车机大屏（居中偏右抬高，完美避开右下踏板区！）
  const navCanvas = document.createElement('canvas');
  navCanvas.width = 256;
  navCanvas.height = 180;
  const navCtx = navCanvas.getContext('2d')!;
  const navTexture = new THREE.CanvasTexture(navCanvas);
  navTexture.colorSpace = THREE.SRGBColorSpace;
  const navFrame = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.22, 0.02), pillarMat);
  navFrame.position.set(0.2, -0.15, -0.76);
  navFrame.rotation.set(-0.08, -0.16, 0);
  const navScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.35, 0.22),
    new THREE.MeshBasicMaterial({ map: navTexture })
  );
  navScreen.position.z = 0.012;
  navFrame.add(navScreen);
  root.add(navFrame);

  // 9. 精雕 3D 运动方向盘（居主驾左侧，与左下触控方向盘 1:1 实时同步转动！）
  const steeringWheel = new THREE.Group();
  steeringWheel.position.set(-0.22, -0.28, -0.52);
  steeringWheel.rotation.x = -0.26;

  const rimMat = new THREE.MeshStandardMaterial({ color: 0x0d111a, roughness: 0.42, metalness: 0.22 });
  steeringWheel.add(new THREE.Mesh(new THREE.TorusGeometry(0.175, 0.019, 14, 44), rimMat));
  const topMark = new THREE.Mesh(
    new THREE.BoxGeometry(0.02, 0.044, 0.044),
    new THREE.MeshStandardMaterial({ color: 0xf43f5e, emissive: 0xf43f5e, emissiveIntensity: 0.7 })
  );
  topMark.position.y = 0.175;
  steeringWheel.add(topMark);

  const spokeL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.028, 0.02), trimMat);
  spokeL.position.set(-0.08, -0.012, 0);
  spokeL.rotation.z = 0.14;
  const spokeR = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.028, 0.02), trimMat);
  spokeR.position.set(0.08, -0.012, 0);
  spokeR.rotation.z = -0.14;
  const spokeB = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.155, 0.02), trimMat);
  spokeB.position.set(0, -0.085, 0);

  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.066, 0.036, 20), rimMat);
  hub.rotation.x = Math.PI / 2;
  const badge = new THREE.Mesh(
    new THREE.CylinderGeometry(0.022, 0.022, 0.042, 16),
    new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.88, roughness: 0.16 })
  );
  badge.rotation.x = Math.PI / 2;
  steeringWheel.add(spokeL, spokeR, spokeB, hub, badge);
  root.add(steeringWheel);

  // 10. 双 3D 前挡风玻璃雨刮器
  const wiperMat = new THREE.MeshStandardMaterial({ color: 0x09090b, roughness: 0.6 });
  const wiperLeft = new THREE.Group();
  wiperLeft.position.set(-0.34, -0.28, -0.98);
  const wL = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.48, 0.016), wiperMat);
  wL.position.y = 0.24;
  wiperLeft.add(wL);
  wiperLeft.rotation.z = -1.28;
  root.add(wiperLeft);

  const wiperRight = new THREE.Group();
  wiperRight.position.set(0.24, -0.28, -0.98);
  const wR = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.46, 0.016), wiperMat);
  wR.position.y = 0.23;
  wiperRight.add(wR);
  wiperRight.rotation.z = -1.28;
  root.add(wiperRight);

  return {
    root,
    steeringWheel,
    wiperLeft,
    wiperRight,
    leftMirrorMat,
    rightMirrorMat,
    centerMirrorMat,
    dashCanvas,
    dashCtx,
    dashTexture,
    navCanvas,
    navCtx,
    navTexture,
    doorLockLed,
  };
}

/** 精雕 3D 社会车辆（流线倒角车身 + 5 辐轮毂 + 豪车超跑轮廓 + 外卖电瓶车） */
export function buildDetailedTrafficCar3D(spec: TrafficCarSpec): {
  root: THREE.Group;
  brakeLightMat: THREE.MeshStandardMaterial;
} {
  const root = new THREE.Group();
  const brakeLightMat = new THREE.MeshStandardMaterial({
    color: 0x7f1d1d,
    emissive: 0xef4444,
    emissiveIntensity: 0.4,
  });

  if (spec.isEbike) {
    root.add(createContactShadow(1.0, 2.0));
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(0.54, 0.62, 1.55),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5 })
    );
    body.position.set(0, 0.48, 0);
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(0.52, 0.48, 0.52),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.3 })
    );
    box.position.set(0, 1.05, 0.42);
    const rider = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.66, 0.34),
      new THREE.MeshStandardMaterial({ color: 0x0284c7 })
    );
    rider.position.set(0, 1.15, -0.14);
    const helmet = new THREE.Mesh(
      new THREE.SphereGeometry(0.21, 14, 14),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.2 })
    );
    helmet.position.set(0, 1.62, -0.14);
    root.add(body, box, rider, helmet);
    return { root, brakeLightMat };
  }

  if (spec.kind === 'truck') {
    root.add(createContactShadow(3.2, 8.2));
    const cargo = new THREE.Mesh(
      new THREE.BoxGeometry(2.42, 2.55, 5.2),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.5 })
    );
    cargo.position.set(0, 1.85, 0.9);
    const cab = new THREE.Mesh(
      new THREE.BoxGeometry(2.3, 2.15, 1.9),
      new THREE.MeshPhysicalMaterial({ color: new THREE.Color(spec.color), clearcoat: 0.6, roughness: 0.3 })
    );
    cab.position.set(0, 1.6, -2.75);
    const wind = new THREE.Mesh(
      new THREE.BoxGeometry(2.1, 0.8, 0.1),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.1 })
    );
    wind.position.set(0, 2.05, -3.72);
    root.add(cargo, cab, wind);
    for (const wx of [-1.2, 1.2]) {
      for (const wz of [-2.6, 0.5, 2.4]) {
        const w = createDetailedWheel(0.44, 0.3, false);
        w.position.set(wx, 0.44, wz);
        root.add(w);
      }
    }
    return { root, brakeLightMat };
  }

  const style: CarDefinition['styleTag'] = spec.isLuxury ? 'supercar' : spec.kind === 'suv' ? 'van' : 'sedan';
  const w = spec.isLuxury ? 1.94 : 1.82;
  root.add(createContactShadow(w * 1.48, 5.2));

  const paintMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(spec.color),
    metalness: spec.isLuxury ? 0.72 : 0.3,
    roughness: spec.isLuxury ? 0.14 : 0.28,
    clearcoat: 0.9,
  });
  const body = new THREE.Mesh(createSculptedCarBodyGeometry(style, w), paintMat);
  const win = new THREE.Mesh(
    new THREE.BoxGeometry(w - 0.04, 0.38, style === 'van' ? 2.4 : 1.75),
    new THREE.MeshStandardMaterial({ color: 0x0b1324, roughness: 0.08, metalness: 0.3 })
  );
  win.position.set(0, style === 'supercar' ? 1.04 : 1.2, 0.15);
  root.add(body, win);

  // 前后灯组
  const headMat = new THREE.MeshBasicMaterial({ color: 0xfef9c3 });
  for (const sx of [-0.6, 0.6]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.12, 0.08), headMat);
    hl.position.set(sx, 0.66, -2.18);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.13, 0.08), brakeLightMat);
    tl.position.set(sx, 0.74, 2.18);
    root.add(hl, tl);
  }

  // 豪车金色光圈与天价标识
  if (spec.isLuxury) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(1.5, 1.76, 28),
      new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide, transparent: true, opacity: 0.82 })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.06;
    root.add(ring);
  }

  // 4 个 5 辐轮毂
  for (const wx of [-w / 2, w / 2]) {
    for (const wz of [-1.35, 1.35]) {
      const wheel = createDetailedWheel(0.34, 0.24, spec.isLuxury);
      wheel.position.set(wx, 0.34, wz);
      root.add(wheel);
    }
  }

  return { root, brakeLightMat };
}

/** 创建 3D 立体步行行人 / 招手乘客小人 */
export function buildHuman3D(shirtColorHex: number, pantsColorHex = 0x1e293b): Human3DRig {
  const root = new THREE.Group();
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xfdba74, roughness: 0.58 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x1e1b18, roughness: 0.85 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: shirtColorHex, roughness: 0.55 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: pantsColorHex, roughness: 0.78 });

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.19, 14, 14), skinMat);
  head.position.set(0, 1.56, 0);
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), hairMat);
  hair.position.set(0, 1.59, 0);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.56, 0.24), shirtMat);
  torso.position.set(0, 1.06, 0);

  const armGeo = new THREE.BoxGeometry(0.12, 0.46, 0.12);
  const leftArm = new THREE.Mesh(armGeo, shirtMat);
  leftArm.position.set(-0.27, 1.06, 0);
  const rightArm = new THREE.Mesh(armGeo, shirtMat);
  rightArm.position.set(0.27, 1.06, 0);

  const legGeo = new THREE.BoxGeometry(0.15, 0.62, 0.15);
  const leftLeg = new THREE.Mesh(legGeo, pantsMat);
  leftLeg.position.set(-0.1, 0.35, 0);
  const rightLeg = new THREE.Mesh(legGeo, pantsMat);
  rightLeg.position.set(0.1, 0.35, 0);

  root.add(head, hair, torso, leftArm, rightArm, leftLeg, rightLeg);
  return { root, leftArm, rightArm, leftLeg, rightLeg, torso, head };
}
