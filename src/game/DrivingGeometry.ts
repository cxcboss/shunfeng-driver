import { cityRoadNetwork } from './CityRoadNetwork';
import type { CarDefinition } from '../types';
import type { TrafficVehicleKind } from '../core/trafficModel';

export interface Footprint { x:number; z:number; heading:number; halfWidth:number; halfLength:number }
export interface Point3 {x:number; y:number; z:number}
export interface Solid extends Footprint {bottom:number; top:number}

export function playerSize(style:CarDefinition['styleTag']) {
  return {halfWidth:style==='supercar'?1.12:1.07,halfLength:style==='luxury'?2.54:style==='supercar'?2.37:2.31};
}
export function trafficSize(kind:TrafficVehicleKind) {
  if (kind==='truck') return {halfWidth:1.35,halfLength:3.76};
  if (kind==='ebike') return {halfWidth:0.28,halfLength:0.90};
  return {halfWidth:1.0,halfLength:kind==='luxury'?2.27:2.22};
}

// Separating-axis test on both vehicles' local axes.
export function overlaps(a:Footprint,b:Footprint):boolean {
  const dx=b.x-a.x, dz=b.z-a.z;
  if (Math.abs(dx)>a.halfLength+a.halfWidth+b.halfLength+b.halfWidth ||
      Math.abs(dz)>a.halfLength+a.halfWidth+b.halfLength+b.halfWidth) return false;
  const ac=Math.cos(a.heading), as=Math.sin(a.heading), bc=Math.cos(b.heading), bs=Math.sin(b.heading);
  const c=Math.abs(ac*bc+as*bs), s=Math.abs(as*bc-ac*bs);
  return Math.abs(dx*ac-dz*as)<a.halfWidth+b.halfWidth*c+b.halfLength*s &&
    Math.abs(dx*as+dz*ac)<a.halfLength+b.halfLength*c+b.halfWidth*s &&
    Math.abs(dx*bc-dz*bs)<b.halfWidth+a.halfWidth*c+a.halfLength*s &&
    Math.abs(dx*bs+dz*bc)<b.halfLength+a.halfLength*c+a.halfWidth*s;
}

export function fitsRoad(car:Footprint):boolean {
  const c=Math.cos(car.heading), s=Math.sin(car.heading);
  for (const side of [-car.halfWidth,car.halfWidth]) {
    for (const end of [-car.halfLength,0,car.halfLength]) {
      const x=car.x+c*side+s*end, z=car.z-s*side+c*end;
      const p=cityRoadNetwork.projectToNearestRoad(x,z);
      const node=p.nearNode;
      if (p.distFromCenter>p.segment.width/2-0.05 &&
         !(node && Math.abs(node.x-x)<8.02 && Math.abs(node.z-z)<8.02)) return false;
    }
  }
  return true;
}

// First hit on a padded oriented box along the camera boom, in [0, 1].
export function boomFraction(from:Point3,to:Point3,box:Solid,pad=0.32):number {
  const c=Math.cos(box.heading),s=Math.sin(box.heading);
  const x=from.x-box.x,z=from.z-box.z,dx=to.x-from.x,dz=to.z-from.z;
  const axes=[
    [x*c-z*s,dx*c-dz*s,-box.halfWidth-pad,box.halfWidth+pad],
    [x*s+z*c,dx*s+dz*c,-box.halfLength-pad,box.halfLength+pad],
    [from.y,to.y-from.y,box.bottom-pad,box.top+pad],
  ];
  let enter=0, exit=1;
  for (const [origin,delta,min,max] of axes) {
    if (Math.abs(delta)<1e-7) { if(origin<min || origin>max)return 1; continue; }
    const u=(min-origin)/delta,v=(max-origin)/delta;
    enter=Math.max(enter,Math.min(u,v)); exit=Math.min(exit,Math.max(u,v));
    if(enter>exit)return 1;
  }
  return Math.max(0,enter-0.015);
}
