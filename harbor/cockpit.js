import {T,C,group,round,ball,ring,bar,bake,canvasTexture,decal} from './art.js';

export function buildCockpit(camera){
  const root=group(camera),dash=group(root),rim=group(root,-.24,-.442,-.70);
  round(dash,'#31595a',0,-.62,-.92,4.1,.46,.46,.11);
  round(dash,'#537d75',0,-.43,-.98,4.0,.095,.31,.045);
  round(dash,'#cc9a58',0,-.518,-.727,3.75,.102,.049,.02);
  round(dash,'#d7b778',0,-.392,-1.21,3.54,.057,.28,.028,'enamel');
  for(const x of [-.43,.42]){
    bar(dash,'#475a59',[x-.11,-.388,-1.135],[x+.06,-.381,-1.10],.006);
    bar(dash,'#485e5b',[x-.13,-.385,-1.13],[x+.14,-.388,-1.13],.008);
  }
  const face=canvasTexture('dashboard-dials',480,120,c=>{
    c.fillStyle='#294a4c';c.fillRect(0,0,480,120);
    for(const [x,r,a] of [[86,44,-.75],[240,48,-.88],[394,44,.61]]){
      c.fillStyle='#efd89e';c.beginPath();c.arc(x,60,r,0,2*Math.PI);c.fill();
      c.save();c.translate(x,61);c.strokeStyle='#436363';c.lineWidth=4;
      for(let i=0;i<10;i++){const q=-2.46+i*.545;c.beginPath();c.moveTo(Math.sin(q)*(r-8),-Math.cos(q)*(r-8));c.lineTo(Math.sin(q)*(r-3),-Math.cos(q)*(r-3));c.stroke()}
      c.strokeStyle='#c7654b';c.lineWidth=5;c.beginPath();c.moveTo(0,0);c.lineTo(Math.sin(a)*(r-10),-Math.cos(a)*(r-10));c.stroke();c.restore();
    }
  });
  round(dash,'#26474a',-.24,-.431,-.796,.52,.135,.08,.045);
  decal(dash,face,-.24,-.432,-.751,.44,.102);
  ring(rim,'#b99060',0,0,0,.146,.019,'enamel');
  for(let i=0;i<3;i++){const a=(i+.5)*2*Math.PI/3;bar(rim,'#d9c7a2',[0,0,0],[.14*Math.cos(a),.14*Math.sin(a),0],.009,'metal')}
  ball(rim,'#537b73',0,0,.012,.04,.04,.020,'enamel');
  bake(rim,0,false);bake(dash,0,false);
  const posts=[-1,1].map(s=>{
    const g=group(root);
    bar(g,'#d6b987',[s*.10,-.49,-.85],[-s*.18,.63,-.87],.032,'enamel');
    bar(g,'#45615d',[s*.137,-.49,-.849],[-s*.145,.63,-.869],.013);
    bake(g,0,false);return g;
  });
  return {root,update(visible,aspect,steer){root.visible=visible;if(!visible)return;
    rim.rotation.z=-steer*1.5;posts.forEach((p,i)=>p.position.x=(i?1:-1)*aspect*.551);
  }};
}
