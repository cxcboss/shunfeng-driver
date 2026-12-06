import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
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
const wheelCache=new Map<string,THREE.BufferGeometry>();
const alloyRubber=new THREE.MeshStandardMaterial({vertexColors:true,roughness:0.57,metalness:0.25});

function createDetailedWheel(radius=0.36,width=0.25,sport=false):THREE.Group {
  const key=[radius,width,sport].join('/');
  let wheelGeometry=wheelCache.get(key);
  if(!wheelGeometry) {
    const pieces:THREE.BufferGeometry[]=[];
    const add=(geometry:THREE.BufferGeometry,hex:number)=>{
      const g=geometry.index?geometry.toNonIndexed():geometry;
      const rgb=new THREE.Color(hex);
      const colors=new Float32Array(g.getAttribute('position').count*3);
      for(let i=0;i<colors.length;i+=3)rgb.toArray(colors,i);
      g.setAttribute('color',new THREE.BufferAttribute(colors,3));
      pieces.push(g);
    };
    // The lathed shoulder rounds into a recessed sidewall and a raised alloy lip.
    const profile=[[-0.45,0.61],[-0.51,0.70],[-0.52,0.84],[-0.43,0.96],[-0.30,1],[0.30,1],[0.43,0.96],[0.52,0.84],[0.51,0.70],[0.45,0.61]];
    const tire=new THREE.LatheGeometry(profile.map(([x,r])=>new THREE.Vector2(r*radius,x*width)),32);
    add(tire.rotateZ(-Math.PI/2),0x21272a);
    add(new THREE.CylinderGeometry(radius*0.65,radius*0.65,width*0.87,28).rotateZ(Math.PI/2),0x38444a);
    for(const face of [-1,1]) {
      const x=face*width*0.49;
      add(new THREE.TorusGeometry(radius*0.65,radius*0.038,5,28).rotateY(Math.PI/2).translate(x,0,0),0xb5bfbd);
      for(let i=0;i<6;i++) {
        const angle=i*Math.PI/3+0.14;
        const blade=new THREE.BoxGeometry(width*0.09,radius*0.51,radius*0.12);
        blade.translate(0,radius*0.35,0).rotateX(angle).translate(x,0,0);
        add(blade,0xd8d9cf);
      }
      if(sport)add(new THREE.BoxGeometry(0.04,radius*0.46,radius*0.18).translate(x*0.91,0,-radius*0.45),0xbf4731);
    }
    add(new THREE.CylinderGeometry(radius*0.16,radius*0.16,width*1.07,12).rotateZ(Math.PI/2),0x9ca8ac);
    wheelGeometry=mergeGeometries(pieces)!;
    wheelCache.set(key,wheelGeometry);
    for(const g of pieces)g.dispose();
  }
  const wheel=new THREE.Group();
  wheel.add(new THREE.Mesh(wheelGeometry,alloyRubber));
  return wheel;
}

export function disposeVehicleRig(group:THREE.Group, retained:THREE.Texture[]=[]):void {
  const sharedGeometry=new Set(wheelCache.values());
  const materials=new Set<THREE.Material>();
  const textures=new Set<THREE.Texture>();
  group.traverse(obj=>{
    if(!(obj instanceof THREE.Mesh))return;
    if(!sharedGeometry.has(obj.geometry))obj.geometry.dispose();
    for(const m of Array.isArray(obj.material)?obj.material:[obj.material]) {
      if(m!==alloyRubber)materials.add(m);
    }
  });
  for(const mat of materials) {
    for(const value of Object.values(mat))if(value instanceof THREE.Texture && !retained.includes(value))textures.add(value);
    mat.dispose();
  }
  for(const texture of textures)texture.dispose();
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
 * 分截面构建车身并为轮拱预留真实空间。
 * 局部坐标：X 为车宽方向，Y 为高度，-Z 为车头方向
 */
// Stations follow the wheel arches. Each ring narrows at the sill, shoulder and crown.
function createSculptedCarBodyGeometry(style: CarDefinition['styleTag'], width: number): THREE.BufferGeometry {
  const length = style === 'luxury' ? 4.84 : style === 'supercar' ? 4.5 : 4.38;
  const axle = length * 0.31;
  const stations = [-length / 2, -length / 2 + 0.14, -0.65, 0, 0.65, length / 2 - 0.14, length / 2];
  for (const hub of [-axle, axle]) {
    for (let i = 0; i <= 12; i++) stations.push(hub - 0.415 * Math.cos(i * Math.PI / 12));
  }
  stations.sort((a, b) => a - b);
  const pos: number[] = [], index: number[] = [];
  const ring = 10;
  for (const z of stations) {
    const tip = Math.max(0, (Math.abs(z) - length / 2 + 0.45) / 0.45);
    const w = width * 0.5 - tip * 0.13;
    const d = Math.min(Math.abs(z - axle), Math.abs(z + axle));
    const arch = d <= 0.415 ? 0.36 + Math.sqrt(Math.max(0, 0.415 ** 2 - d ** 2)) : 0.30;
    const shoulder = (style === 'supercar' ? 0.88 : 0.98) - tip * 0.14;
    const section = [[-w + 0.10,arch],[-w,arch+0.025],[-w,shoulder-0.1],[-w+0.045,shoulder],[-w+0.20,shoulder+0.025],
                     [w-0.20,shoulder+0.025],[w-0.045,shoulder],[w,shoulder-0.1],[w,arch+0.025],[w-0.10,arch]];
    const base = pos.length / 3;
    for (const [x,y] of section) pos.push(x,y,z);
    if (base) for (let i=0; i<ring; i++) {
      const j=(i+1)%ring;
      index.push(base-ring+i,base+i,base+j,base-ring+i,base+j,base-ring+j);
    }
  }
  for (let k=1; k<ring-1; k++) {
    const end=pos.length/3-ring;
    index.push(0,k,k+1,end,end+k+1,end+k);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

function addGreenhouse(parent: THREE.Group, style: CarDefinition['styleTag'], width: number, paint: THREE.Material) {
  const van = style === 'van', sport = style === 'supercar';
  const belt = sport ? 0.896 : 0.99;
  const roof = van ? 1.77 : sport ? 1.26 : style === 'ev' ? 1.44 : 1.51;
  const w = width / 2 - 0.07, top = w - (sport ? 0.21 : 0.14);
  const front = van ? -1.62 : -1.19, rear = van ? 2.01 : style === 'ev' ? 1.68 : 1.5;
  const a = van ? -1.08 : -0.56, b = van ? 1.66 : sport ? 0.49 : 0.81;
  const glass = new THREE.MeshStandardMaterial({ color: 0x253f52, roughness: 0.24, metalness: 0.32, side: THREE.DoubleSide });
  const pillar = new THREE.MeshStandardMaterial({color:0x182733,roughness:0.5,side:THREE.DoubleSide});
  type Point = [number,number,number];
  const quad = (pts: Point[], material: THREE.Material) => {
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(pts.flat(),3));
    geom.setIndex([0,1,2,0,2,3]); geom.computeVertexNormals();
    parent.add(new THREE.Mesh(geom,material));
  };
  quad([[-w,belt,front],[-top,roof,a],[top,roof,a],[w,belt,front]],glass);
  // The hatch surround, gasket and defroster share the exact rake of the backlight.
  const rearPoint=(u:number,v:number,offset=0):Point=>
    [u*(w+(top-w)*v),belt+(roof-belt)*v,rear+(b-rear)*v+offset];
  const patch=(u0:number,u1:number,v0:number,v1:number,mat:THREE.Material,d=0)=>
    quad([rearPoint(u1,v0,d),rearPoint(u1,v1,d),rearPoint(u0,v1,d),rearPoint(u0,v0,d)],mat);
  patch(-1,1,0,1,paint);
  patch(-0.91,0.91,0.09,0.945,pillar,0.005);
  patch(-0.885,0.885,0.13,0.92,glass,0.009);
  const heater=new THREE.MeshStandardMaterial({color:0x586978,roughness:0.6});
  for(let i=1;i<=5;i++)patch(-0.84,0.84,0.16+i*0.105,0.167+i*0.105,heater,0.014);
  if(van || style==='ev') {
    quad([rearPoint(-0.16,0.14,0.023),rearPoint(-0.14,0.175,0.023),
          rearPoint(0.56,0.245,0.023),rearPoint(0.56,0.212,0.023)],pillar);
  }
  for (const sign of [-1,1]) {
    const side = (z0:number,z1:number,u0:number,u1:number,mat:THREE.Material) => {
      const pts:Point[]=[[sign*w,belt,z0],[sign*w,belt,z1],[sign*top,roof,u1],[sign*top,roof,u0]];
      quad(sign>0 ? pts.reverse() : pts,mat);
    };
    side(front,front+0.095,a,a+0.085,paint);
    side(front+0.095,-0.04,a+0.085,0.06,glass);
    side(-0.04,0.045,0.06,0.145,pillar);
    if(van) {
      side(0.045,0.99,0.145,0.92,glass);
      side(0.99,1.075,0.92,1.005,pillar);
      side(1.075,rear-0.16,1.005,b-0.12,glass);
    } else side(0.045,rear-0.16,0.145,b-0.12,glass);
    side(rear-0.16,rear,b-0.12,b,paint);
  }
  const cap = new THREE.Mesh(new RoundedBoxGeometry(top*2+0.04,0.095,b-a+0.095,2,0.045),van?new THREE.MeshStandardMaterial({color:0xe9dfc6,roughness:0.41}):paint);
  cap.position.set(0,roof+0.025,(a+b)/2);
  parent.add(cap);
  if(van)for(const side of [-1,1]){
    const rail=new THREE.Mesh(new RoundedBoxGeometry(0.052,0.065,1.95,2,0.022),pillar);
    rail.position.set(side*(top-0.095),roof+0.145,0.26);
    parent.add(rail);
    for(const z of [-0.62,1.13]) {
      const foot=new THREE.Mesh(new THREE.BoxGeometry(0.085,0.06,0.18),pillar);
      foot.position.set(rail.position.x,roof+0.103,z); parent.add(foot);
    }
  }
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
  bodyGroup.add(new THREE.Mesh(createSculptedCarBodyGeometry(car.styleTag, carW), paintMat));
  addGreenhouse(bodyGroup, car.styleTag, carW, paintMat);

  // 3. 车身强调拉花 / 侧裙 / 前唇
  const accentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(car.accentColor),
    metalness: 0.5,
    roughness: 0.25,
  });
  if (isSupercar) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.22,0.012,0.74),accentMat);
    stripe.position.set(0,0.91,-1.56);
    bodyGroup.add(stripe);
  }
    const frontSplitter = new THREE.Mesh(new RoundedBoxGeometry(carW - 0.13, 0.12, 0.28,2,0.055), darkTrimMat);
  frontSplitter.position.set(0, 0.38, -carL / 2 + 0.06);
  const rearDiffuser = new THREE.Mesh(new RoundedBoxGeometry(carW - 0.13, 0.145, 0.29,2,0.066), darkTrimMat);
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
  rightDoorPivot.position.set(carW / 2 + 0.004, 0.64, -0.38);
  const doorPanel = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.43, 1.06), paintMat);
  doorPanel.position.set(0, 0, 0.53);
  const doorHandle = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.045, 0.18), chromeMat);
  doorHandle.position.set(0.04, 0.16, 0.84);
  rightDoorPivot.add(doorPanel, doorHandle);
  bodyGroup.add(rightDoorPivot);
  for (const side of [-1,1]) {
    const molding = new THREE.Mesh(new THREE.BoxGeometry(0.035,0.052,1.77),darkTrimMat);
    molding.position.set(side*(carW/2+0.012),0.36,0);
    bodyGroup.add(molding);
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.032,0.042,0.17),chromeMat);
    handle.position.set(side*(carW/2+0.024),0.87,0.84);
    bodyGroup.add(handle);
  }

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
    const surround=new THREE.Mesh(new RoundedBoxGeometry(0.42,0.155,0.095,2,0.042),darkTrimMat);
    surround.position.set(sx,0.76,carL/2-0.007);
    bodyGroup.add(surround);
    const bl = new THREE.Mesh(new RoundedBoxGeometry(0.395, 0.064, 0.035,2,0.015), bMat);
    bl.position.set(sx, 0.786, carL / 2 + 0.036);
    bodyGroup.add(bl);
    brakeLights.push(bl);

    const rMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, emissive: 0xffffff, emissiveIntensity: 0 });
    const rl = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.027, 0.03), rMat);
    rl.position.set(sx * 0.90, 0.72, carL / 2 + 0.037);
    bodyGroup.add(rl);
    reverseLights.push(rl);

    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.22, 12), chromeMat);
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(sx * 0.75, 0.36, carL / 2 + 0.06);
    bodyGroup.add(pipe);
  }

  // 绿色新能源 / 蓝色燃油车牌
  const tag=document.createElement('canvas'); tag.width=256; tag.height=64;
  const ctx=tag.getContext('2d')!;
  ctx.fillStyle=isEv?'#a1d3a0':'#324b59'; ctx.fillRect(0,0,256,64);
  ctx.strokeStyle='#ddd7bd';ctx.lineWidth=4;ctx.strokeRect(4,4,248,56);
  ctx.fillStyle='#fff1d3';ctx.font='bold 42px sans-serif';ctx.textAlign='center';ctx.fillText('SF · 0628',128,47);
  const tagTexture=new THREE.CanvasTexture(tag);tagTexture.colorSpace=THREE.SRGBColorSpace;
  const plate=new THREE.Mesh(new THREE.PlaneGeometry(0.52,0.14),new THREE.MeshBasicMaterial({map:tagTexture}));
  plate.position.set(0,0.60,carL/2+0.012);
  const grip=new THREE.Mesh(new RoundedBoxGeometry(0.33,0.038,0.06,1,0.015),chromeMat);
  grip.position.set(0,0.755,carL/2+0.008);
  bodyGroup.add(plate,grip);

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
  const wheelX = carW / 2 - 0.09;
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
    for (const z of [-0.64, 0.64]) {
      const wheel = createDetailedWheel(0.25,0.13,false);
      wheel.position.set(0,0.25,z);
      root.add(wheel);
    }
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
  root.add(body);
  addGreenhouse(root, style, w, paintMat);
  if (spec.kind === 'taxi_npc') {
    const sign = new THREE.Mesh(new THREE.BoxGeometry(0.64,0.17,0.31), new THREE.MeshBasicMaterial({color:0xffe5a1}));
    sign.position.set(0,1.65,0.15);
    root.add(sign);
  }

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
  for (const wx of [-w / 2 + 0.08, w / 2 - 0.08]) {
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
