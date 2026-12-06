import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export { T };
export const C = {
  navy: '#20363e', ink: '#29494d', pine: '#22695e', mint: '#7fc6aa',
  paper: '#fff1cd', cream: '#eddbb4', brass: '#e9ac52', gold: '#ffd15b',
  coral: '#df694f', rose: '#f3a185', sea: '#459baf', sky: '#94d7e2',
  hull: '#176e73', white: '#fff7df', steel: '#899fa2', road: '#566874',
};
const surfaces = {
  clay: new T.MeshStandardMaterial({vertexColors:true, roughness:0.89}),
  enamel: new T.MeshStandardMaterial({vertexColors:true, roughness:0.31, metalness:0.13}),
  glass: new T.MeshStandardMaterial({vertexColors:true, roughness:0.19, metalness:0.32, side:T.DoubleSide}),
  glazing: new T.MeshPhysicalMaterial({vertexColors:true,roughness:.23,metalness:.025,transparent:true,opacity:.58,depthWrite:false,side:T.DoubleSide,forceSinglePass:true}),
  bright: new T.MeshBasicMaterial({vertexColors:true}),
  metal: new T.MeshStandardMaterial({vertexColors:true, roughness:0.34, metalness:0.45}),
  fabric: new T.MeshStandardMaterial({vertexColors:true, roughness:0.96, side:T.DoubleSide}),
};
const geoCache=new Map();
function geometry(key,make) {
  if(!geoCache.has(key)) geoCache.set(key,make());
  return geoCache.get(key);
}
const boxGeo=geometry('cube',()=>new T.BoxGeometry(1,1,1));
const ballGeo=geometry('ball',()=>new T.SphereGeometry(1,12,8));
export function group(parent,x=0,y=0,z=0,ry=0){
  const g=new T.Group(); parent?.add(g);g.position.set(x,y,z);g.rotation.y=ry;return g;
}
export function part(parent,geo,color,x=0,y=0,z=0,mat='clay'){
  const m=new T.Mesh(geo,surfaces[mat]);m.userData.tint=new T.Color(color);
  m.position.set(x,y,z);parent.add(m);return m;
}
export function box(p,col,x,y,z,w,h,d,mat='clay'){
  const m=part(p,boxGeo,col,x,y,z,mat);m.scale.set(w,h,d);return m;
}
export function round(p,col,x,y,z,w,h,d,r=0.12,mat='clay'){
  const radius=Math.min(r,w*.46,h*.46,d*.46);
  const key=['r',w,h,d,radius].join('/');
  return part(p,geometry(key,()=>new RoundedBoxGeometry(w,h,d,1,radius)),col,x,y,z,mat);
}
export function ball(p,col,x,y,z,rx,ry,rz,mat='clay'){
  const m=part(p,ballGeo,col,x,y,z,mat);m.scale.set(rx,ry,rz);return m;
}
export function cyl(p,col,x,y,z,top,bottom,h,n=16,mat='clay'){
  const key=['c',top,bottom,h,n].join('/');
  return part(p,geometry(key,()=>new T.CylinderGeometry(top,bottom,h,n)),col,x,y,z,mat);
}
export function ring(p,col,x,y,z,r,tube,mat='metal'){
  return part(p,geometry('t'+[r,tube],()=>new T.TorusGeometry(r,tube,7,36)),col,x,y,z,mat);
}
export function bar(p,col,a,b,r=0.06,mat='clay',sides=8){
  const start=new T.Vector3(...a), end=new T.Vector3(...b),dir=end.clone().sub(start);
  const m=part(p,geometry('rod'+sides,()=>new T.CylinderGeometry(1,1,1,sides)),col);
  m.scale.set(r,dir.length(),r);m.position.copy(start.add(end).multiplyScalar(.5));
  m.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),dir.normalize());return m;
}
export function panel(p,col,points,mat='clay'){
  const pos=[],uv=[];
  for(let i=1;i<points.length-1;i++){
    for(const j of [0,i,i+1]){pos.push(...points[j]);uv.push(0,0);}
  }
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geo.computeVertexNormals();
  return part(p,geo,col,0,0,0,mat);
}
// Merge meshes into material batches in local coordinates. City batches retain
// spatial bounds for culling. Animated axles, wheels and people are baked separately.
export function bake(g,cell=0,shadows=true){
  g.updateWorldMatrix(true,true);
  const inv=g.matrixWorld.clone().invert(), batches=new Map();
  g.traverse(m=>{
    if(!m.isMesh)return;
    const transform=new T.Matrix4().multiplyMatrices(inv,m.matrixWorld);
    const origin=new T.Vector3().setFromMatrixPosition(transform);
    const key=m.material.uuid+(cell?'/'+Math.floor(origin.x/cell)+'/'+Math.floor(origin.z/cell):'');
    if(!batches.has(key))batches.set(key,{mat:m.material,pieces:[]});
    const geo=m.geometry.index?m.geometry.toNonIndexed():m.geometry.clone();
    geo.applyMatrix4(transform);
    for(const k of Object.keys(geo.attributes)) if(!['position','normal','uv','color'].includes(k))geo.deleteAttribute(k);
    if(!geo.getAttribute('normal'))geo.computeVertexNormals();
    const n=geo.getAttribute('position').count;
    if(!geo.getAttribute('uv'))geo.setAttribute('uv',new T.BufferAttribute(new Float32Array(n*2),2));
    if(m.material.vertexColors && !geo.getAttribute('color')){
      const rgb=m.userData.tint??new T.Color(1,1,1);
      const values=new Float32Array(n*3);
      for(let i=0;i<n;i++)rgb.toArray(values,3*i);
      geo.setAttribute('color',new T.BufferAttribute(values,3));
    }
    batches.get(key).pieces.push(geo);
  });
  g.clear();
  for(const {mat,pieces} of batches.values()){
    const geo=mergeGeometries(pieces,false);
    if(!geo)throw new Error('Geometry batch mismatch');
    geo.computeBoundingSphere();
    const mesh=new T.Mesh(geo,mat);
    mesh.castShadow=shadows && !mat.transparent && !mat.isMeshBasicMaterial;
    mesh.receiveShadow=!mat.isMeshBasicMaterial;
    g.add(mesh);for(const piece of pieces)piece.dispose();
  }
  return g;
}
const textureCache=new Map();
export function canvasTexture(key,w,h,draw){
  if(textureCache.has(key))return textureCache.get(key);
  const c=document.createElement('canvas');c.width=w;c.height=h;
  draw(c.getContext('2d'),w,h);
  const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=4;
  textureCache.set(key,tex);return tex;
}
const signMaterials=new Map();
export function decal(p,tex,x,y,z,w,h,ry=0,alpha=false){
  const key=tex.uuid+alpha;
  if(!signMaterials.has(key))signMaterials.set(key,new T.MeshStandardMaterial({map:tex,roughness:.85,
    transparent:alpha,depthWrite:!alpha,polygonOffset:true,polygonOffsetFactor:-1,side:T.DoubleSide}));
  const m=new T.Mesh(new T.PlaneGeometry(w,h),signMaterials.get(key));
  m.position.set(x,y,z);m.rotation.y=ry;p.add(m);return m;
}
export function label(p,text,x,y,z,w,h,bg,fg,ry=0){
  const tex=canvasTexture(['label',text,bg,fg,w/h].join('|'),512,Math.max(50,Math.min(320,Math.round(512*h/w))), (c,W,H)=>{
    c.fillStyle=bg;c.fillRect(0,0,W,H);c.fillStyle=fg;
    c.font='900 '+Math.round(H*.66)+'px system-ui, sans-serif';c.textAlign='center';c.textBaseline='middle';
    c.fillText(text,W/2,H*.48,W*.91);
  });
  return decal(p,tex,x,y,z,w,h,ry);
}
export function seedRandom(seed){
  let state=seed>>>0;return ()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296;};
}
export const mix=(a,b,t)=>a+(b-a)*t;
export const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
export const angleDiff=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b));
export const smooth=(s,dt)=>1-Math.exp(-s*dt);
export function softShadow(parent,width,length,opacity=.39){
  const texture=canvasTexture('ambient-contact',128,128,(ctx,w,h)=>{
    const grad=ctx.createRadialGradient(w/2,h/2,12,w/2,h/2,63);
    grad.addColorStop(0,'#172c37');grad.addColorStop(.48,'rgba(23,44,55,.8)');grad.addColorStop(1,'rgba(23,44,55,0)');
    ctx.fillStyle=grad;ctx.fillRect(0,0,w,h);
  });
  const m=new T.Mesh(new T.PlaneGeometry(width,length),new T.MeshBasicMaterial({map:texture,transparent:true,opacity,depthWrite:false}));
  m.rotation.x=-Math.PI/2;m.position.y=.026;parent.add(m);return m;
}
