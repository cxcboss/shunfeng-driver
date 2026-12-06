import './ui.css';
import {HarborGame} from './game.js';
import {makeView} from './view.js';
import {edges,station} from './town.js';
import {radio} from './radio.js';
import {drawPostcard} from './postcard.js';

const $=id=>document.getElementById(id);
const paths={
 go:'m9 5 7 7-7 7',left:'m14 5-7 7 7 7',right:'m10 5 7 7-7 7',ahead:'M12 20V4m-7 7 7-7 7 7',
 turnL:'M18 21v-9a4 4 0 0 0-4-4H4m6-6L4 8l6 6',turnR:'M6 21v-9a4 4 0 0 1 4-4h10m-6-6 6 6-6 6',
 park:'M7 21V3h7a5 5 0 0 1 0 10H7',uturn:'M5 20V9a6 6 0 0 1 12 0v7m-4-5 4 5 4-5',
 sound:'M3 9h4l5-5v16l-5-5H3zM16 8a5 5 0 0 1 0 8m2-12a10 10 0 0 1 0 16',
 silent:'M3 9h4l5-5v16l-5-5H3zM16 9l6 6m0-6-6 6',pause:'M8 5v14M16 5v14',camera:'M3 7h4l2-3h6l2 3h4v13H3z M16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
 wheel:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0 M3 10l6 2 3 7v3m9-12-6 2-3 7 M14 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
 light:'m8 18 2-10h4l2 10 M8 8h8M9 5l3-3 3 3v3H9zM4 20q3-2 6 0t6 0 5 0 M2 7l4-1m12 0 4 1',
 music:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0 M14 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0 M6 11a6 6 0 0 1 6-5',
 ferry:'M2 14l4 5h12l4-5-10-3z M7 12V7h10v5M10 7V4h4v3 M3 21q2-2 5 0 3-2 6 0 3-2 7 0',
 film:'M2 8h5l2-3h6l2 3h5v12H2zM16 14a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
 ferris:'M20 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0M12 10l-5 12m5-12 5 12M5 22h14M4 10h16M12 2v8m0 0 5-5m-5 5L7 5',
 parkstamp:'M12 2l-5 6h3l-5 6h3l-4 5h16l-4-5h3l-5-6h3zM12 19v3',
 rescue:'m4 18 10-10a5 5 0 0 1 6-6l-3 4 2 2 4-3a5 5 0 0 1-7 6L7 21z',
};
function icon(svg,id){svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');if(svg.dataset.now===id)return;svg.dataset.now=id;
 const p=document.createElementNS('http://www.w3.org/2000/svg','path');p.setAttribute('d',paths[id]||paths.go);svg.replaceChildren(p)}
for(const svg of document.querySelectorAll('svg[data-i]'))icon(svg,svg.dataset.i);
const audio=radio(),controls={keys:new Set(),left:false,right:false,brake:false,gas:false,horn:false};
const touch=matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints>0;
document.body.classList.toggle('touch',touch);
let message='',until=0,overlay='',cameraFlash=0,initialTip=0;
let storage;try{storage=localStorage}catch{}
const game=new HarborGame(storage,onEvent);
function showCue(s,seconds=2.1){message=s;until=game.t+seconds}
function onEvent(k,data){
 audio.effect(k);
 if(k==='accept'){initialTip=game.t+7;showCue(game.ride.name+' · '+game.ride.line,3.8)}
 if(k==='free'){initialTip=game.t+6;showCue('晴汐港的路，随你开。')}
 if(k==='aboard')showCue('已上车 · '+game.target.name,2.6);
 if(k==='boarding')showCue(game.ride.name+' 上车',1.85);
 if(k==='alighting')showCue('到站啦',1.85);
 if(k==='bump'){cameraFlash=data.heavy?.9:.4;showCue(data.kind==='curb'?'碰到路缘 · 停稳可倒车':'发生碰撞 · 停稳可倒车',2)}
 if(k==='slow')showCue('停稳后换挡');
 if(k==='gear')showCue(data<0?'倒车挡':'前进挡',1.1);
 if(k==='camera')showCue(data==='chase'?'车外视角':'车内视角',1.1);
 if(k==='red')showCue('红灯 · 乘客捏了把汗');
 if(k==='rescue')showCue('已回到安全车道');
 if(k==='pause')releaseAll();
 if(k==='failed'||k==='result')releaseAll();
 sync();
}
function releaseAll(){controls.keys.clear();for(const id of ['left','right','gas','brake','horn']){controls[id]=false;$(id)?.classList.remove('held')}}
function driver(){
 const k=controls.keys, left=controls.left||k.has('ArrowLeft')||k.has('KeyA'),right=controls.right||k.has('ArrowRight')||k.has('KeyD');
 return {steer:Number(right)-Number(left),gas:controls.gas||k.has('ArrowUp')||k.has('KeyW'),brake:controls.brake||k.has('ArrowDown')||k.has('KeyS')||k.has('Space'),horn:controls.horn||k.has('KeyH')};
}
for(const id of ['left','right','gas','brake','horn']){
 const btn=$(id);let active=null;
 btn.addEventListener('pointerdown',e=>{e.preventDefault();if(active!==null)return;active=e.pointerId;btn.setPointerCapture(e.pointerId);controls[id]=true;btn.classList.add('held');audio.wake()});
 const end=e=>{if(active!==e.pointerId)return;active=null;controls[id]=false;btn.classList.remove('held')};
 for(const type of ['pointerup','pointercancel','lostpointercapture'])btn.addEventListener(type,end);
}
$('wheel').addEventListener('pointerdown',e=>{
 if(e.target.closest('button'))return;const b=$('wheel').getBoundingClientRect(),id=e.clientX<b.x+b.width/2?'left':'right';
 const el=e.currentTarget;el.setPointerCapture(e.pointerId);controls[id]=true;$(id).classList.add('held');
 const up=ev=>{if(ev.pointerId!==e.pointerId)return;controls[id]=false;$(id).classList.remove('held');el.removeEventListener('lostpointercapture',up)};el.addEventListener('lostpointercapture',up);
});
const recognized=new Set(['ArrowLeft','ArrowRight','KeyA','KeyD','ArrowUp','KeyW','ArrowDown','KeyS','Space','KeyR','KeyC','KeyH','Escape','Enter']);
window.addEventListener('keydown',e=>{if(!recognized.has(e.code))return;
 if(e.code==='Enter'&&game.mode==='title'&&!$('start').disabled){e.preventDefault();$('start').click();return}
 if(game.mode==='title')return;e.preventDefault();audio.wake();
 if(!e.repeat){if(e.code==='Escape')game.togglePause();if(!game.paused&&['free','pickup','ride'].includes(game.mode)){
 if(e.code==='KeyR')game.changeGear();if(e.code==='KeyC')game.toggleView();}}
 controls.keys.add(e.code);
});
window.addEventListener('keyup',e=>controls.keys.delete(e.code));
window.addEventListener('blur',releaseAll);
document.addEventListener('visibilitychange',()=>{if(document.hidden){releaseAll();if(!game.paused)game.togglePause()}});
$('start').onclick=()=>{audio.wake();game.start()};$('free').onclick=()=>{audio.wake();game.roam()};
$('take').onclick=()=>game.order();$('pause').onclick=()=>game.togglePause();$('gear').onclick=()=>game.changeGear();$('camera').onclick=()=>game.toggleView();
$('audio').onclick=()=>{audio.wake();game.mute();audio.update(game,false);sync()};
function centerOverlay(type){
 if(overlay===type)return;overlay=type;
 $('overlay').hidden=!type;if(!type)return;
 const isResult=type==='result',failed=type==='failed',r=game.result;
 $('ticket').dataset.kind=type;$('postcard').hidden=!isResult;$('stamp').hidden=isResult;
 if(isResult)drawPostcard($('postcard'),game.ride.to);
 $('kicker').textContent=isResult?'晴汐港 · 到站车票':failed?'晴汐港 · 修理铺':'晴汐港 · 临时停靠';
 const marks={light:'light',music:'music',ferry:'ferry',film:'film',wheel:'ferris',park:'parkstamp'};
 icon($('stamp').firstElementChild,isResult?marks[game.ride.to]:failed?'rescue':'wheel');
 $('headline').textContent=isResult?r.stamp:failed?'收车检修':'中途歇脚';
 $('detail').textContent=isResult?game.ride.name:failed?r.reason:'收音机替你守着这段路。';
 if(isResult)$('detail').textContent=game.ride.name+' · '+station(game.ride.to).name;
 $('stars').textContent=isResult?'★'.repeat(r.score)+'☆'.repeat(3-r.score):'';
 $('fare').textContent=isResult?'车资 +'+r.fare+(r.bonus?'（含额外小费 '+r.bonus+'）':'')+'　·　印章 '+game.career.stamps.length+'/6':failed?'停稳后挂 R 可以倒出窄角。':'';
 $('primary').textContent=isResult?'接下一单 ›':failed?'重新接这单 ›':'继续驾驶 ›';
 $('secondary').textContent=isResult||failed?'自由兜风':'回到安全车道';$('tertiary').hidden=isResult||failed||game.mode==='free';
 $('tertiary').textContent='结束委托';
 $('primary').onclick=()=>{if(isResult)game.start();else if(failed)game.retry();else game.togglePause();sync()};
 $('secondary').onclick=()=>{if(isResult||failed)game.roam();else {game.rescue();game.togglePause()}sync()};
 $('tertiary').onclick=()=>{game.roam();sync()};
}
function sync(){
 const type=game.paused?'pause':['result','failed'].includes(game.mode)?game.mode:'';
 centerOverlay(type);$('island').dataset.screen=type?'overlay':game.mode==='title'?'title':'drive';
 $('title').hidden=game.mode!=='title';$('hud').hidden=game.mode==='title'||!!type;
 $('audio').setAttribute('aria-pressed',String(!game.career.muted));icon($('audio').firstElementChild,game.career.muted?'silent':'sound');
 $('take').hidden=game.mode!=='free';$('nav').hidden=game.mode==='free';$('health').hidden=game.mode==='free';
 $('health').textContent='♥'.repeat(Math.max(game.hearts,0))+'♡'.repeat(Math.max(0,3-game.hearts));
 $('health').setAttribute('aria-label','车况 '+game.hearts+'/3');$('gear').textContent=game.player.gear>0?'D':'R';
}
const mapCanvas=$('map'),ctx=mapCanvas.getContext('2d');
function miniMap(){
 const p=game.player,w=mapCanvas.width,h=mapCanvas.height;
 ctx.clearRect(0,0,w,h);ctx.save();ctx.beginPath();ctx.roundRect(2,2,w-4,h-4,28);ctx.clip();
 ctx.fillStyle='#275354df';ctx.fillRect(0,0,w,h);ctx.translate(w/2,h*.63);const s=2.25;
 ctx.rotate(p.yaw);ctx.scale(s,s);ctx.translate(-p.x,-p.z);
 ctx.fillStyle='#368c90';ctx.fillRect(21.6,-120,10.6,240);
 ctx.lineCap='round';ctx.strokeStyle='#98b6a3';ctx.lineWidth=5.0;ctx.beginPath();
 for(const e of edges){ctx.moveTo(e.a.x,e.a.z);ctx.lineTo(e.b.x,e.b.z)}ctx.stroke();
 if(game.route){
  ctx.lineWidth=2.65;ctx.strokeStyle='#ffd570';ctx.beginPath();const pts=game.route.points;
  pts.forEach((a,i)=>{if(i)ctx.lineTo(a.x,a.z);else ctx.moveTo(a.x,a.z)});ctx.stroke();
  const t=game.target;ctx.fillStyle='#e67858';ctx.strokeStyle='#fff0bd';ctx.lineWidth=1.2;ctx.beginPath();ctx.arc(t.x,t.z,2.5,0,Math.PI*2);ctx.fill();ctx.stroke();
 }
 ctx.translate(p.x,p.z);ctx.rotate(-p.yaw);ctx.beginPath();ctx.moveTo(0,-4.4);ctx.lineTo(3.2,3.2);ctx.lineTo(0,1.9);ctx.lineTo(-3.2,3.2);ctx.closePath();ctx.fillStyle='#fff1c7';ctx.fill();ctx.lineWidth=.7;ctx.strokeStyle='#253e46';ctx.stroke();ctx.restore();
 ctx.strokeStyle='#d7c99f';ctx.lineWidth=3;ctx.beginPath();ctx.roundRect(2,2,w-4,h-4,28);ctx.stroke();
}
function dashboard(){
 $('speed').textContent=Math.round(Math.abs(game.player.v)*3.6);
 $('wheel').querySelector('.wheel-disc svg').style.transform='rotate('+game.player.steer*59+'deg)';
 $('cue').textContent=game.t<until?message:'';
 const d=game.directions();
 if(d&&game.target){
   icon($('nav-icon').firstElementChild,({left:'turnL',right:'turnR'})[d.type]||d.type);
   $('action').textContent=game.mode==='boarding'?'上车中':game.mode==='alighting'?'下车中':game.mode==='pickup'?'接人':game.deadline?'赶渡船 '+Math.max(0,Math.ceil(game.deadline-game.rideTime))+'s':'送客';
   $('dest').textContent=game.target.name;$('metres').textContent=d.metres+' m';
 }
 const parking=d?.type==='park'&&['ride','pickup'].includes(game.mode);
 $('tip').textContent=parking?'对准金线，松油门停稳':game.t<initialTip?(touch?'左手转向　右手油门':'WASD / 方向键驾驶　空格刹车'):'';
 miniMap();
}
async function launch(){
 try{
  const view=await makeView($('ocean'),game);
  let last=performance.now(),acc=0,hudClock=0;
  const step=1/60;
  function frame(ms){
   const dt=Math.max(.001,Math.min(.24,(ms-last)/1000));last=ms;
   if(!document.hidden){acc+=dt;const input=driver();
    while(acc>=step){game.step(step,input);acc-=step}
    view.render(game,dt);audio.update(game,input.gas);hudClock+=dt;
    if(hudClock>.08){hudClock=0;if(game.mode!=='title')dashboard()}
    cameraFlash*=Math.exp(-dt*6);$('impact').style.opacity=cameraFlash>.02?String(cameraFlash):'0';
   }else acc=0;
   requestAnimationFrame(frame);
  }
  view.render(game,.016);sync();$('startText').textContent=game.career.trips?'接下一单':'接第一单';$('start').disabled=false;$('free').disabled=false;
  requestAnimationFrame(frame);
 }catch(error){console.error(error);$('startText').textContent='重新进港';$('start').disabled=false;$('start').onclick=()=>location.reload()}
}
launch();
