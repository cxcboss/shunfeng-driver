import {T,C,group,part,box,round,ball,bar,cyl,ring,panel,bake,label,decal,canvasTexture,seedRandom,clamp,mix,mappedMaterial,isLean,softShadow} from './art.js';
import {model} from './assets.js';
import {GRID,ROAD,CURVE,LIMIT,blocks,edges,nodes,stops,station,streetY} from './town.js';

const rng=seedRandom(7031);
const sand='#e4d1a4', pavement='#ddceb2', curb='#f4e3bf', slate='#43616a';
const mint='#4c907e', green='#649e71', lightGreen='#9abb75', pine='#477e64';
function roundedSlab(p,x0,z0,x1,z1,r,top,thick,color){
  // Extrude in an X/-Z plane. The curved sidewalk corners exactly match the road collider.
  const w=x1-x0,d=z1-z0;
  const sh=new T.Shape();sh.moveTo(r,0);sh.lineTo(w-r,0);sh.quadraticCurveTo(w,0,w,r);
  sh.lineTo(w,d-r);sh.quadraticCurveTo(w,d,w-r,d);sh.lineTo(r,d);sh.quadraticCurveTo(0,d,0,d-r);
  sh.lineTo(0,r);sh.quadraticCurveTo(0,0,r,0);
  const geo=new T.ExtrudeGeometry(sh,{depth:thick,bevelEnabled:false,curveSegments:6});
  geo.rotateX(-Math.PI/2);return part(p,geo,color,x0,top-thick,z1);
}
function floor(p,col,x,z,w,d,y=.018){
  const m=part(p,new T.PlaneGeometry(w,d),col,x,y,z);m.rotation.x=-Math.PI/2;return m;
}
function roadStrip(parent,edge){
  const geo=new T.BufferGeometry(),verts=[],indices=[],uv=[];
  const samples=104;
  for(let i=0;i<=samples;i++){
    const t=i/samples,x=mix(edge.a.x,edge.b.x,t),z=mix(edge.a.z,edge.b.z,t),y=streetY(x,z);
    for(const s of [-1,1]){verts.push(x-edge.dz*s*ROAD,y,z+edge.dx*s*ROAD);uv.push(s<0?0:1,t*4.5);}
    const k=i*2;if(i<samples)indices.push(k,k+1,k+2,k+1,k+3,k+2);
  }
  geo.setAttribute('position',new T.Float32BufferAttribute(verts,3));geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setIndex(indices);geo.computeVertexNormals();
  const grain=canvasTexture('road-grain',256,256,(c,w,h)=>{
    c.fillStyle='#596974';c.fillRect(0,0,w,h);
    const r=seedRandom(177);for(let i=0;i<6100;i++){
      c.fillStyle=r()>.51?'rgba(236,223,192,0.075)':'rgba(5,23,34,0.075)';
      c.fillRect(r()*w,r()*h,r()*1.8+.5,r()*1.6+.5);
    }
    for(const u of [.16,.32,.68,.84]){
      const a=c.createLinearGradient(w*(u-.05),0,w*(u+.05),0);a.addColorStop(0,'rgba(23,34,43,0)');
      a.addColorStop(.5,'rgba(23,34,43,.10)');a.addColorStop(1,'rgba(23,34,43,0)');c.fillStyle=a;c.fillRect(w*(u-.05),0,w*.1,h);
    }
  });
  grain.wrapT=T.RepeatWrapping;
  const roadMat=roadStrip.mat??=mappedMaterial({map:grain});
  parent.add(new T.Mesh(geo,roadMat));
  const stripe=(u,len,lateral,w,col)=>{
    const x=edge.a.x+edge.dx*u-edge.dz*lateral,z=edge.a.z+edge.dz*u+edge.dx*lateral;
    const pts=[];
    for(const [du,dl] of [[-len/2,-w/2],[-len/2,w/2],[len/2,w/2],[len/2,-w/2]]){
      const X=x+edge.dx*du-edge.dz*dl,Z=z+edge.dz*du+edge.dx*dl;
      pts.push([X,streetY(X,Z)+.018,Z]);
    }
    panel(parent,col,pts);
  };
  for(let u=9;u<45;u+=6) stripe(u,3.1,0,.14,'#ffdc95');
  for(const sign of [-1,1]){
    for(let u=8;u<44;u+=2)stripe(u,2.02,sign*(ROAD-.41),.085,'#e9dcc2');
    const u=sign===1?43:9;stripe(u,.28,sign*2.73,4.55,'#f7ebce');
  }
  for(const u of [7.1,44.9])for(let dl=-4.62;dl<4.8;dl+=1.05)stripe(u,1.45,dl,.49,'#f5e8c9');
}
function palm(p,x,z,scale=1,y=.18){
  const g=group(p,x,y,z,rng()*6);g.scale.setScalar(scale);
  const spine=[[0,0,0],[.035,1.1,0],[.19,2.17,0],[.48,3.16,.02],[.61,4.07,.09]];
  for(let i=1;i<spine.length;i++){
    bar(g,'#aa8460',spine[i-1],spine[i],.19-i*.012,'clay',9);
    for(let k=1;k<3;k++){
      const t=k/3;const point=spine[i].map((v,j)=>mix(spine[i-1][j],v,t));
      cyl(g,'#c5a376',...point,.165-i*.009,.178-i*.009,.055,10);
    }
  }
  for(let i=0;i<9;i++){
    const a=i*2.4+1, len=2.16+(i%3)*.30,h=.55+(i%2)*.28,frond=group(g,.61,4.03,.09,a);
    const cs=[pine,green,'#73a36b','#55916b'];
    const pts=[],idx=[];
    for(let j=0;j<=8;j++){
      const t=j/8,w=.32*Math.sin(Math.PI*Math.pow(t,.82)),v=h*Math.sin(Math.PI*t)-.64*t*t;
      pts.push(-w,v-.095*Math.sin(Math.PI*t),t*len,0,v,t*len,w,v-.095*Math.sin(Math.PI*t),t*len);
      if(j<8){const q=j*3;idx.push(q,q+3,q+1,q+1,q+3,q+4,q+1,q+4,q+2,q+2,q+4,q+5);}
    }
    const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(pts,3));geo.setIndex(idx);geo.computeVertexNormals();
    part(frond,geo,cs[i%4],0,0,0,'fabric');
    for(let j=2;j<=5;j++){
      const t=j/7,w=.29*Math.sin(Math.PI*t),v=h*Math.sin(Math.PI*t)-.64*t*t;
      for(const side of [-1,1])panel(frond,cs[(i+1)%4],[[side*w*.2,v+.012,t*len],[side*(w+.13),v-.08,t*len+.23],[side*w*.7,v-.10,t*len+.43]],'fabric');
    }
  }
  for(let i=0;i<3;i++)ball(g,'#a47848',.53+i*.12,3.94,.11-i*.10,.14,.18,.14);
}
function tree(p,x,z,scale=1){
  const g=group(p,x,.13,z,rng()*5);g.scale.setScalar(scale);
  cyl(g,'#947359',0,.94,0,.13,.20,1.88,9);
  bar(g,'#886951',[0,1.5,0],[.55,2.35,.1],.106);
  ball(g,pine,0,2.85,.03,1.31,1.45,1.13);
  ball(g,'#75a776',-.58,3.10,-.26,.86,1.02,.78);
  ball(g,'#8bb777',.55,3.23,-.1,.92,1.04,.85);
}
function lamp(p,x,z,yaw){
  const g=group(p,x,.17,z,yaw);
  cyl(g,slate,0,.22,0,.153,.224,.44,12);
  cyl(g,'#49716d',0,2.03,0,.068,.105,3.7,12);
  bar(g,'#49716d',[0,3.81,0],[0,4.12,-.29],.065);
  bar(g,'#49716d',[0,4.12,-.29],[0,4.12,-.96],.062);
  cyl(g,'#49716d',0,4.03,-.96,.13,.35,.19,18);
  ball(g,'#fff3c5',0,3.921,-.96,.25,.105,.25,'bright');
}
function bench(p,x,z,rot){
  const g=group(p,x,.18,z,rot);
  for(const s of [-1,1]){
    round(g,slate,s*.71,.23,.02,.12,.47,.47,.045);
    bar(g,slate,[s*.71,.30,.16],[s*.71,.89,.29],.047);
  }
  for(let i=0;i<3;i++)box(g,'#cb9766',0,.49,-.15+i*.145,1.79,.082,.116);
  for(let i=0;i<2;i++)box(g,'#d5a778',0,.68+i*.162,.263,1.80,.124,.078);
}
function flowerBox(p,x,y,z,w,rot=0){
  const g=group(p,x,y,z,rot);
  round(g,'#ae7053',0,.19,0,w,.38,.48,.065);
  box(g,'#6f674c',0,.389,0,w-.10,.025,.39);
  for(let k=0;k<Math.ceil(w*2.3);k++){
    const xp=(rng()-.5)*(w-.18);ball(g,'#71955e',xp,.46,(rng()-.5)*.14,.17,.16,.14);
    ball(g,k%2?'#f1aa60':'#dc7056',xp+.04,.59,.04,.078,.069,.07);
  }
}
function iconArt(kind){
  return canvasTexture('postcard-'+kind,256,304,(c,w,h)=>{
    const colors={bakery:['#df805c','#f6c776'],film:['#827490','#c6a2a1'],music:['#438c8f','#e1ab69'],market:['#609878','#edd471'],
      ferry:['#436e89','#85b8bf'],park:['#68956d','#b7cf87'],wheel:['#b7604d','#ecc884'],light:['#458790','#f3c974']};
    const [a,b]=colors[kind];c.fillStyle='#f7e4b8';c.fillRect(0,0,w,h);c.fillStyle=a;c.fillRect(12,12,w-24,h-24);
    c.fillStyle=b;c.beginPath();c.arc(174,85,43,0,Math.PI*2);c.fill();
    c.fillStyle='#f7dfac';c.beginPath();c.moveTo(15,200);c.quadraticCurveTo(60,120,115,167);c.quadraticCurveTo(155,118,242,141);c.lineTo(242,228);c.lineTo(15,228);c.fill();
    c.fillStyle='#375b60';c.beginPath();c.moveTo(28,214);c.quadraticCurveTo(80,168,137,189);c.quadraticCurveTo(201,153,242,181);c.lineTo(242,228);c.lineTo(28,228);c.fill();
    c.fillStyle='#f9e7bc';c.font='bold 31px sans-serif';c.textAlign='center';c.fillText('S A L T   B A Y',128,266,213);
    c.fillRect(34,278,188,3);
  });
}
function boutique(p,stop){
  const nx=-stop.dz,nz=stop.dx;
  const yaw=Math.atan2(-nx,-nz);
  const x=stop.x+nx*8.55,z=stop.z+nz*8.55;
  const g=group(p,x,.18,z,yaw), bakery=stop.id==='bakery';
  const facade=bakery?'#efb286':stop.id==='music'?'#88b6a8':stop.id==='film'?'#c9a5b5':'#ead0a0';
  const accent=stop.color,w=bakery?8.9:8.4,d=6.8;
  round(g,facade,0,2.56,0,w,5.12,d,.20);
  round(g,C.cream,0,.27,0,w+.12,.39,d+.12,.112);
  round(g,C.paper,0,4.91,0,w+.29,.245,d+.26,.10);
  round(g,accent,0,5.18,0,w+.39,.28,d+.39,.13);
  round(g,'#d8c5a8',0,5.30,0,w-.02,.16,d-.04,.07);
  // Recessed shopfront with broad sills and a striped canvas canopy.
  round(g,slate,0,1.56,3.42,w-1,2.62,.15,.066);
  for(let i=0;i<4;i++){
    const cx=-2.92+i*1.94;
    round(g,i===2?'#326872':'#54808a',cx,1.65,3.52,1.77,2.11,.07,.03,'glass');
    box(g,C.cream,cx,1.05,3.57,1.74,.065,.065);
    if(i===2){box(g,C.brass,cx+.54,1.21,3.61,.068,.32,.073);continue;}
    for(let k=0;k<3;k++){
      if(bakery)ball(g,k===2?'#e2c17e':'#ca8d50',cx-.50+k*.43,1.18,3.61,.18,.11,.095);
      else if(stop.id==='music')ring(g,k%2?C.gold:C.rose,cx-.49+k*.43,1.29,3.6,.154,.065);
      else box(g,k%2?C.rose:C.gold,cx-.49+k*.43,1.25,3.6,.31,.32,.09);
    }
  }
  const stripes=13;
  for(let i=0;i<stripes;i++){
    const cx=(i-(stripes-1)/2)*(w-.4)/stripes;
    const tile=box(g,i%2?'#fff0cd':accent,cx,3.09,3.98,(w-.4)/stripes+.002,.095,1.18);
    tile.rotation.x=.22;
    round(g,i%2?'#fff0cd':accent,cx,2.87,4.54,(w-.4)/stripes+.004,.278,.082,.039);
  }
  label(g,stop.name,0,4.115,3.421,w*.85,.75,facade,'#314b4f');
  label(g,stop.code,0,3.595,3.427,3.25,.28,facade,accent);
  // A two-sided blade sign can already be read while approaching along the curb.
  bar(g,slate,[-w*.41,4.66,3.36],[-w*.41,4.66,4.98],.058);
  const blade=group(g,-w*.41,4.12,4.56,Math.PI/2);
  round(blade,accent,0,0,0,1.36,.82,.14,.069);
  label(blade,stop.code,0,.01,.073,1.13,.47,accent,C.white);
  label(blade,stop.code,0,.01,-.073,1.13,.47,accent,C.white,Math.PI);
  decal(g,iconArt(stop.id),w/2+.012,2.41,.32,1.45,1.83,Math.PI/2);
  flowerBox(g,-w*.37,0,3.86,1.21);
  // Handmade rooftop emblems give each destination a recognizable silhouette.
  if(bakery){
    const loaf=ball(g,'#d3944d',0,5.94,.36,2.05,.73,.84);
    loaf.rotation.z=-.09;
    for(let i=-1;i<=1;i++){
      const slash=ball(g,'#f4cd81',i*.72,6.48-Math.abs(i)*.085,.71,.11,.085,.41);slash.rotation.y=-.48;
    }
  }else if(stop.id==='music'){
    const vinyl=cyl(g,'#324958',0,6.12,.28,1.17,1.17,.19,40);vinyl.rotation.x=Math.PI/2;
    ring(g,'#89a99d',0,6.12,.385,.87,.024);ring(g,'#89a99d',0,6.12,.385,.74,.016);
    const center=cyl(g,C.gold,0,6.12,.404,.36,.36,.10,24);center.rotation.x=Math.PI/2;
  }else if(stop.id==='film'){
    round(g,slate,0,5.94,.10,2.72,1.29,.84,.17);
    round(g,C.cream,-.57,6.69,.10,.82,.34,.65,.08);
    ring(g,C.cream,.34,5.94,.59,.42,.11);
    ball(g,'#345663',.34,5.94,.6,.315,.315,.075,'glass');
  }else{
    ball(g,'#e7a046',0,6,.1,.88,.90,.87);ball(g,pine,.28,6.85,.1,.42,.12,.20);
  }
  return {x,z,w:w/2,l:d/2+.45,yaw,top:6.8};
}
function lighthouse(p,x,z){
  const g=group(p,x,0,z);
  cyl(g,'#b8b9a5',0,.29,0,3.25,3.74,.58,24);
  const levels=5;for(let k=0;k<levels;k++){
    const h=2.16,low=2.12-k*.145,high=low-.145;
    cyl(g,k%2===0?'#f4e3ba':'#da7356',0,.58+(k+.5)*h,0,high,low,h,32);
    if(k===0 || k===2)round(g,'#416472',0,1.96+k*h,low-.014,.61,.99,.10,.045);
  }
  const y=11.38;
  cyl(g,C.hull,0,y+.12,0,2.17,1.47,.32,32);
  cyl(g,'#77aab0',0,y+1.14,0,1.23,1.25,1.82,16,'glass');
  cyl(g,'#f8ce6a',0,y+1.14,0,.60,.60,1.36,16,'bright');
  for(let i=0;i<12;i++){
    const a=i*Math.PI/6;
    bar(g,slate,[1.24*Math.sin(a),y+.26,1.24*Math.cos(a)],[1.24*Math.sin(a),y+2.1,1.24*Math.cos(a)],.057);
    bar(g,C.paper,[2*Math.sin(a),y+.24,2*Math.cos(a)],[2*Math.sin(a),y+1,2*Math.cos(a)],.047);
  }
  ring(g,C.paper,0,y+1,0,2,.057).rotation.x=Math.PI/2;
  cyl(g,C.coral,0,y+2.6,0,.16,1.68,1.2,32);cyl(g,C.brass,0,y+3.38,0,.04,.11,.44,10);
}
function clockTower(p,x,z){
  const g=group(p,x,.2,z);
  round(g,'#e6c397',0,3.65,0,2.9,7.3,3.15,.14);
  round(g,'#bf8b6a',0,.35,0,3.34,.68,3.51,.11);
  for(const side of [-1,1])for(const sign of [-1,1])box(g,'#f7dfb4',side*1.34,3.49,sign*1.49,.23,6.76,.24);
  round(g,'#f1d8a9',0,7.62,0,3.48,1.2,3.54,.12);
  const tex=canvasTexture('tower-clock',256,256,(c)=>{
    c.fillStyle='#28464b';c.fillRect(0,0,256,256);c.fillStyle='#fbe4ad';c.beginPath();c.arc(128,128,109,0,Math.PI*2);c.fill();
    c.translate(128,128);c.strokeStyle='#476061';c.lineWidth=6;
    for(let i=0;i<12;i++){c.rotate(Math.PI/6);c.beginPath();c.moveTo(0,-94);c.lineTo(0,-80);c.stroke();}
    c.lineWidth=9;c.lineCap='round';c.beginPath();c.moveTo(-42,-24);c.lineTo(0,0);c.lineTo(29,-65);c.stroke();
  });
  for(let i=0;i<4;i++){
    const a=i*Math.PI/2;decal(g,tex,Math.sin(a)*1.62,6.16,Math.cos(a)*1.62,1.76,1.76,a);
  }
  const roof=cyl(g,'#4d877f',0,9.18,0,.18,2.61,2.75,4);roof.rotation.y=Math.PI/4;
  cyl(g,C.brass,0,10.86,0,.047,.09,.81,12);ball(g,C.gold,0,11.23,0,.13,.13,.13);
}
function ferris(p,scene){
  const x=-8,z=-71,cy=9.8,r=8.25;
  const support=group(p,x,0,z);
  for(const s of [-1,1])for(const w of [-1,1])bar(support,C.hull,[w*4.37,0,s*2.05],[0,cy,s*1.49],.214,'metal',10);
  round(support,C.cream,0,.45,0,10.8,.9,5.4,.24);
  const mount=group(scene,x,cy,z),wheel=group(mount),cabins=[];
  for(const side of [-1,1]){
    ring(wheel,C.paper,0,0,side*1.08,r,.167);ring(wheel,C.coral,0,0,side*1.08,r-.36,.094);
    for(let i=0;i<12;i++){
      const a=i*Math.PI/6;bar(wheel,C.paper,[0,0,side*.62],[r*Math.cos(a),r*Math.sin(a),side*1.08],.075,'metal');
    }
  }
  for(let i=0;i<12;i++){
    const a=i*Math.PI/6,px=r*Math.cos(a),py=r*Math.sin(a);
    const cab=group(mount,px,py,0);
    for(const s of [-1,1])bar(cab,C.brass,[0,0,s*.82],[0,-1.13,s*.82],.054);
    round(cab,i%3===0?C.coral:i%3===1?C.gold:C.hull,0,-1.20,0,1.48,.76,1.72,.20);
    round(cab,C.cream,0,-.74,0,1.58,.13,1.83,.05);bake(cab,0,false);cabins.push(cab);
  }
  bake(wheel,0,false);
  return t=>{const rot=t*.062;wheel.rotation.z=rot;cabins.forEach((c,i)=>{const a=rot+i*Math.PI/6;c.position.set(r*Math.cos(a),r*Math.sin(a),0)})};
}
function createSky(scene){
  const sky=new T.Mesh(new T.SphereGeometry(420,36,22),new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,
    vertexShader:'varying vec3 vDir; void main(){vDir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position.z=gl_Position.w*.99999;}',
    fragmentShader:`varying vec3 vDir;void main(){vec3 d=normalize(vDir);
      float v=smoothstep(-.20,.42,d.y);vec3 c=mix(vec3(.77,.87,.80),vec3(.14,.56,.78),v);
      float sun=dot(d,normalize(vec3(-.55,.32,-.7)));c+=vec3(.29,.21,.09)*pow(max(sun,0.),24.);
      gl_FragColor=vec4(c,1.);
      #include <colorspace_fragment>
    }`}));
  sky.renderOrder=-100;scene.add(sky);
}
function water(scene){
  const mat=new T.ShaderMaterial({uniforms:{uTime:{value:0}},vertexShader:`varying vec3 vWorld;
    void main(){vec4 world=modelMatrix*vec4(position,1.);vWorld=world.xyz;gl_Position=projectionMatrix*viewMatrix*world;}`,
    fragmentShader:`varying vec3 vWorld;uniform float uTime;
    void main(){vec2 p=vWorld.xz;float w=sin(p.y*1.9+p.x*.24+uTime*1.15)+.55*sin(p.x*.64-p.y*2.64+uTime*.71);
    float fleck=smoothstep(1.32,1.50,w)*smoothstep(.1,.84,sin(.58*p.x+.075*p.y+uTime*.18));
    vec3 c=mix(vec3(.077,.42,.46),vec3(.19,.63,.61),.5+.5*sin(p.x*.117+p.y*.11));
    c=mix(c,vec3(.7,.88,.79),fleck*.67);float dist=length(p);c=mix(c,vec3(.65,.79,.75),smoothstep(85.,230.,dist)*.8);
    gl_FragColor=vec4(c,1.);
    #include <colorspace_fragment>
    }`});
  const m=new T.Mesh(new T.PlaneGeometry(650,650),mat);m.rotation.x=-Math.PI/2;m.position.y=-1.50;scene.add(m);
  return t=>mat.uniforms.uTime.value=t;
}

export function buildTown(scene){
  createSky(scene);
  const update=[water(scene)],root=group(scene),city=group(root),solids=[];
  const register=(x,z,w,l,yaw,top,bottom=0)=>solids.push({x,z,w,l,yaw,top,bottom});
  // Quay wall and two islands leave an actual cut of seawater under the bridges.
  for(const [x0,x1] of [[-85,21.6],[32.2,79.8]]){
    roundedSlab(city,x0,-89,x1,76,5.1,-.16,2.85,'#c09d78');
    roundedSlab(city,x0-.14,-89.14,x1+.14,76.14,5.1,-.08,.31,sand);
  }
  for(const b of blocks){
    for(const [xa,xb] of [[b.x0,Math.min(b.x1,21.6)],[Math.max(b.x0,32.2),b.x1]]){
      if(xb-xa<3)continue;
      roundedSlab(city,xa,b.z0,xb,b.z1,Math.min(b.r,(xb-xa)/3),.145,.24,curb);
      roundedSlab(city,xa+.22,b.z0+.22,xb-.22,b.z1-.22,Math.min(b.r,(xb-xa)/3),.166,.044,pavement);
    }
  }
  for(const [x0,x1] of [[-LIMIT,21.6],[32.2,LIMIT]]){
    roundedSlab(city,x0,-LIMIT,x1,LIMIT,ROAD-.3,-.055,.07,'#64737a');
    for(const sign of [-1,1])box(city,pavement,(x0+x1)/2,.035,sign*(LIMIT+1.35),x1-x0,.22,2.7);
  }
  for(const s of [-1,1])box(city,pavement,s*(LIMIT+1.35),.035,0,2.7,.22,2*LIMIT);
  // The asphalt base stops at canal banks; each bridge carries the full-width road ribbon above.
  for(const n of nodes){
    floor(city,'#596974',n.x,n.z,11.55,11.55,.008);
    for(const [ox,oz] of [[8.0,8.0],[-8,-8]]){lamp(city,n.x+ox,n.z+oz,ox>0?Math.PI:0);register(n.x+ox,n.z+oz,.23,.23,0,4.4);}
  }
  for(const e of edges)roadStrip(city,e);
  for(const z of GRID){
    for(let x=12;x<40;x+=1){
      const y0=streetY(x,z),y1=streetY(x+1,z);
      // Asphalt is the deck's only top face. The soffit and fascias meet below it.
      for(const side of [-1,1]){
        const edge=z+side*(ROAD+.10);
        const face=[[x,y0-.025,edge],[x+1,y1-.025,edge],[x+1,y1-.52,edge],[x,y0-.52,edge]];
        panel(city,'#ad987e',side<0?face:face.reverse(),'fabric');
      }
      panel(city,'#aa9377',[[x,y0-.52,z-ROAD],[x+1,y1-.52,z-ROAD],[x+1,y1-.52,z+ROAD],[x,y0-.52,z+ROAD]],'fabric');
      for(const s of [-1,1]){
        const kerb=box(city,curb,x+.5,(y0+y1)/2+.092,z+s*(ROAD+.06),1.025,.18,.32);
        kerb.rotation.z=Math.atan2(y1-y0,1);
        if(x>=15&&x<=37){
          bar(city,C.hull,[x,y0+.81,z+s*(ROAD+.12)],[x+1,y1+.81,z+s*(ROAD+.12)],.075,'metal');
          bar(city,'#79a798',[x,y0+.47,z+s*(ROAD+.12)],[x+1,y1+.47,z+s*(ROAD+.12)],.036,'metal');
          if(x%2===1)cyl(city,slate,x,y0+.47,z+s*(ROAD+.12),.079,.101,.85,10);
          register(x+.5,z+s*(ROAD+.12),.53,.14,0,(y0+y1)/2+.91,y0-.4);
        }
      }
    }
    for(const x of [22.4,31.3])for(const s of [-1,1])cyl(city,'#ac9278',x,-.63,z+s*4.30,.47,.65,4.05,14);
  }
  for(const side of [-1,1]){
    for(const v of [-52,0,52])for(let i=-48;i<50;i+=3.5){
      if(Math.abs(i)<7.9 || Math.abs(Math.abs(i)-52)<7)continue;
      if(i<12||i>40)box(city,curb,i,.045,v+side*(ROAD+.09),3.42,.124,.22);
      box(city,curb,v+side*(ROAD+.09),.045,i,.22,.124,3.42);
    }
  }
  // Curated streets rather than random footprints. W measures the model's actual width.
  const lots=[
    ['building-e',-13,16,11.3,Math.PI/2],['building-type-b',-12,33,10.5,Math.PI/2],
    ['building-j',-21,-14,11.0,0],['building-c',-12,-31,10.0,Math.PI/2],
    ['building-g',-34,-12,9.9,0],['building-type-m',-32,12,12.0,Math.PI],
    ['building-type-g',-33,35,11.7,Math.PI],['building-type-d',12,41,9,Math.PI],
    ['building-c',12,12,8.2,Math.PI/2],['building-type-b',12,-18,9.8,Math.PI/2],
    ['building-k',11,-39,9.4,Math.PI/2],['building-type-g',41,18,8.2,-Math.PI/2],
    ['building-type-k',41,40,7.1,Math.PI],['building-type-b',40,-37,7.5,-Math.PI/2],
    ['building-type-g',41,-12,7.1,0],['building-e',-39,-38,9.8,Math.PI/2],
    ['building-k',-67,19,12.8,Math.PI/2],['building-type-d',-65,39,10.5,Math.PI/2],
    ['building-type-m',-66,-6,10.6,Math.PI/2],['building-g',-66,-39,11.4,Math.PI/2],
    ['building-c',-35,-69,11.6,0],['building-b',-56,-70,12.1,0],['building-e',12,-71,9.5,0],
    ['building-type-b',39,-69,8.1,0],['building-type-m',52,-70,9.6,0],
    ['building-type-b',-41,65,10.9,Math.PI],['building-type-g',-16,65,10.6,Math.PI],
    ['building-type-m',8,66,12.3,Math.PI],['building-type-d',50,66,11.6,Math.PI],
  ];
  for(const [name,x,z,w,yaw] of lots){
    const house=model(city,name,x,.17,z,w,'x',yaw);
    if(isLean()){
      const patch=softShadow(city,house.size.x*1.30,house.size.z*1.27,.24);
      patch.position.set(x+.35,.193,z-.23);patch.rotation.z=yaw;
    }
    register(x,z,house.size.x/2,house.size.z/2,yaw,house.size.y+.18);
    round(city,'#ada786',x,.105,z,Math.abs(Math.cos(yaw))>.5?house.size.x+.45:house.size.z+.45,.15,
      Math.abs(Math.cos(yaw))>.5?house.size.z+.45:house.size.x+.45,.06);
  }
  for(const id of ['bakery','film','music','market']){
    const b=boutique(city,station(id));register(b.x,b.z,b.w,b.l,b.yaw,b.top);
  }
  lighthouse(city,67,-1);register(67,-1,2.43,2.43,0,15);
  clockTower(city,-9,-8.9);register(-9,-8.9,1.87,1.87,0,11.5);
  update.push(ferris(city,scene));
  // Waterfront: planked pontoons, bollards, moored boats and a small ferry.
  const boats=[];
  for(const [z,len] of [[-37,14],[8,19],[34,18]]){
    box(city,'#866c55',79.6+len/2,-.22,z,len,.34,3.3);
    for(let i=0;i<len;i++)box(city,i%3?'#cca676':'#d8b386',80+i,-.008,z,.955,.14,3.55);
    for(let i=0;i<len;i+=4)for(const s of [-1,1])cyl(city,'#82664c',80+i,-.71,z+s*1.68,.15,.20,2.64,10);
  }
  for(const [name,x,z,size,rot] of [['boat-sail-a',87,-42,8.7,.22],['boat-fishing-small',89,12,7.6,1.25],
    ['boat-tug-a',87,38,10.2,1.66],['boat-sail-a',28,-22,5.5,.05],['ship-ocean-liner-small',115,-23,21,-.22],
    ['boat-fishing-small',-30,-96,7.5,-1.10],['boat-sail-a',60,-99,7,.4]]){
    const boat=model(scene,name,x,-1.76,z,size,'z',rot);boat.root.traverse(m=>{if(m.isMesh)m.castShadow=false});boats.push(boat.root);
  }
  update.push(t=>boats.forEach((b,i)=>{b.position.y=-1.93+Math.sin(t*.88+i)*.068;b.rotation.z=Math.sin(t*.77+i)*.018}));
  // A harbor master's hut, storage, mooring ropes and a navigation pennant frame the pier.
  const quay=group(city,72.8,.08,8.4,-.22);
  round(quay,'#e8cc96',0,1.18,0,4.6,2.36,3.36,.15);
  round(quay,'#478886',0,2.51,0,5.06,.38,3.86,.13);
  round(quay,'#325d63',0,1.29,1.73,2.84,1.30,.085,.05);
  box(quay,C.paper,0,1.32,1.79,.10,1.31,.055);box(quay,C.paper,0,1.03,1.80,2.89,.075,.055);
  label(quay,'PORT  07',0,2.06,1.75,2.39,.42,'#4c7f78','#fff0bf');
  register(72.8,8.4,2.55,1.95,-.22,2.8);
  for(const [x,z] of [[75,1],[73,12],[76,12],[76.5,-13],[75,-14]]){
    round(city,'#bf9469',x,.48,z,1.31,.94,1.13,.06);
    for(const off of [-.45,.45])box(city,'#e1b78a',x+off,.49,z,.11,.98,1.16);
  }
  for(const z of [-25,-20,-15,-10,-5,0,5]){
    cyl(city,'#386767',78.8,.50,z,.13,.18,1.03,14);
    if(z<5)for(let j=0;j<4;j++){
      const rope=t=>[78.8,.84-.29*Math.sin(t*Math.PI),z+t*5];bar(city,'#c9ac7e',rope(j/4),rope((j+1)/4),.039);
    }
  }
  bar(city,C.paper,[65.5,0,6],[65.5,6,6],.075);
  for(const [i,col] of [C.coral,C.gold,C.hull].entries())panel(city,col,[[65.5,5.9-i*.61,6],[67.1-i*.17,5.65-i*.61,6.19],[65.5,5.40-i*.61,6]],'fabric');
  // Landmarks also have a physical platform and a sign visible from a distance.
  for(const stop of stops){
    const nx=-stop.dz,nz=stop.dx;
    const g=group(city,stop.x+nx*3.51,.17,stop.z+nz*3.51,Math.atan2(-nx,-nz));
    cyl(g,slate,0,1.41,0,.061,.095,2.82,10);
    round(g,stop.color,0,2.64,0,.94,.91,.151,.072);
    label(g,'P',0,2.64,.079,.66,.63,stop.color,'#fff4ce');
    label(g,'P',0,2.64,-.079,.66,.63,stop.color,'#fff4ce',Math.PI);
    bench(city,stop.x+nx*4.24+stop.dx*2.3,stop.z+nz*4.24+stop.dz*2.3,Math.atan2(nx,nz));
    if(['light','wheel','park','ferry'].includes(stop.id)){
      const sg=group(city,stop.x+nx*5.36,.22,stop.z+nz*5.36,Math.atan2(-nx,-nz));
      for(const x of [-2.06,2.06])bar(sg,C.hull,[x,0,0],[x,2.76,0],.12);
      round(sg,stop.color,0,2.47,0,4.61,1.07,.28,.12);
      label(sg,stop.name,0,2.48,.15,4.19,.72,stop.color,C.white);
    }
  }
  // Standalone palms and alleys leave the signs, waiting passengers and junctions clear.
  const palms=[[7.9,33.9,1.18],[-7.8,22,1.07],[-7.7,45,1.0],[7.9,9.7,.96],
    [7.7,-32,1.12],[-7.8,-23,.94],[7.9,-45,1.18],[-18,8,1.04],[-41,8,1.12],
    [43,8.4,.96],[63,12,1.25],[64,-17,1.10],[63,-38,1.3],[62,41,1.01],
    [-10,-60,1.05],[-32,-60,1.19],[-39,-44,1.08],[-59,11,1.13],
    [46,58,1.04],[9.3,58,1.21],[-29,58,1.07],[70,20,1.01],[68,51,1.15]];
  for(const [x,z,s] of palms){palm(city,x,z,s);register(x+.4,z,.65,.65,0,4.4*s);}
  for(const [x,z] of [[-22,23],[-40,22],[-20,-41],[-41,-41],[10,-7.6],[-45,36],[-60,28],[-60,-18],
    [-60,-52],[43,-60],[37,59],[-17,58],[-26,40],[-28,38],[-31,42]]){
    tree(city,x,z,.89+rng()*.34);register(x,z,.65,.65,0,3.7);
  }
  for(const [x,z,rot] of [[-7.7,14,.5],[7.6,37,1.2],[7.6,-10,1.8],[-37,-7.6,-.2],[37,7.5,-.3],[-31,58,2.7]])flowerBox(city,x,.18,z,1.55,rot);
  // Festoon flags across market lane create a distinct district gateway.
  for(const z of [-14,-34]){
    const a=[-59,5.64,z],b=[-44.4,5.64,z+.55];
    for(const x of [a[0],b[0]])bar(city,slate,[x,.16,z],[x,5.7,z],.076);
    for(let i=0;i<12;i++){
      const pt=t=>[mix(a[0],b[0],t),5.64-.60*Math.sin(t*Math.PI),mix(a[2],b[2],t)];
      const l=pt(i/12),rr=pt((i+1)/12);bar(city,slate,l,rr,.025);
      const m=pt((i+.5)/12);panel(city,[C.coral,C.gold,C.mint][i%3],[[l[0]+.19,l[1]-.01,l[2]],[rr[0]-.17,rr[1]-.01,rr[2]],[m[0]+.09,m[1]-.52,m[2]+.11]],'fabric');
    }
  }
  // Continuous low islands and layered rocky outcrops behind the harbor.
  for(let j=0;j<19;j++){
    const a=j*2*Math.PI/19,r=150+rng()*59,x=Math.cos(a)*r,z=Math.sin(a)*r;
    const g=group(city,x,-3,z,a);const h=5+rng()*13;
    ball(g,j%3?'#85a99b':'#9cb6a3',0,.2,0,24+rng()*18,h,17+rng()*11);
    ball(g,'#96b3a3',12,-.4,1,20,h*.75,12);
  }
  for(let i=0;i<13;i++){
    const a=i*2.4,w=6+rng()*5;
    const g=group(city,Math.cos(a)*139,24+rng()*15,Math.sin(a)*139,-a-Math.PI/2);
    for(let k=0;k<4;k++)ball(g,'#fff4d4',(k-1.5)*w*.74,k%2*.75,0,w,1.6+(k%2)*1.1,2.5,'bright');
  }
  bake(city,isLean()?34:24,true);
  return {solids,update(t){for(const fn of update)fn(t)}};
}
