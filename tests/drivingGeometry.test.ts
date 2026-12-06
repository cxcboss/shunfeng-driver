import {describe,it,expect} from 'vitest';
import {boomFraction, fitsRoad, overlaps, playerSize, trafficSize} from '../src/game/DrivingGeometry';
import {createInitialSave,sanitizeSave} from '../src/core/saveSystem';

const car={x:67.5,z:0,heading:0,...playerSize('van')};
describe('3D driving boundaries',()=>{
  it('separates parallel lanes and catches end-on and perpendicular contact',()=>{
    const truck={...car,...trafficSize('truck')};
    expect(overlaps(car,{...truck,z:5.9})).toBe(true);
    expect(overlaps(car,{...truck,z:6.3})).toBe(false);
    expect(overlaps(car,{...truck,x:car.x+3.5})).toBe(false);
    expect(overlaps(car,{...truck,x:car.x+4.5,heading:Math.PI/2})).toBe(true);
  });
  it('keeps the whole vehicle on the deck and allows intersection turns',()=>{
    expect(fitsRoad({...car,x:-67.5+5.6})).toBe(true);
    expect(fitsRoad({...car,x:-67.5+6.5})).toBe(false);
    expect(fitsRoad({...car,x:67.5+5,z:67.5+5,heading:Math.PI/4})).toBe(true);
    expect(fitsRoad({...car,x:0,z:0})).toBe(false);
  });
  it('shortens the padded camera boom only for a solid in its path',()=>{
    const a={x:0,y:2,z:0}, b={x:0,y:4,z:8};
    const box={x:0,z:5,heading:0.4,halfWidth:1,halfLength:1,bottom:0,top:4};
    expect(boomFraction(a,b,box)).toBeGreaterThan(0.2);
    expect(boomFraction(a,b,box)).toBeLessThan(0.65);
    expect(boomFraction(a,b,{...box,x:7})).toBe(1);
    expect(boomFraction(a,b,{...box,top:0.8})).toBe(1);
  });
  it('migrates the old default once and remembers an explicit cockpit choice',()=>{
    expect(createInitialSave().cameraMode).toBe('chase');
    expect(sanitizeSave({version:1,money:841,cameraMode:'cockpit'})).toMatchObject({money:841,cameraMode:'chase'});
    expect(sanitizeSave({...createInitialSave(),cameraMode:'cockpit'})?.cameraMode).toBe('cockpit');
  });
});