import {atDistance,distance,LANE,intersects,streetY} from './town.js';

function trail(corners){
  const raw=corners.map(([x,z])=>({x,z}));
  const points=[];let length=0;
  const add=p=>{if(points.length)length+=distance(points.at(-1),p);points.push({...p,s:length})};
  const straight=p=>{const a=points.at(-1);if(!a){add(p);return}
    const n=Math.ceil(distance(a,p)/1.5);for(let j=1;j<=n;j++){const t=j/n;add({x:a.x+(p.x-a.x)*t,z:a.z+(p.z-a.z)*t})}};
  raw.forEach((p,i)=>{
    const a=raw[(i+raw.length-1)%raw.length],b=raw[(i+1)%raw.length];
    const tx=Math.sign(p.x-a.x),tz=Math.sign(p.z-a.z),ux=Math.sign(b.x-p.x),uz=Math.sign(b.z-p.z);
    const first={x:p.x-tz*LANE-tx*8.5,z:p.z+tx*LANE-tz*8.5};
    const last={x:p.x-uz*LANE+ux*8.5,z:p.z+ux*LANE+uz*8.5};
    const corner={x:p.x-(tz+uz)*LANE,z:p.z+(tx+ux)*LANE};
    straight(first);
    for(let j=1;j<=14;j++){
      const t=j/14,u=1-t;
      add({x:u*u*first.x+2*u*t*corner.x+t*t*last.x,z:u*u*first.z+2*u*t*corner.z+t*t*last.z});
    }
  });
  straight(points[0]);return {length,points};
}
const circuits=[
  [[0,52],[0,0],[52,0],[52,52]],
  [[-52,0],[52,0],[52,-52],[-52,-52]],
  [[-52,52],[0,52],[0,-52],[-52,-52]],
  [[52,52],[-52,52],[-52,-52],[52,-52]],
  [[0,-52],[0,0],[-52,0],[-52,-52]],
  [[52,0],[0,0],[0,52],[52,52]],
].map(trail);
const fleet=[
  ['sedan',0,.56,4.08,5.9],['delivery',1,.68,4.52,5.0],['suv',2,.23,4.23,5.4],
  ['hatchback-sports',3,.38,3.8,6.2],['van',4,.64,4.29,5.1],['sedan',5,.73,4.08,5.7],
  ['delivery',3,.90,4.52,5.1],['suv',1,.23,4.23,5.8],
];
function pose(c,s){
  const route=c.route,length=route.length;
  const p=atDistance(route,s%length),q=atDistance(route,(s+.16)%length);
  return {x:p.x,z:p.z,y:streetY(p.x,p.z),yaw:Math.atan2(p.x-q.x,p.z-q.z),w:c.w,l:c.l};
}
export function createTraffic(player){
  const cars=[];
  fleet.forEach(([model,ci,f,len,cruise],id)=>{
    const route=circuits[ci],car={id,model,route,w:model==='delivery'?1.04:.98,l:len/2,length:len,cruise,s:route.length*f,speed:0,brake:false};
    let p=pose(car,car.s);
    for(let j=0;j<50 && ([player,...cars].some(c=>distance(c,p)<12));j++){car.s=(car.s+7)%route.length;p=pose(car,car.s)}
    Object.assign(car,p);cars.push(car);
  });
  return cars;
}
export function signal(t){
  const v=t%23;
  return {ns:v<9?'green':v<10.8?'amber':'red',ew:v>=11.6&&v<20.8?'green':v>=20.8&&v<22.6?'amber':'red'};
}
export function approachingCenter(p){
  const fx=-Math.sin(p.yaw),fz=-Math.cos(p.yaw);
  if(Math.abs(fz)>.84&&Math.abs(p.x)<5.5&&p.z*fz<0 && Math.abs(p.z)<25)return {axis:'ns',distance:Math.abs(p.z)};
  if(Math.abs(fx)>.84&&Math.abs(p.z)<5.5&&p.x*fx<0 && Math.abs(p.x)<25)return {axis:'ew',distance:Math.abs(p.x)};
  return null;
}
function junctionAhead(p){
  const x=Math.round(p.x/52)*52,z=Math.round(p.z/52)*52;
  const vx=x-p.x,vz=z-p.z,fx=-Math.sin(p.yaw),fz=-Math.cos(p.yaw);
  const along=vx*fx+vz*fz,lateral=Math.abs(vx*fz-vz*fx);
  return along>0&&along<22&&lateral<5.6?{x,z,along}:null;
}
export function moveTraffic(cars,player,t,dt){
  const lights=signal(t);
  for(const car of cars){
    let target=car.cruise;
    const approach=approachingCenter(car);
    if(approach&&lights[approach.axis]!=='green'&&approach.distance>9)
      target=Math.min(target,Math.max(0,(approach.distance-9.5-car.l)*1.5));
    const j=junctionAhead(car);
    if(j && j.along>7.7){
      for(const other of [player,...cars]){
        if(other===car || Math.abs(Math.cos(car.yaw-other.yaw))>.78)continue;
        const d=Math.hypot(other.x-j.x,other.z-j.z),oj=junctionAhead(other);
        const closing=oj&&oj.x===j.x&&oj.z===j.z;
        const otherV=other.speed??Math.abs(other.v);
        const earlier=closing&&otherV>.65&&(oj.along<j.along-1.6 ||
          (Math.abs(oj.along-j.along)<2.2 && (other===player||other.id<car.id)));
        if(d<8.4||earlier)target=Math.min(target,Math.max(0,(j.along-8.7-car.l)*1.38));
      }
    }
    const fx=-Math.sin(car.yaw),fz=-Math.cos(car.yaw);
    for(const other of [player,...cars]){
      if(other===car || Math.abs(other.y-car.y)>2.5)continue;
      const dx=other.x-car.x,dz=other.z-car.z,along=dx*fx+dz*fz;
      if(along>0&&along<15&&Math.abs(dx*fz-dz*fx)<2.05)
        target=Math.min(target,Math.max(0,(along-car.l-other.l-1.15)*1.20));
    }
    car.brake=target<car.speed-.35 || target<.3;
    car.speed+=Math.max(-6.8*dt,Math.min(1.9*dt,target-car.speed));
    const s=(car.s+car.speed*dt)%car.route.length,next=pose(car,s);
    if([player,...cars].some(other=>other!==car && Math.abs(next.y-other.y)<2.5&&intersects(next,other))){
      car.speed=0;car.brake=true;continue;
    }
    Object.assign(car,next);car.s=s;
  }
}
