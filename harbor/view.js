import {T,C,group,box,round,bar,cyl,bake,softShadow,canvasTexture,mix,clamp,angleDiff,smooth,useLeanMaterials} from './art.js';
import {loadMeshes,model} from './assets.js';
import {buildCab,buildPerson,animatePerson} from './cab.js';
import {buildTown} from './scenery.js';
import {buildCockpit} from './cockpit.js';
import {streetY,atDistance} from './town.js';
import {signal} from './traffic.js';

const up=new T.Vector3(0,1,0);
function lightRig(scene,mobile,lean){
  scene.background=new T.Color('#b2d9d6');scene.fog=new T.Fog('#c7dfd9',69,186);
  if(!lean){
  const env=canvasTexture('sky-reflections',512,256,(c,w,h)=>{
    const grad=c.createLinearGradient(0,0,0,h);
    for(const [a,v] of [[0,'#88becb'],[.39,'#cbe0dc'],[.49,'#fff0ce'],[.55,'#77998d'],[1,'#b8a98d']])grad.addColorStop(a,v);
    c.fillStyle=grad;c.fillRect(0,0,w,h);c.fillStyle='#fff6df';c.fillRect(30,65,95,12);c.fillRect(295,83,65,7);
  });env.mapping=T.EquirectangularReflectionMapping;scene.environment=env;scene.environmentIntensity=.22;
  }
  scene.add(new T.HemisphereLight('#e8f0e7','#a2b5b0',1.36));
  const sun=new T.DirectionalLight('#fff0ce',2.35);sun.position.set(-48,85,39);
  sun.castShadow=true;sun.shadow.mapSize.setScalar(mobile?1024:2048);
  Object.assign(sun.shadow.camera,{left:-82,right:82,top:82,bottom:-82,near:1,far:235});
  sun.shadow.bias=-.00023;sun.shadow.normalBias=.025;scene.add(sun,sun.target);
  const fill=new T.DirectionalLight('#c5ebf3',.64);fill.position.set(33,22,-50);scene.add(fill);
}
function makeGuide(scene){
  const tex=canvasTexture('road-arrow',128,128,c=>{
    c.lineWidth=13;c.lineJoin='round';c.lineCap='round';c.strokeStyle='#ffe29a';
    c.beginPath();c.moveTo(23,89);c.lineTo(64,42);c.lineTo(105,89);c.stroke();
  });
  const mat=new T.MeshBasicMaterial({map:tex,transparent:true,opacity:.79,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2});
  const arrows=Array.from({length:7},()=>{const root=group(scene);const m=new T.Mesh(new T.PlaneGeometry(1.48,1.51),mat);m.rotation.x=-Math.PI/2;root.add(m);return root});
  const bay=group(scene);
  for(const s of [-1,1])for(let j=-3;j<4;j++){
    box(bay,'#ffce63',s*1.30,.017,j*1.12,.094,.032,.74,'bright');
  }
  for(const s of [-1,1])for(const side of [-1,1])box(bay,'#ffe096',side*.89,.017,s*3.91,.84,.032,.11,'bright');
  bake(bay,0,false);
  const ico=canvasTexture('rider-pin',128,144,(c,w,h)=>{
    c.fillStyle='#234e52';c.strokeStyle='#fff0bf';c.lineWidth=6;c.beginPath();c.arc(64,58,48,0,Math.PI*2);c.fill();c.stroke();
    c.beginPath();c.moveTo(53,103);c.lineTo(64,121);c.lineTo(75,103);c.fillStyle='#fff0bf';c.fill();
    c.fillStyle='#ffe084';c.beginPath();c.arc(64,44,11,0,Math.PI*2);c.fill();c.beginPath();c.roundRect(43,61,42,20,[10,10,4,4]);c.fill();
  });
  const pin=new T.Sprite(new T.SpriteMaterial({map:ico,transparent:true,depthWrite:false}));pin.scale.set(1.18,1.34,1);scene.add(pin);
  return {arrows,bay,pin};
}
function trafficLights(scene,solids){
  const indicators=[];
  for(const [x,z,yaw,axis] of [[-6.95,-6.95,0,'ns'],[6.95,6.95,Math.PI,'ns'],[-6.94,6.94,Math.PI/2,'ew'],[6.94,-6.94,-Math.PI/2,'ew']]){
    const pole=group(scene,x,.17,z,yaw);
    cyl(pole,'#366663',0,1.95,0,.085,.13,3.90,12,'metal');
    round(pole,'#284851',0,3.69,0,.51,1.18,.35,.12);
    bake(pole,0,false);solids.push({x,z,w:.23,l:.23,yaw:0,top:4.5,bottom:0});
    const lamps=group(scene,x,3.87,z,yaw);
    for(const [i,type,color] of [[0,'red','#ff5f48'],[1,'amber','#ffce51'],[2,'green','#68efb7']]){
      const m=new T.Mesh(new T.CircleGeometry(.125,18),new T.MeshBasicMaterial({color}));
      m.position.set(0,.33-i*.34,.185);lamps.add(m);indicators.push({m,axis,type,color});
    }
  }
  return t=>{const st=signal(t);indicators.forEach(l=>l.m.material.color.set(st[l.axis]===l.type?l.color:'#445959'))};
}
// Point sweep against a padded oriented obstacle, including its vertical extent.
function clip(a,b,o,pad){
  const cos=Math.cos(o.yaw),sin=Math.sin(o.yaw),dx=a.x-o.x,dz=a.z-o.z;
  const ox=dx*cos-dz*sin,oz=dx*sin+dz*cos;
  const vx=b.x-a.x,vy=b.y-a.y,vz=b.z-a.z;
  const pos=[ox,a.y,oz],delta=[vx*cos-vz*sin,vy,vx*sin+vz*cos];
  const mins=[-o.w-pad,o.bottom-pad,-o.l-pad],maxs=[o.w+pad,o.top+pad,o.l+pad];
  let t0=0,t1=1;
  for(let i=0;i<3;i++){
    if(Math.abs(delta[i])<.00001){if(pos[i]<mins[i]||pos[i]>maxs[i])return 1;continue}
    let t=(mins[i]-pos[i])/delta[i],u=(maxs[i]-pos[i])/delta[i];if(t>u)[t,u]=[u,t];
    t0=Math.max(t0,t);t1=Math.min(t1,u);if(t0>t1)return 1;
  }
  return t0;
}
export async function makeView(canvas,game){
  const mobile=matchMedia('(pointer:coarse)').matches || innerHeight<520;
  const renderer=new T.WebGLRenderer({canvas,antialias:false,powerPreference:'high-performance',alpha:false});
  const gl=renderer.getContext(),gpu=gl.getExtension('WEBGL_debug_renderer_info');
  const software=gpu&&/swiftshader|llvmpipe|software/i.test(gl.getParameter(gpu.UNMASKED_RENDERER_WEBGL));
  const compactDevice=mobile&&(navigator.deviceMemory||8)<=4&&(navigator.hardwareConcurrency||8)<=6;
  const lean=software||compactDevice;await useLeanMaterials(lean);await loadMeshes();
  const maxRatio=software?1:Math.min(devicePixelRatio,mobile?1.35:1.5);renderer.setPixelRatio(maxRatio);
  renderer.shadowMap.enabled=!lean;renderer.shadowMap.type=T.PCFShadowMap;
  renderer.shadowMap.autoUpdate=false;renderer.shadowMap.needsUpdate=true;
  renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=.97;
  const scene=new T.Scene();lightRig(scene,mobile,lean);
  const town=buildTown(scene),lights=trafficLights(scene,town.solids);
  const cab=buildCab(game.career.stamps.length>=4?2:game.career.stamps.length>=2?1:0);scene.add(cab.root);
  const traffic=game.traffic.map(n=>{
    const car=model(scene,n.model,n.x,n.y,n.z,n.length,'z',n.yaw);
    car.root.scale.x=n.w*2/car.size.x;
    car.root.traverse(m=>{if(m.isMesh)m.castShadow=false});car.root.rotation.order='YXZ';softShadow(car.root,n.w*2.56,n.length*1.16,.4);
    const wheels=car.copy.children.filter(c=>c.name.startsWith('wheel'));
    const distant=group(car.root);distant.add(car.copy.clone(true));bake(distant,0,false);
    return {...car,wheels,distant,spin:0};
  });
  const guide=makeGuide(scene),actors=new Map();
  const locals=[[-7.6,24,1.7,'mail','#719293'],[60.8,-12,1.1,'orange','#b88c50'],[-35,-59,-2.4,'music','#be7762']].map(([x,z,ry,job,shirt])=>{
    const figure=buildPerson(job,shirt);figure.root.position.set(x,.17,z);figure.root.rotation.y=ry;scene.add(figure.root);bake(figure.root,0,false);return figure;
  });
  const cam=new T.PerspectiveCamera(49,1,.16,370);cam.rotation.order='YXZ';scene.add(cam);const cockpit=buildCockpit(cam);cockpit.root.visible=false;
  const anchor=new T.Vector3(),want=new T.Vector3(),look=new T.Vector3(),right=new T.Vector3(),fwd=new T.Vector3();
  const point=new T.Vector3(),goal=new T.Vector3(),body=new T.Vector3();
  const display={x:27.7,y:1.469,z:1.76,yaw:2.18};
  let yaw=game.player.yaw,boom=1,phase='',kind='',person=null,lastW=0,lastH=0,bodyDip=0,frameSum=0,frameCount=0;
  function resize(){
    const w=canvas.clientWidth,h=canvas.clientHeight;if(w===lastW&&h===lastH)return;
    lastW=w;lastH=h;renderer.setSize(w,h,false);cam.aspect=w/h;cam.updateProjectionMatrix();
  }
  function setPerson(g){
    if(!actors.has(g.ride.item)){
      const act=buildPerson(g.ride.item,g.ride.scarf);act.root.visible=false;scene.add(act.root);actors.set(g.ride.item,act);
    }
    if(person)person.root.visible=false;person=actors.get(g.ride.item);kind=g.ride.item;
  }
  function stopCues(g){
    const t=g.target,show=!!t&&['pickup','boarding','ride','alighting'].includes(g.mode);
    guide.bay.visible=show;guide.pin.visible=show&&g.mode==='pickup';
    const path=g.route;
    guide.arrows.forEach((root,i)=>{
      const s=(Math.floor((g.progress+2.2)/5.4)+i+1)*5.4;
      root.visible=show&&!!path&&s<path.length-4.1;
      if(!root.visible)return;
      const a=atDistance(path,s),b=atDistance(path,s+.32),c=atDistance(path,s-.32);
      root.position.set(a.x,streetY(a.x,a.z)+.059,a.z);
      root.rotation.order='YXZ';root.rotation.y=Math.atan2(a.x-b.x,a.z-b.z);
      root.rotation.x=Math.atan2(streetY(b.x,b.z)-streetY(c.x,c.z),.64);
    });
    if(!show){if(person)person.root.visible=false;return}
    const nx=-t.dz,nz=t.dx;
    guide.bay.rotation.y=Math.atan2(-t.dx,-t.dz);
    guide.bay.position.set(t.x,streetY(t.x,t.z)+.043,t.z);
    const x=t.x+nx*3.05+t.dx*.86,z=t.z+nz*3.05+t.dz*.86;
    guide.pin.position.set(x,streetY(t.x,t.z)+2.75+Math.sin(g.t*2.8)*.09,z);
    if(!person||kind!==g.ride.item)setPerson(g);
    const walk=g.mode==='boarding'||g.mode==='alighting';
    person.root.visible=g.mode==='pickup'||walk;if(!person.root.visible)return;
    const p=g.player,sideX=p.x+Math.cos(p.yaw)*1.03+Math.sin(p.yaw)*.55,sideZ=p.z-Math.sin(p.yaw)*1.03+Math.cos(p.yaw)*.55;
    const f=walk?(g.mode==='boarding'?g.walk:1-g.walk):0;
    person.root.position.set(mix(x,sideX,f),mix(.17,p.y,f),mix(z,sideZ,f));
    person.root.rotation.y=walk?Math.atan2(x-sideX,z-sideZ)+(g.mode==='alighting'?Math.PI:0):Math.atan2(nx,nz);
    const disappear=1-clamp((f-.86)/.14);person.root.scale.setScalar(disappear);
    animatePerson(person,g.t,walk&&!g.paused,g.mode==='pickup');
  }
  function camera(g,dt){
    const p=g.mode==='title'?display:g.player,mode=g.mode==='title'?'title':g.camera,changed=phase!==mode;
    if(changed){yaw=p.yaw;phase=mode;boom=1}
    yaw+=angleDiff(p.yaw,yaw)*smooth(5.2+Math.abs(p.v)*.17,dt);
    fwd.set(-Math.sin(yaw),0,-Math.cos(yaw));right.set(Math.cos(yaw),0,-Math.sin(yaw));
    body.set(p.x,p.y,p.z);
    let fov;
    if(mode==='title'){
      const n=Math.sin(g.t*.13)*.28;
      want.copy(body).add(new T.Vector3(-6.75+n,2.10,1.16));goal.copy(body).add(new T.Vector3(0,1.22,0));
      const lateral=new T.Vector3().crossVectors(goal.clone().sub(want).normalize(),up).normalize();
      goal.addScaledVector(lateral,innerWidth/innerHeight>1.30?-1.73:-.40);fov=46;
    }else if(mode==='hood'){
      const direct=new T.Vector3(-Math.sin(p.yaw),0,-Math.cos(p.yaw));
      want.copy(body).addScaledVector(direct,.40).addScaledVector(right,-.38);want.y+=1.51;
      goal.copy(want).addScaledVector(direct,22);goal.y+=p.pitch*12-1.58;
      fov=66;
    }else{
      const v=clamp(Math.abs(p.v)/14),tight=cam.aspect<1.2;
      anchor.copy(body);anchor.y+=1.03;
      want.copy(body).addScaledVector(fwd,-(tight?8.5:8.05)-v*.66).addScaledVector(right,1.54);want.y+=3.62+v*.55;
      let safe=1;
      for(const o of town.solids)if(Math.abs(o.x-p.x)<17&&Math.abs(o.z-p.z)<17)safe=Math.min(safe,clip(anchor,want,o,.34));
      for(const n of g.traffic)if(Math.abs(n.x-p.x)<16&&Math.abs(n.z-p.z)<16){
        safe=Math.min(safe,clip(anchor,want,{...n,bottom:n.y,top:n.y+(n.model==='delivery'?2.65:1.85)},.36));
      }
      safe=clamp(safe-.018,.16,1);boom=safe<boom?safe:mix(boom,safe,smooth(3.1,dt));
      want.lerpVectors(anchor,want,boom);
      if(boom<.62)want.y+=2.46*(.62-boom)/.46;
      want.y=Math.max(want.y,streetY(want.x,want.z)+.56);
      goal.copy(body).addScaledVector(fwd,tight?2.65:2.95+v*1.8);goal.y+=1.22+v*.22;
      fov=(tight?55:49)+v*3.3;
    }
    if(changed){point.copy(want);look.copy(goal);cam.fov=fov;}
    else {point.copy(want);look.lerp(goal,smooth(mode==='hood'?20:12,dt));cam.fov=mix(cam.fov,fov,smooth(4,dt))}
    cam.position.copy(point);cam.lookAt(look);cam.updateProjectionMatrix();
  }
  function render(g,dt){
    resize();const p=g.player;
    const inside=g.mode!=='title'&&g.camera==='hood';
    cab.root.visible=!inside;cockpit.update(inside,cam.aspect,p.steer);
    if(!g.paused&&g.mode!=='title'){
      frameSum+=dt;frameCount++;
      if(frameCount>=55){
        const mean=frameSum/frameCount,current=renderer.getPixelRatio();
        const ratio=mean>.038?Math.max(Math.min(software?.72:.78,maxRatio),current-.16):mean<.019?Math.min(maxRatio,current+.055):current;
        if(Math.abs(current-ratio)>.025)renderer.setPixelRatio(ratio);
        frameCount=0;frameSum=0;
      }
    }
    const pose=g.mode==='title'?display:p;cab.root.position.set(pose.x,pose.y,pose.z);cab.root.rotation.order='YXZ';cab.root.rotation.set(pose.pitch||0,pose.yaw,0,'YXZ');
    cab.suspension.rotation.z=p.roll;cab.steering.rotation.z=-p.steer*1.35;bodyDip=mix(bodyDip,p.bob,smooth(7,dt));
    cab.suspension.position.y=bodyDip;cab.door.rotation.y=p.door;cab.brakes.visible=p.brake;
    cab.wheels.forEach(w=>{w.pivot.rotation.y=w.front?-p.steer*.52:0;w.spin.rotation.x=p.spin});
    g.traffic.forEach((n,i)=>{
      const m=traffic[i],dist=Math.hypot(n.x-pose.x,n.z-pose.z);
      m.root.visible=dist<85;if(!m.root.visible)return;
      m.copy.visible=dist<38;m.distant.visible=!m.copy.visible;
      const fx=-Math.sin(n.yaw),fz=-Math.cos(n.yaw);
      const a=streetY(n.x+fx*1.25,n.z+fz*1.25),b=streetY(n.x-fx*1.25,n.z-fz*1.25);
      m.root.position.set(n.x,(a+b)/2+.011,n.z);m.root.rotation.y=n.yaw;m.root.rotation.x=Math.atan2(a-b,2.5);
      m.spin-=n.speed*dt/.34;if(m.copy.visible)for(const w of m.wheels)w.rotation.x=m.spin;
    });
    for(const local of locals){
      local.root.visible=Math.abs(local.root.position.x-p.x)+Math.abs(local.root.position.z-p.z)<42 && g.mode!=='title';

    }
    stopCues(g);town.update(g.t);lights(g.roadTime);camera(g,dt);renderer.render(scene,cam);
  }
  return {render,renderer,camera:cam};
}
