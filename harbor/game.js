import {spawn,rides,station,routeTo,nearestOn,atDistance,fitsStreet,intersects,project,streetY,distance,LANE} from './town.js';
import {createTraffic,moveTraffic,signal,approachingCenter} from './traffic.js';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const smooth=(s,t)=>1-Math.exp(-s*t);
const wrap=v=>Math.atan2(Math.sin(v),Math.cos(v));
const SAVE='shunfeng.harbor.shift.v1';

function loadCareer(storage){
  let raw={};try{raw=JSON.parse(storage?.getItem(SAVE)||'{}')??{}}catch{}
  const valid=rides.map(r=>r.to);
  return {trips:clamp(Math.floor(Number(raw.trips)||0),0,100000),coins:clamp(Math.floor(Number(raw.coins)||0),0,10000000),
    stamps:[...new Set((Array.isArray(raw.stamps)?raw.stamps:[]).filter(s=>valid.includes(s)))],
    muted:raw.muted===true};
}
export class HarborGame{
  constructor(storage,emit=()=>{}){
    this.storage=storage;this.career=loadCareer(storage);this.emit=emit;
    this.mode='title';this.paused=false;this.camera='chase';this.t=0;this.roadTime=0;
    this.player={...spawn,y:0,w:1.035,l:2.095,v:0,steer:0,gear:1,pitch:0,roll:0,spin:0,bob:0,door:0,brake:false};
    this.traffic=createTraffic(this.player);this.rideIndex=this.career.trips%rides.length;
    this.target=null;this.route=null;this.pace=0;this.hits=0;this.bump=0;this.cooldown=0;this.contact='';this.hornTimer=0;this.walk=0;
    this.hearts=3;this.rideTime=0;this.deadline=0;this.phaseTime=0;this.dwell=0;this.waitTime=0;
    this.tripDistance=0;this.redCount=0;this.rough=0;this.lastRed=-10;this.progress=0;this.routeCheck=0;this.elapsed=0;
    this.personPoint=null;this.sceneVersion=0;this.ticket=null;this.result=null;
  }
  get ride(){return rides[this.rideIndex]}
  save(){try{this.storage?.setItem(SAVE,JSON.stringify(this.career))}catch{}}
  start(index=this.career.trips%rides.length,reset=false){
    if(this.mode==='title'){this.roadTime=0;this.traffic=createTraffic(this.player)}
    if(reset)this.rescue(false);
    this.rideIndex=index%rides.length;this.mode='pickup';this.paused=false;
    this.player.door=0;this.hearts=3;this.hits=0;this.rough=0;this.redCount=0;this.dwell=0;this.contact='';
    this.rideTime=0;this.deadline=0;this.tripDistance=0;this.result=null;this.phaseTime=0;this.elapsed=0;
    this.setTarget(station(this.ride.from));this.sceneVersion++;
    this.emit('accept',this.ride);
  }
  roam(){this.mode='free';this.paused=false;this.target=null;this.route=null;this.personPoint=null;this.player.door=0;this.sceneVersion++;this.emit('free')}
  setTarget(s){this.target=s;this.route=routeTo(this.player,s);this.routeCheck=0;this.progress=0;this.dwell=0;this.waitTime=0}
  order(){if(this.mode==='free'||this.mode==='title'||this.mode==='result')this.start(this.career.trips%rides.length)}
  retry(){if(this.mode==='failed')this.start(this.rideIndex,true)}
  rescue(notify=true){
    const p=this.player;
    const pos=project(p),dot=-Math.sin(p.yaw)*pos.e.dx-Math.cos(p.yaw)*pos.e.dz;
    const sign=dot>=0?1:-1;
    const safe={x:pos.x-pos.e.dz*sign*LANE,z:pos.z+pos.e.dx*sign*LANE,yaw:Math.atan2(-pos.e.dx*sign,-pos.e.dz*sign)};
    if(!fitsStreet(safe) || this.traffic.some(n=>distance(n,safe)<7))Object.assign(safe,spawn);
    Object.assign(p,safe,{v:0,steer:0,gear:1,door:0,roll:0,pitch:0});
    p.y=streetY(p.x,p.z);this.traffic=createTraffic(p);this.contact='';this.cooldown=1.0;
    if(this.target)this.setTarget(this.target);
    this.sceneVersion++;if(notify)this.emit('rescue');
  }
  changeGear(){const p=this.player;if(Math.abs(p.v)>.95){this.emit('slow');return}p.v=0;p.gear*=-1;this.emit('gear',p.gear)}
  toggleView(){this.camera=this.camera==='chase'?'hood':'chase';this.sceneVersion++;this.emit('camera',this.camera)}
  togglePause(){if(['title','result','failed'].includes(this.mode))return;this.paused=!this.paused;this.emit('pause',this.paused)}
  mute(){this.career.muted=!this.career.muted;this.save();return this.career.muted}
  collide(key,speed){
    if(this.contact!==key && this.cooldown<=0 && speed>1.5){
      const heavy=speed>4.25;this.bump=heavy?1:.42;this.cooldown=heavy?1:.56;
      if(heavy && ['pickup','ride'].includes(this.mode)){this.hearts--;this.hits++;}
      this.emit('bump',{heavy,kind:key==='curb'?'curb':'car'});
      if(this.hearts<=0)this.fail('车行先帮你修一修');
    }
    this.contact=key;
  }
  fail(reason){
    if(this.mode==='failed')return;
    this.result={reason};this.mode='failed';this.player.v=0;this.player.brake=true;
    this.emit('failed',reason);
  }
  complete(){
    const score=clamp(3-(this.hits>0?1:0)-(this.hits>1||this.redCount>1||this.rough>2?1:0),1,3);
    const bonus=this.ride.kind==='smooth'&&!this.rough&&!this.hits?8:this.ride.kind==='ferry'&&this.rideTime<this.deadline-8?8:0;
    const fare=this.ride.fare+score*5+bonus;
    this.career.trips++;this.career.coins+=fare;
    const fresh=!this.career.stamps.includes(this.ride.to);
    if(fresh)this.career.stamps.push(this.ride.to);
    this.result={score,fare,bonus,fresh,stamp:this.ride.stamp,ride:this.ride,seconds:Math.round(this.rideTime)};
    this.save();this.mode='result';this.target=null;this.route=null;this.player.door=0;this.emit('result',this.result);
  }
  step(dt,input){
    if(this.paused)return;
    this.t+=dt;
    if(this.mode==='title'){this.roadTime+=dt;moveTraffic(this.traffic,this.player,this.roadTime,dt);return}
    if(this.mode==='result'||this.mode==='failed')return;
    this.roadTime+=dt;this.elapsed+=dt;this.cooldown=Math.max(0,this.cooldown-dt);
    this.bump*=Math.exp(-dt*6);this.hornTimer=Math.max(0,this.hornTimer-dt);
    if(input.horn && this.hornTimer===0){this.hornTimer=1.2;this.emit('horn')}
    const p=this.player;
    if(this.mode==='boarding'||this.mode==='alighting'){
      this.phaseTime+=dt;this.walk=clamp((this.phaseTime-.2)/1.20,0,1);
      p.door=Math.sin(Math.PI*clamp(this.phaseTime/1.85,0,1))*.95;p.brake=true;p.v=0;
      if(this.phaseTime>=1.88){
        p.door=0;
        if(this.mode==='boarding'){
          this.mode='ride';this.setTarget(station(this.ride.to));this.rideTime=0;
          if(this.ride.kind==='ferry')this.deadline=34+this.route.length/4.3;
          this.emit('aboard',this.ride);
        }else this.complete();
      }
      moveTraffic(this.traffic,p,this.roadTime,dt);return;
    }
    const old=p.v,oldYaw=p.yaw;
    const desired=clamp(input.steer||0,-1,1);
    p.steer+=(desired-p.steer)*smooth(desired?8:10,dt);
    p.brake=!!input.brake;
    if(input.brake){p.v=Math.sign(p.v)*Math.max(0,Math.abs(p.v)-8.8*dt);}
    else if(input.gas){
      const max=p.gear>0?14.5:3.85;
      p.v+=p.gear*(p.gear>0?4.15:2.55)*(1-Math.min(.88,Math.abs(p.v)/max*.86))*dt;
      p.v=clamp(p.v,-3.85,14.5);
    }else p.v=Math.sign(p.v)*Math.max(0,Math.abs(p.v)-(1.06+.057*Math.abs(p.v))*dt);
    if(Math.abs(p.v)<.015)p.v=0;
    const wheelAngle=-p.steer*(.60-.19*clamp(Math.abs(p.v)/14,0,1));
    const angle=p.yaw+p.v/2.53*Math.tan(wheelAngle)*dt;
    const next={...p,yaw:angle,x:p.x-Math.sin(angle)*p.v*dt,z:p.z-Math.cos(angle)*p.v*dt};
    const beforeSignal=approachingCenter(p);
    let contact=null;
    if(!fitsStreet(next))contact='curb';
    else {
      const other=this.traffic.find(n=>Math.abs(n.y-p.y)<2.3&&intersects(next,n));
      if(other)contact='vehicle'+other.id;
    }
    if(contact){
      this.collide(contact,Math.max(Math.abs(old),Math.abs(p.v)));
      if(contact==='curb'){
        const edge=project(p).e;const ux=-Math.sin(angle),uz=-Math.cos(angle);
        const parallel=ux*edge.dx+uz*edge.dz;
        const tangent=Math.atan2(-edge.dx*Math.sign(parallel),-edge.dz*Math.sign(parallel));
        const slide={...p,x:p.x+edge.dx*p.v*parallel*dt,z:p.z+edge.dz*p.v*parallel*dt,
          yaw:p.yaw+wrap(tangent-p.yaw)*smooth(3.9,dt)};
        if(Math.abs(parallel)>.65&&fitsStreet(slide)&&!this.traffic.some(n=>intersects(slide,n))){
          p.x=slide.x;p.z=slide.z;p.yaw=slide.yaw;p.v*=Math.exp(-dt*4.5);
        }else p.v=0;
      }else p.v=0;
    }else{
      p.x=next.x;p.z=next.z;p.yaw=wrap(angle);if(Math.abs(p.v)>.30)this.contact='';
    }
    const fx=-Math.sin(p.yaw),fz=-Math.cos(p.yaw);
    const yf=streetY(p.x+fx*1.29,p.z+fz*1.29),yr=streetY(p.x-fx*1.24,p.z-fz*1.24);
    p.y=(yf+yr)/2+.009;p.pitch=Math.atan2(yf-yr,2.53);
    p.roll+=(clamp(-p.steer*Math.abs(p.v)*.004,-.045,.045)-p.roll)*smooth(7.7,dt);
    p.bob+=(clamp((p.v-old)*.085/dt,-.017,.012)-p.bob)*smooth(8,dt);p.spin-=p.v*dt/.37;
    this.tripDistance+=Math.abs(p.v)*dt;
    const afterSignal=approachingCenter(p);
    if(beforeSignal&&afterSignal&&beforeSignal.distance>=8.5+p.l && afterSignal.distance<8.5+p.l &&
       signal(this.roadTime)[beforeSignal.axis]==='red' && this.roadTime-this.lastRed>4){
      this.lastRed=this.roadTime;this.redCount++;this.emit('red');
    }
    if(this.mode==='ride' && !this.wasBraking && input.brake && Math.abs(old)>10.8)this.rough++;
    this.wasBraking=input.brake;
    moveTraffic(this.traffic,p,this.roadTime,dt);
    if(this.mode==='ride'){
      this.rideTime+=dt;if(this.deadline&&this.rideTime>this.deadline){this.fail('渡船已经离港');return}
    }
    if(!this.target||!this.route)return;
    this.routeCheck-=dt;
    if(this.routeCheck<=0){
      this.routeCheck=.22;
      const here=nearestOn(this.route,p);this.progress=here.s;
      if(here.d>8.6){this.route=routeTo(p,this.target);this.progress=0}
    }
    const dx=p.x-this.target.x,dz=p.z-this.target.z;
    const near=Math.abs(dx*this.target.dx+dz*this.target.dz)<4.85 && Math.abs(dx*this.target.dz-dz*this.target.dx)<2.30;
    this.dwell=near&&Math.abs(p.v)<.65&&!input.gas?this.dwell+dt:0;
    if(this.dwell>.42){
      this.mode=this.mode==='pickup'?'boarding':'alighting';
      this.phaseTime=0;this.walk=0;p.v=0;p.brake=true;this.personPoint={x:this.target.x-this.target.dz*3.0,z:this.target.z+this.target.dx*3.0};
      this.emit(this.mode);
    }
  }
  directions(){
    if(!this.route||!this.target)return null;
    const rem=Math.max(0,this.route.length-this.progress),straight=distance(this.player,this.target);
    if(this.mode==='boarding'||this.mode==='alighting')return {type:'park',metres:0,remaining:0};
    if(straight<12)return {type:'park',metres:Math.round(straight),remaining:Math.round(rem)};
    const t=this.route.turns.find(t=>t.s>=this.progress-2.8);
    if(t && t.s-this.progress<35)return {type:t.sign>0?'right':'left',metres:Math.max(0,Math.round(t.s-this.progress+5)),remaining:Math.round(rem)};
    const point=atDistance(this.route,Math.min(this.route.length,this.progress+7));
    if((point.x-this.player.x)*-Math.sin(this.player.yaw)+(point.z-this.player.z)*-Math.cos(this.player.yaw)<-2)return {type:'uturn',metres:Math.round(rem),remaining:Math.round(rem)};
    return {type:'ahead',metres:Math.round(t?Math.max(0,t.s-this.progress+5):rem),remaining:Math.round(rem)};
  }
}
