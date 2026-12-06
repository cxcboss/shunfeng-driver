import { T,group,isLean,sharedSurface } from './art.js';
import { unzlibSync } from 'three/addons/libs/fflate.module.js';
import libraryUrl from './assets/harbor-meshes.bin?url';

const library=new Map();
const clay=new T.MeshStandardMaterial({vertexColors:true,roughness:.79});
const paint=new T.MeshStandardMaterial({vertexColors:true,roughness:.39,metalness:.11});
const toLinear=Uint8Array.from({length:256},(_,i)=>Math.round(new T.Color(i/255,0,0).convertSRGBToLinear().r*255));
const facades={
  'building-type-b':[[235,187,157],[174,99,70]],'building-type-d':[[180,215,204],[61,127,126]],
  'building-type-g':[[241,218,167],[178,114,83]],'building-type-k':[[226,198,179],[105,141,158]],
  'building-type-m':[[202,218,190],[85,136,118]],'building-e':[[238,203,166],[178,120,80]],
  'building-j':[[202,210,188],[78,139,133]],'building-c':[[231,190,165],[169,100,76]],
  'building-k':[[229,215,179],[109,146,132]],'building-g':[[196,212,208],[92,139,151]]
};
function harmonize(r,g,b,name,height){
  const house=name.startsWith('building');
  const colors=facades[name];
  if(house && g>r*1.35 && g>b*1.18){
    const c=height>.275&&colors?colors[1]:[87,156,111];
    return c.map(v=>Math.round(v*(.72+g/630)));
  }
  if(house && Math.min(r,g,b)>193) return (colors?.[0]||[241,218,184]).map(v=>Math.round(v*(.73+r/900)));
  if(house && b>r*1.2 && r<178 && g>r) return [Math.round(r*.71),Math.round(g*.98),Math.round(b*.91)];
  if(!house && b>r*1.15 && r>150 && b>205) return [90,141,150];
  return [Math.min(255,r*.91+13),Math.min(255,g*.88+16),Math.min(255,b*.79+19)].map(Math.round);
}
export async function loadMeshes(){
  const response=await fetch(libraryUrl);
  if(!response.ok)throw Error('场景模型加载失败');
  const inflated=unzlibSync(new Uint8Array(await response.arrayBuffer()));
  const data=inflated.buffer.slice(inflated.byteOffset,inflated.byteOffset+inflated.byteLength);
  const headerLength=new DataView(data).getUint32(0,true);
  const meta=JSON.parse(new TextDecoder().decode(new Uint8Array(data,4,headerLength)));
  const body=(headerLength+7)&~3;
  for(const [name,parts] of Object.entries(meta)){
    const root=group(),wheels=[];
    for(const p of parts){
      let off=body+p.o,n=p.v*3;
      const coords=new Uint16Array(data,off,n);off+=n*2;
      const normals=new Int8Array(data,off,n);off+=n;
      const colors=new Uint8Array(data,off,n);off+=n;
      const positions=new Float32Array(n),linear=new Float32Array(n),normal=new Float32Array(n);
      for(let i=0;i<p.v;i++){
        const j=i*3;
        const color=harmonize(colors[j],colors[j+1],colors[j+2],name,coords[j+1]/65535);
        for(let k=0;k<3;k++){
          positions[j+k]=p.min[k]+coords[j+k]*p.span[k]/65535;
          normal[j+k]=normals[j+k]/127;linear[j+k]=toLinear[color[k]]/255;
        }
      }
      const geo=new T.BufferGeometry();
      geo.setAttribute('position',new T.BufferAttribute(positions,3));
      geo.setAttribute('normal',new T.BufferAttribute(normal,3));
      geo.setAttribute('color',new T.BufferAttribute(linear,3));
      geo.setIndex(new T.BufferAttribute(new Uint16Array(data,off,p.n),1));
      geo.computeBoundingBox();const center=new T.Vector3();
      if(p.id.startsWith('wheel'))geo.boundingBox.getCenter(center);
      geo.translate(-center.x,-center.y,-center.z);
      const mat=isLean()?sharedSurface(name.startsWith('building')?'clay':'enamel'):name.startsWith('building')?clay:paint;
      const mesh=new T.Mesh(geo,mat);
      mesh.name=p.id;mesh.position.copy(center);mesh.castShadow=true;mesh.receiveShadow=true;root.add(mesh);
      if(p.id.startsWith('wheel'))wheels.push(mesh);
    }
    const bounds=new T.Box3().setFromObject(root);
    library.set(name,{root,size:bounds.getSize(new T.Vector3()),bottom:bounds.min.y,center:bounds.getCenter(new T.Vector3()),wheels});
  }
}
export function model(parent,name,x,y,z,size,axis='x',yaw=0){
  const src=library.get(name);
  if(!src)throw Error('Unknown model '+name);
  const root=group(parent,x,y,z,yaw), scale=size/src.size[axis];
  const copy=src.root.clone(true);copy.scale.setScalar(scale);
  copy.position.set(-src.center.x*scale,-src.bottom*scale,-src.center.z*scale);
  root.add(copy);return {root,copy,size:src.size.clone().multiplyScalar(scale)};
}
