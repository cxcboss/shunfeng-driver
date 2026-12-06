// The street graph, curbs, bridge profile and stop coordinates are shared by
// rendering, wayfinding, traffic and collision. All dimensions are metres.
export const GRID = [-52,0,52];
export const ROAD = 5.8, LANE=2.74, CURVE=3.2;
export const LIMIT = 52+ROAD;
export const nodes=[], edges=[], blocks=[];
for(const z of GRID)for(const x of GRID)nodes.push({x,z,id:nodes.length,links:[]});
for(const a of nodes) for(const b of nodes){
  if((b.x===a.x && b.z===a.z+52)||(b.z===a.z && b.x===a.x+52)){
    const e={a,b,id:edges.length,length:52,dx:(b.x-a.x)/52,dz:(b.z-a.z)/52};
    edges.push(e);a.links.push(e);b.links.push(e);
  }
}
for(let j=0;j<2;j++)for(let i=0;i<2;i++){
  blocks.push({x0:GRID[i]+ROAD,z0:GRID[j]+ROAD,x1:GRID[i+1]-ROAD,z1:GRID[j+1]-ROAD,r:CURVE});
}
export const stops=[
  {id:'bakery',name:'海盐面包房',mark:'麦穗',code:'BAKE',x:3.75,z:24,dx:0,dz:-1,color:'#dc7657'},
  {id:'light',name:'灯塔栈桥',mark:'灯塔',code:'PIER',x:42,z:3.75,dx:1,dz:0,color:'#448b95'},
  {id:'film',name:'浪花照相馆',mark:'相机',code:'FILM',x:55.75,z:-26,dx:0,dz:-1,color:'#a778a0'},
  {id:'music',name:'海风唱片',mark:'唱片',code:'VINYL',x:-25,z:-55.75,dx:-1,dz:0,color:'#3d8890'},
  {id:'market',name:'橘子集市',mark:'香橙',code:'MKT',x:-48.25,z:-24,dx:0,dz:-1,color:'#d58c48'},
  {id:'ferry',name:'鲸尾渡口',mark:'帆船',code:'FERRY',x:55.75,z:27,dx:0,dz:-1,color:'#548ba7'},
  {id:'wheel',name:'摩天轮广场',mark:'风车',code:'WHEEL',x:-11,z:-55.75,dx:-1,dz:0,color:'#c66f61'},
  {id:'park',name:'松果公园',mark:'树叶',code:'PARK',x:-29,z:48.25,dx:-1,dz:0,color:'#699666'},
];
export const station=id=>stops.find(s=>s.id===id);
export const rides=[
  {from:'bakery',to:'light',name:'面包师阿禾',line:'趁热，给守塔人送早餐。',item:'bread',scarf:'#df6a46',stamp:'晨光灯塔',fare:36,kind:'easy'},
  {from:'film',to:'music',name:'摄影师小满',line:'去唱片行换一卷胶片。',item:'camera',scarf:'#a46c95',stamp:'海风黑胶',fare:54,kind:'smooth'},
  {from:'market',to:'ferry',name:'果农阿柑',line:'下一班渡船快靠岸了。',item:'orange',scarf:'#dc8d37',stamp:'鲸尾船票',fare:62,kind:'ferry'},
  {from:'wheel',to:'park',name:'风筝手阿沐',line:'公园里刚起了风。',item:'kite',scarf:'#639378',stamp:'松果来信',fare:58,kind:'smooth'},
  {from:'park',to:'film',name:'邮差岚岚',line:'把最后一封信捎到相馆。',item:'mail',scarf:'#538fa3',stamp:'浪花底片',fare:66,kind:'ferry'},
  {from:'music',to:'wheel',name:'乐手小夏',line:'赶上摩天轮下的演出。',item:'music',scarf:'#cd776b',stamp:'落日转轮',fare:48,kind:'easy'},
];
export const spawn={x:LANE,z:43,yaw:0};
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
export const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
export const heading=(a,b)=>Math.atan2(a.x-b.x,a.z-b.z);
export function streetY(x,z){
  if(x<12 || x>40 || Math.min(...GRID.map(v=>Math.abs(z-v)))>ROAD+.3)return 0;
  const t=clamp(Math.min((x-12)/10,(40-x)/9));
  return 1.46*t*t*(3-2*t);
}
export function roundedDistance(x,z,x0,z0,x1,z1,r){
  const qx=Math.abs(x-(x0+x1)/2)-(x1-x0)/2+r;
  const qz=Math.abs(z-(z0+z1)/2)-(z1-z0)/2+r;
  return Math.hypot(Math.max(qx,0),Math.max(qz,0))+Math.min(Math.max(qx,qz),0)-r;
}
export function onStreet(x,z,margin=.03){
  if(roundedDistance(x,z,-LIMIT,-LIMIT,LIMIT,LIMIT,ROAD-.3)>-margin)return false;
  return blocks.every(b=>roundedDistance(x,z,b.x0,b.z0,b.x1,b.z1,b.r)>=margin);
}
export function fitsStreet(p,halfW=1.03,halfL=2.10){
  const c=Math.cos(p.yaw),s=Math.sin(p.yaw);
  for(const w of [-halfW,halfW])for(const l of [-halfL,0,halfL]){
    if(!onStreet(p.x+c*w+s*l,p.z-s*w+c*l))return false;
  }
  return true;
}
export function intersects(a,b){
  const dx=b.x-a.x,dz=b.z-a.z;
  if(Math.abs(dx)>a.l+b.l+a.w+b.w || Math.abs(dz)>a.l+b.l+a.w+b.w)return false;
  const ca=Math.cos(a.yaw),sa=Math.sin(a.yaw),cb=Math.cos(b.yaw),sb=Math.sin(b.yaw);
  const c=Math.abs(ca*cb+sa*sb),s=Math.abs(sa*cb-ca*sb);
  return Math.abs(dx*ca-dz*sa)<a.w+b.w*c+b.l*s &&
    Math.abs(dx*sa+dz*ca)<a.l+b.l*c+b.w*s &&
    Math.abs(dx*cb-dz*sb)<b.w+a.w*c+a.l*s &&
    Math.abs(dx*sb+dz*cb)<b.l+a.l*c+a.w*s;
}
export function project(p){
  let best,dist=Infinity;
  for(const e of edges){
    const t=clamp(((p.x-e.a.x)*e.dx+(p.z-e.a.z)*e.dz)/52);
    const x=e.a.x+52*e.dx*t,z=e.a.z+52*e.dz*t;
    const d=(p.x-x)**2+(p.z-z)**2;
    if(d<dist){best={x,z,t,e};dist=d;}
  }
  return best;
}
function networkPath(start,previous,goal,outgoing){
  const queue=[{node:start,prev:previous,path:[start]}],seen=new Set();
  while(queue.length){
    const {node,prev,path}=queue.shift(),key=node.id+'/'+prev.id;
    if(seen.has(key))continue;seen.add(key);
    if(node===goal && prev!==outgoing)return path;
    for(const e of node.links){
      const next=e.a===node?e.b:e.a;
      if(next!==prev)queue.push({node:next,prev:node,path:[...path,next]});
    }
  }
  return [];
}
const vec=(a,b)=>{const l=distance(a,b)||1;return {x:(b.x-a.x)/l,z:(b.z-a.z)/l}};
const offset=(p,d,r=LANE)=>({x:p.x-d.z*r,z:p.z+d.x*r});
const lerp=(a,b,t)=>({x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t});
export function lanePath(points){
  const raw=points.filter((p,i)=>!i || distance(p,points[i-1])>.06);
  if(raw.length<2)return {points:raw,length:0,turns:[]};
  const result=[],turns=[];let len=0;
  function add(p){if(result.length)len+=distance(result.at(-1),p);result.push({...p,s:len})}
  function line(to){const a=result.at(-1),n=Math.max(1,Math.ceil(distance(a,to)/1.6));for(let j=1;j<=n;j++)add(lerp(a,to,j/n))}
  add(offset(raw[0],vec(raw[0],raw[1])));
  for(let i=1;i<raw.length-1;i++){
    const a=raw[i-1],b=raw[i],c=raw[i+1],d=vec(a,b),f=vec(b,c);
    const cross=d.x*f.z-d.z*f.x;
    if(Math.abs(cross)<.01){line(offset(b,d));continue;}
    const before=offset(b,d),after=offset(b,f);
    const reach=Math.min(8.1,distance(a,b)*.47,distance(b,c)*.47);
    const first={x:before.x-d.x*reach,z:before.z-d.z*reach};
    const last={x:after.x+f.x*reach,z:after.z+f.z*reach};
    const run=((after.x-before.x)*f.z-(after.z-before.z)*f.x)/cross;
    const corner={x:before.x+d.x*run,z:before.z+d.z*run};
    line(first);turns.push({s:len,sign:Math.sign(cross)});
    for(let j=1;j<=12;j++){const t=j/12;add(lerp(lerp(first,corner,t),lerp(corner,last,t),t))}
  }
  line(offset(raw.at(-1),vec(raw.at(-2),raw.at(-1))));
  return {points:result,length:len,turns};
}
export function routeTo(p,stop){
  const a=project(p),b=project(stop);
  const forward=-Math.sin(p.yaw)*a.e.dx-Math.cos(p.yaw)*a.e.dz;
  const goalDir=stop.dx*b.e.dx+stop.dz*b.e.dz;
  const goalNode=goalDir>0?b.e.a:b.e.b,goalOut=goalDir>0?b.e.b:b.e.a;
  const end=forward>=0?a.e.b:a.e.a,previous=end===a.e.a?a.e.b:a.e.a;
  if(distance(p,stop)<1.4)return {points:[{x:stop.x,z:stop.z,s:0}],length:0,turns:[]};
  const direct=a.e===b.e && (b.t-a.t)*goalDir>=0 && forward*goalDir>0;
  const path=lanePath(direct?[a,b]:[a,...networkPath(end,previous,goalNode,goalOut),b]);
  if(path.length<.05)return {points:[{x:stop.x,z:stop.z,s:0}],length:0,turns:[]};
  // Ease from the through lane to the marked pickup stripe.
  for(const pt of path.points){
    const fade=clamp(1-(path.length-pt.s)/10);
    pt.x+=-stop.dz*(3.75-LANE)*fade;pt.z+=stop.dx*(3.75-LANE)*fade;
  }
  return path;
}
export function nearestOn(path,p){
  let best=0,dist=Infinity;
  for(let i=0;i<path.points.length;i++){
    const pt=path.points[i],d=(p.x-pt.x)**2+(p.z-pt.z)**2;
    if(d<dist){best=i;dist=d;}
  }
  return {i:best,s:path.points[best]?.s??0,d:Math.sqrt(dist)};
}
export function atDistance(path,s){
  const pts=path.points;if(!pts.length)return {x:0,z:0};
  let lo=0,hi=pts.length-1;
  while(lo<hi){const mid=(lo+hi)>>1;if(pts[mid].s<s)lo=mid+1;else hi=mid}
  const a=pts[Math.max(0,lo-1)],b=pts[lo];
  return lerp(a,b,clamp((s-a.s)/(b.s-a.s||1)));
}
