import {T,C,group,part,box,round,ball,bar,cyl,ring,bake,clamp,mix,softShadow,label,canvasTexture,decal} from './art.js';

const dark='#243c42', rubber='#30383a', nickel='#c8d3c9', ivory='#fff0d1';
const skins=[
  {body:'#eda637',shadow:'#cd7c28',badge:'#197673'},
  {body:'#6fbab2',shadow:'#448d87',badge:'#e97b50'},
  {body:'#e48472',shadow:'#bf6761',badge:'#486b88'},
];
function strip(p,fn,u0,u1,v0,v1,color,mat='enamel',nu=12,nv=4,reverse=false){
  const vertices=[],index=[];
  for(let j=0;j<=nv;j++)for(let i=0;i<=nu;i++)vertices.push(...fn(mix(u0,u1,i/nu),mix(v0,v1,j/nv)));
  for(let j=0;j<nv;j++)for(let i=0;i<nu;i++){
    const a=j*(nu+1)+i,b=a+1,c=a+nu+1,d=c+1;
    index.push(...(reverse?[a,c,b,b,c,d]:[a,b,c,b,d,c]));
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));g.setIndex(index);g.computeVertexNormals();
  return part(p,g,color,0,0,0,mat);
}
function cabShell(p,paint){
  // Symmetric shoulder sections, with a continuous arch cut above each tyre.
  const knots=[[-2.08,.67,.68],[-1.94,.84,.77],[-1.57,.93,.85],[-1.24,.98,.91],[-.80,.99,.95],[0,.98,.98],[.88,1,.99],[1.34,.98,.95],[1.73,.94,.87],[1.97,.84,.78],[2.06,.68,.72]];
  const samples=new Set(knots.map(k=>k[0]));
  for(const axle of [-1.29,1.24])for(let i=0;i<=16;i++)samples.add(axle+.432*Math.cos(i*Math.PI/16));
  const pos=[],idx=[],zs=[...samples].sort((a,b)=>a-b);
  for(const z of zs){
    let k=0;while(k<knots.length-2 && knots[k+1][0]<z)k++;
    const a=knots[k],b=knots[k+1],t=clamp((z-a[0])/(b[0]-a[0]));
    const w=mix(a[1],b[1],t),h=mix(a[2],b[2],t);
    const d=Math.min(Math.abs(z+1.29),Math.abs(z-1.24));
    const cut=d<.433?.36+Math.sqrt(Math.max(0,.433**2-d*d)):.305;
    const points=[[-w+.12,cut],[-w+.025,cut+.015],[-w,Math.max(cut+.024,h-.15)],[-w+.02,h-.07],[-w+.085,h],[-w*.58,h+.055],[0,h+.079],[w*.58,h+.055],[w-.085,h],[w-.02,h-.07],[w,Math.max(cut+.024,h-.15)],[w-.025,cut+.015],[w-.12,cut]];
    const base=pos.length/3,n=points.length;
    for(const [x,y] of points)pos.push(x,y,z);
    if(base)for(let i=0;i<n;i++){const j=(i+1)%n;idx.push(base-n+i,base+i,base+j,base-n+i,base+j,base-n+j)}
  }
  const n=13,end=pos.length/3-n;
  for(let i=1;i<n-1;i++)idx.push(0,i,i+1,end,end+i+1,end+i);
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));geo.setIndex(idx);geo.computeVertexNormals();
  part(p,geo,paint,0,0,0,'enamel');
  round(p,dark,0,.34,0,1.55,.19,3.58,.08);
}
const roofW=.695, baseW=.87;
const frontZ=t=>mix(-1.26,-.635,t)-.095*Math.sin(t*Math.PI);
const backZ=t=>mix(1.54,.87,t)+.105*Math.sin(t*Math.PI);
const width=t=>mix(baseW,roofW,t)+.055*Math.sin(Math.PI*t);
const height=t=>1.007+.64*t;
function glazing(p,paint){
  for(const sign of [-1,1]){
    const face=(u,t)=>[sign*width(t),height(t),mix(frontZ(t),backZ(t),u)];
    // Paint at the A, B and C pillars is actual surface area between the panes.
    for(const [u0,u1,v0,v1,col,mat] of [
      [0,.105,0,1,paint,'enamel'],[.91,1,0,1,paint,'enamel'],
      [.105,.91,0,.075,nickel,'metal'],[.105,.91,.935,1,ivory,'enamel'],
      [.105,.491,.075,.935,'#7aa8ac','glazing'],[.491,.523,.075,.935,dark,'enamel'],
      [.523,.91,.075,.935,'#76a1aa','glazing']]){
      strip(p,face,u0,u1,v0,v1,col,mat,6,5,sign>0);
    }
    // Polished belt rail follows the door and rear quarter.
    bar(p,nickel,[sign*.89,1.037,-1.39],[sign*.89,1.037,1.52],.023,'metal');
  }
  for(const front of [true,false]){
    const sign=front?-1:1;
    const face=(u,t)=>[width(t)*u,height(t)+.025*(1-u*u)*t,
      (front?frontZ(t):backZ(t))+sign*.105*(1-u*u)];
    const border=(u0,u1,v0,v1,col,mat)=>strip(p,face,u0,u1,v0,v1,col,mat,10,5,front);
    border(-1,-.925,0,1,paint,'enamel');border(.925,1,0,1,paint,'enamel');
    border(-.925,.925,0,.09,paint,'enamel');border(-.925,.925,.92,1,ivory,'enamel');
    border(-.925,.925,.09,.92,front?'#4d8890':'#528990','glazing');
    if(!front){
      for(const h of [.24,.41,.58,.75]){
        const points=Array.from({length:7},(_,i)=>face(-.88+i*.293,h));
        for(let i=1;i<points.length;i++){
          const a=points[i-1],b=points[i];a[2]+=.006;b[2]+=.006;
          bar(p,'#698788',a,b,.003,'enamel',5);
        }
      }
    }
  }
  round(p,ivory,0,1.661,.117,1.48,.135,1.65,.066,'enamel');
  // Curved crown adds a soft highlight along the center of the roof.
  ball(p,ivory,0,1.696,.117,.723,.087,.807,'enamel');
}
function wheel(p,x,z,front){
  const pivot=group(p,x,.37,z),spin=group(pivot);
  const profile=[[.24,-.113],[.292,-.12],[.337,-.108],[.364,-.079],[.37,-.042],[.37,.042],[.364,.079],[.337,.108],[.292,.12],[.24,.113]];
  const tire=part(spin,new T.LatheGeometry(profile.map(([r,v])=>new T.Vector2(r,v)),32),rubber);
  tire.rotation.z=Math.PI/2;
  const hub=cyl(spin,nickel,0,0,0,.252,.252,.219,32,'metal');hub.rotation.z=Math.PI/2;
  for(const s of [Math.sign(x)]){
    ring(spin,ivory,s*.111,0,0,.275,.023,'enamel').rotation.y=Math.PI/2;
    ball(spin,'#526f70',s*.112,0,0,.023,.207,.207,'metal');
    ball(spin,nickel,s*.137,0,0,.036,.145,.145,'metal');
    cyl(spin,'#e2a044',s*.166,0,0,.055,.055,.015,12,'enamel').rotation.z=Math.PI/2;
    for(let i=0;i<6;i++){
      const a=i*Math.PI/3;
      const lug=cyl(spin,dark,s*.128,.174*Math.cos(a),.174*Math.sin(a),.022,.022,.009,7);lug.rotation.z=Math.PI/2;
    }
  }
  bake(spin,0,false);return {pivot,spin,front};
}
function doorRoundel(p,side,scheme){
  const tex=canvasTexture('cab-roundel'+scheme.badge,256,256,(ctx,w,h)=>{
    ctx.fillStyle=ivory;ctx.beginPath();ctx.arc(128,128,119,0,2*Math.PI);ctx.fill();
    ctx.strokeStyle=scheme.badge;ctx.lineWidth=9;ctx.beginPath();ctx.arc(128,128,107,0,2*Math.PI);ctx.stroke();
    ctx.fillStyle=scheme.badge;ctx.font='900 86px sans-serif';ctx.textAlign='center';ctx.fillText('07',128,152);
    ctx.font='bold 22px sans-serif';ctx.fillText('SALT  BAY',128,190);
  });
  decal(p,tex,side*.995,.715,-.36,.43,.43,side*Math.PI/2,true);
}
export function buildCab(skin=0){
  const scheme=skins[skin%skins.length],paint=scheme.body;
  const root=group(),suspension=group(root),shell=group(suspension);
  softShadow(root,3.55,5.35,.73);
  const grounding=softShadow(root,2.25,4.15,.59);grounding.position.set(.08,.03,-.06);
  for(const x of [-.86,.86])for(const z of [-1.29,1.24]){
    const patch=softShadow(root,.49,.67,.78);patch.position.set(x,.035,z);
  }
  cabShell(shell,paint);glazing(shell,paint);
  round(shell,'#604f43',0,1.005,.14,1.62,.11,2.60,.05);
  round(shell,'#936951',0,1.04,.78,1.41,.15,.59,.07);
  round(shell,'#ad8467',0,1.23,1.11,1.4,.34,.18,.082);
  for(const x of [-.40,.40]){
    round(shell,'#ab795b',x,1.14,.13,.53,.23,.56,.105);
    const back=round(shell,'#a27860',x,1.28,.38,.53,.38,.16,.078);back.rotation.x=.13;
    round(shell,'#cfaa83',x,1.47,.36,.30,.14,.13,.057);
  }
  const driver=group(shell,-.40,0,-.17);
  round(driver,'#527f75',0,1.265,.056,.39,.30,.26,.105);ball(driver,'#bd8668',0,1.49,.044,.155,.169,.141);
  ball(driver,dark,0,1.58,.05,.161,.095,.148);ball(driver,'#526b68',0,1.607,.02,.16,.05,.16);
  for(const side of [-1,1]){
    ball(driver,dark,side*.053,1.508,-.085,.014,.017,.011);
    bar(driver,'#679b89',[side*.159,1.32,0],[side*.149,1.236,-.26],.063);
    ball(driver,'#d29b75',side*.14,1.252,-.31,.055,.056,.073);
  }
  round(shell,'#41585c',0,1.102,-.85,1.49,.23,.37,.10);
  const steering=group(suspension,-.40,1.24,-.57);steering.rotation.x=-.34;
  ring(steering,dark,0,0,0,.139,.022);for(let i=0;i<3;i++){
    const a=i*2*Math.PI/3;bar(steering,nickel,[0,0,0],[.13*Math.sin(a),.13*Math.cos(a),0],.009);
  }
  bake(steering,0,false);
  for(const side of [-1,1])for(const z of [-.76,.14,.84])
    bar(shell,scheme.shadow,[side*.982,.45,z],[side*.983,.90,z+.022],.008,'enamel',5);
  for(const side of [-1,1]){
    bar(shell,scheme.shadow,[side*.66,.863,-1.64],[side*.69,.96,-1.14],.013);
    bar(shell,nickel,[side*.67,.82,1.79],[side*.56,.897,1.56],.013,'metal');
  }

  for(const side of [-1,1]){
    // The visible lip follows an open wheel arch, leaving space around the sidewall.
    for(const z of [-1.29,1.24]){
      for(let i=0;i<14;i++){
        const point=j=>[side*.971,.36+.441*Math.sin(j*Math.PI/14),z+.441*Math.cos(j*Math.PI/14)];
        bar(shell,scheme.shadow,point(i),point(i+1),.022,'enamel');
      }
    }
    round(shell,scheme.shadow,side*.957,.381,-.02,.085,.103,1.57,.041,'enamel');
    bar(shell,nickel,[side*.991,.403,-.76],[side*.991,.403,.76],.018,'metal');
    round(shell,nickel,side*.993,.90,.04,.042,.055,.19,.02,'metal');
    bar(shell,nickel,[side*.84,1.06,-.80],[side*1.02,1.16,-.82],.028,'metal');
    ball(shell,paint,side*1.038,1.17,-.82,.105,.077,.119,'enamel');
    ball(shell,'#bed6d4',side*1.038,1.171,-.744,.085,.055,.022,'metal');
    doorRoundel(shell,side,scheme);
    for(let i=0;i<6;i++)box(shell,i%2?ivory:scheme.badge,side*.991,.77,.16+i*.085,.014,.07,.086,'enamel');
  }
  // Face and tail lamps are nested lenses and housings, not painted rectangles.
  const grille=round(shell,dark,0,.576,-2.071,.72,.235,.085,.041);
  for(let i=-3;i<=3;i++)bar(shell,nickel,[i*.079,.497,-2.117],[i*.079,.653,-2.117],.013,'metal');
  round(shell,nickel,0,.397,-2.035,1.61,.106,.213,.049,'metal');
  round(shell,nickel,0,.405,2.027,1.62,.11,.214,.05,'metal');
  for(const s of [-1,1]){
    ball(shell,nickel,s*.61,.747,-2.006,.211,.17,.105,'metal');
    ball(shell,'#ffedb6',s*.61,.75,-2.077,.163,.129,.048,'bright');
    ball(shell,'#efaa53',s*.752,.58,-2.0,.082,.046,.042,'enamel');
    const housing=round(shell,dark,s*.703,.687,1.991,.21,.346,.117,.049);
    round(shell,'#b43d35',s*.701,.718,2.048,.162,.206,.052,.025,'enamel');
    round(shell,'#ffd993',s*.703,.583,2.05,.146,.057,.052,.024,'bright');
    round(shell,dark,s*.525,.408,2.13,.099,.136,.063,.028);
    round(shell,dark,s*.525,.398,-2.136,.095,.131,.061,.028);
  }
  label(shell,'SB · 007',0,.585,2.069,.53,.144,'#215753','#fff0cf');
  bar(shell,nickel,[-.30,.784,2.025],[.30,.784,2.025],.023,'metal');
  ball(shell,scheme.badge,0,.796,2.043,.076,.055,.025,'enamel');
  // Small illuminated taxi lantern, visible from both ends.
  round(shell,dark,0,1.787,.11,.81,.065,.34,.032);
  round(shell,'#f8d46d',0,1.895,.11,.71,.21,.276,.065,'enamel');
  label(shell,'TAXI',0,1.896,.251,.55,.148,'#f9d771','#264444');
  label(shell,'TAXI',0,1.896,-.031,.55,.148,'#f9d771','#264444',Math.PI);
  const door=group(suspension,.983,.66,.15);
  round(door,paint,.006,.004,.325,.055,.39,.65,.025,'enamel');
  round(door,nickel,.043,.157,.52,.035,.04,.14,.014,'metal');
  box(door,dark,-.03,.022,.32,.031,.29,.58);
  bake(door,0,false);bake(shell,0,false);
  const wheels=[];
  for(const s of [-1,1])for(const z of [-1.29,1.24])wheels.push(wheel(root,s*.865,z,z<0));
  const brakes=group(suspension);
  for(const s of [-1,1])round(brakes,'#ff6b4d',s*.703,.739,2.077,.115,.057,.014,.005,'bright');
  bake(brakes,0,false);brakes.visible=false;
  return {root,suspension,wheels,door,brakes,steering};
}

export function buildPerson(kind,shirt){
  const root=group(),body=group(root),trunk=group(body),skin='#da9c73',hair='#5b4237';
  const arms=[],legs=[];
  for(const side of [-1,1]){
    const leg=group(body,side*.126,.66,0);
    round(leg,'#385968',0,-.21,0,.191,.49,.214,.082);
    round(leg,'#f7e8c7',0,-.459,-.052,.212,.143,.33,.057);
    box(leg,'#6b6658',0,-.523,-.059,.195,.023,.265);
    bake(leg,0,false);legs.push(leg);
    const arm=group(body,side*.283,1.04,0);
    round(arm,shirt,side*.019,-.115,0,.175,.30,.193,.083);
    ball(arm,skin,side*.017,-.305,0,.081,.125,.083);
    bake(arm,0,false);arms.push(arm);
  }
  round(trunk,shirt,0,.884,0,.532,.59,.359,.132);
  cyl(trunk,'#ffe1a0',0,1.144,0,.13,.14,.1,16);
  round(trunk,skin,0,1.42,-.003,.507,.49,.421,.179);
  ball(trunk,hair,0,1.574,.014,.26,.16,.219);
  for(const s of [-1,1]){
    ball(trunk,skin,s*.253,1.411,.009,.056,.069,.049);
    ball(trunk,'#302f31',s*.091,1.432,-.204,.019,.024,.011);
    ball(trunk,'#e29278',s*.14,1.385,-.18,.039,.02,.013);
  }
  ball(trunk,skin,0,1.392,-.207,.045,.041,.043);
  if(kind==='bread'){
    cyl(trunk,'#fff1d5',0,1.645,0,.266,.252,.10,16);
    for(let i=0;i<4;i++)ball(trunk,'#fff3dc',Math.cos(i*1.57)*.132,1.73,Math.sin(i*1.57)*.09,.147,.119,.13);
    round(trunk,'#f1dfb9',0,.83,-.184,.40,.415,.026,.012);
    round(trunk,'#986546',-.26,.62,-.10,.29,.355,.22,.035);
    for(const x of [-.32,-.21]){const loaf=ball(trunk,'#dc9a4e',x,.87,-.105,.063,.16,.068);loaf.rotation.z=-.18;}
  }else{
    const cap=cyl(trunk,kind==='camera'?'#944c50':'#d6ad6d',0,1.625,0,.26,.30,.12,24);
    ball(trunk,'#e3c68e',0,1.636,-.125,.251,.035,.207);
    bar(trunk,'#e6c59a',[-.19,1.10,-.155],[.215,.674,-.175],.035);
    if(kind==='camera'){
      round(trunk,'#313f43',.02,.86,-.205,.265,.184,.12,.027);
      const lens=cyl(trunk,'#aeb5ad',.02,.86,-.282,.076,.076,.071,16);lens.rotation.x=Math.PI/2;
    }else round(trunk,'#c48b50',.19,.72,-.11,.257,.23,.19,.046);
  }
  bake(trunk,0,false);softShadow(root,1.0,.73,.30);
  return {root,body,arms,legs};
}
export function animatePerson(person,t,walk,wave){
  person.body.position.y=walk?Math.abs(Math.sin(t*8))*.045:Math.sin(t*2)*.012;
  person.legs.forEach((limb,i)=>limb.rotation.x=walk?Math.sin(t*8+i*Math.PI)*.56:0);
  person.arms[0].rotation.x=walk?Math.sin(t*8)*.38:0;
  person.arms[1].rotation.z=wave?2.44+.28*Math.sin(t*5):.10;
  person.arms[1].rotation.x=walk?-Math.sin(t*8)*.38:0;
}
