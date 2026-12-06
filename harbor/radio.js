export function radio(){
  let ctx,volume,motor,gain,filter;
  function wake(){
    try{
      if(!ctx){
        ctx=new (window.AudioContext||window.webkitAudioContext)();
        volume=ctx.createGain();volume.gain.value=.28;volume.connect(ctx.destination);
        motor=ctx.createOscillator();motor.type='sawtooth';filter=ctx.createBiquadFilter();filter.type='lowpass';filter.frequency.value=130;
        gain=ctx.createGain();gain.gain.value=0;motor.connect(filter).connect(gain).connect(volume);motor.start();
      }
      if(ctx.state==='suspended')ctx.resume().catch(()=>{});
    }catch{}
  }
  function note(f,t,d,type='sine',power=.19){
    if(!ctx)return;const a=ctx.createOscillator(),g=ctx.createGain();a.type=type;a.frequency.value=f;
    g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(power,t+.014);
    g.gain.exponentialRampToValueAtTime(.0001,t+d);a.connect(g).connect(volume);a.start(t);a.stop(t+d+.04);
    a.onended=()=>{a.disconnect();g.disconnect()};
  }
  function effect(event){
    if(!ctx)return;const t=ctx.currentTime;
    if(event==='horn'){note(311,t,.32,'triangle',.35);note(392,t,.35,'triangle',.26)}
    if(event==='accept'||event==='aboard'){[523,659].forEach((f,i)=>note(f,t+i*.095,.2,'sine'))}
    if(event==='boarding'||event==='alighting'){note(784,t,.21,'sine',.11);note(659,t+.13,.24,'sine',.10)}
    if(event==='result'){[523,659,784,1047].forEach((f,i)=>note(f,t+i*.11,.37,'triangle',.15))}
    if(event==='failed'){[349,294,220].forEach((f,i)=>note(f,t+i*.13,.28,'triangle',.11))}
    if(event==='bump'){note(65,t,.16,'sawtooth',.33);note(103,t,.11,'triangle',.18)}
    if(event==='gear')note(180,t,.07,'triangle',.11);
  }
  function update(game,gas){
    if(!ctx)return;const t=ctx.currentTime,v=Math.abs(game.player.v),active=['free','pickup','ride','boarding','alighting'].includes(game.mode)&&!game.paused;
    volume.gain.setTargetAtTime(game.career.muted?0:.28,t,.05);
    motor.frequency.setTargetAtTime(30+v*2.15+(gas?11:0),t,.13);
    gain.gain.setTargetAtTime(active?.038+(gas?.034:0):0,t,.13);filter.frequency.setTargetAtTime(110+v*6,t,.14);
  }
  return {wake,effect,update};
}
