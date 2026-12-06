import {describe,it,expect} from 'vitest';
import {HarborGame} from '../harbor/game.js';
import {stops,station,routeTo,atDistance,spawn,fitsStreet,intersects,streetY} from '../harbor/town.js';
const idle={steer:0,gas:false,brake:false};
describe('晴汐港的新路网与车体',()=>{
  it('从所有站点按行驶方向出发，到站点的合法车道；同站也有有限坐标',()=>{
    for(const a of stops)for(const b of stops){
      const p={...a,yaw:Math.atan2(-a.dx,-a.dz)},r=routeTo(p,b);
      expect(r.points.every(q=>Number.isFinite(q.x+q.z+q.s))).toBe(true);
      const end=atDistance(r,r.length);expect(Math.hypot(end.x-b.x,end.z-b.z)).toBeLessThan(.12);
      if(a!==b){
        const q=atDistance(r,3.5);expect((q.x-p.x)*a.dx+(q.z-p.z)*a.dz).toBeGreaterThan(2.5);
        for(let s=1;s<r.length-1;s+=2.1){
          const here=atDistance(r,s),after=atDistance(r,s+.33);
          expect(fitsStreet({...here,yaw:Math.atan2(here.x-after.x,here.z-after.z)})).toBe(true);
        }
      }
    }
  });
  it('桥面连续，建筑、路缘及转向车尾均按车体边界接触',()=>{
    expect(streetY(27,0)).toBeGreaterThan(1.4);expect(streetY(27,20)).toBe(0);
    for(let x=11;x<=41;x+=.2)expect(Math.abs(streetY(x+.2,0)-streetY(x,0))).toBeLessThan(.05);
    expect(fitsStreet(spawn)).toBe(true);expect(fitsStreet({x:12,z:24,yaw:0})).toBe(false);
    expect(fitsStreet({x:4.67,z:24,yaw:0})).toBe(true);expect(fitsStreet({x:4.67,z:24,yaw:.65})).toBe(false);
  });
  it('繁忙街口的车辆保持车道并给其他车体留出空间',()=>{
    const g=new HarborGame();g.roam();
    for(let i=0;i<3800;i++){g.step(1/60,idle);
      if(i%15===0)g.traffic.forEach((n,j)=>{
        expect(fitsStreet(n,n.w,n.l)).toBe(true);expect(intersects(n,g.player)).toBe(false);
        expect(g.traffic.slice(j+1).some(other=>intersects(n,other))).toBe(false);
      });
    }
  });
});
describe('出车、停靠与下一单',()=>{
  it('首次出车可以靠边接人，停错一侧或尚未停稳时继续驾驶',()=>{
    const g=new HarborGame();g.start();Object.assign(g.player,{x:-2.74,z:24});
    for(let i=0;i<130;i++)g.step(1/60,idle);expect(g.mode).toBe('pickup');
    Object.assign(g.player,{x:3.75,z:24,v:3});for(let i=0;i<8;i++)g.step(1/60,idle);
    expect(g.mode).toBe('pickup');g.player.v=0;
    for(let i=0;i<150;i++)g.step(1/60,idle);expect(g.mode).toBe('ride');expect(g.target.id).toBe('light');
    const stop=station('light');Object.assign(g.player,{x:stop.x,z:stop.z,yaw:-Math.PI/2});
    for(let i=0;i<150;i++)g.step(1/60,idle);expect(g.mode).toBe('result');
    expect(g.career.stamps).toEqual(['light']);expect(g.career.trips).toBe(1);
    g.order();expect(g.ride.from).toBe('film');
  });
  it('碰撞冷却、倒车和重试保持一致，暂停期间停车',()=>{
    const g=new HarborGame();g.start();g.collide('curb',6);g.collide('curb',6);expect(g.hearts).toBe(2);
    g.player.v=4;g.changeGear();expect(g.player.gear).toBe(1);g.player.v=0;g.changeGear();g.step(1/60,{gas:true});expect(g.player.v).toBeLessThan(0);
    g.togglePause();const z=g.player.z;for(let i=0;i<30;i++)g.step(1/60,{gas:true});expect(g.player.z).toBe(z);
    g.togglePause();for(let i=0;i<2;i++){g.contact='';g.cooldown=0;g.collide('curb',6)}
    expect(g.mode).toBe('failed');g.retry();expect(g.mode).toBe('pickup');expect(g.hearts).toBe(3);expect(fitsStreet(g.player)).toBe(true);
  });
});
