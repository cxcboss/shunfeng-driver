// Six small original screen-printed travel illustrations, painted into the collected tickets.
const inks={light:['#d9a169','#638e8b','#b65845'],music:['#dc9e82','#637b88','#855560'],ferry:['#e5b97a','#598c93','#aa6051'],
 park:['#c7c485','#628d75','#987854'],film:['#deb2a1','#717f9b','#a46673'],wheel:['#e7ad74','#718f86','#b5684e']};
export function drawPostcard(canvas,mark){
 const c=canvas.getContext('2d'),[sky,sea,ink]=inks[mark]||inks.light;
 c.save();c.setTransform(canvas.width/320,0,0,canvas.height/114,0,0);
 const paper='#f4deb0',deep='#34585a';
 const fill=(col,x,y,w,h)=>{c.fillStyle=col;c.fillRect(x,y,w,h)};
 const poly=(col,...p)=>{c.fillStyle=col;c.beginPath();p.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.closePath();c.fill()};
 const dot=(col,x,y,r)=>{c.fillStyle=col;c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill()};
 const line=(col,w,...points)=>{c.strokeStyle=col;c.lineWidth=w;c.beginPath();points.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.stroke()};
 fill(paper,0,0,320,114);fill(sky,5,5,310,104);dot('#f7d287',230,38,23);
 poly(sea,[5,70],[29,62],[47,62],[63,53],[106,52],[127,61],[156,67],[190,63],[228,67],[271,48],[292,53],[315,56],[315,109],[5,109]);
 fill(sea,5,73,310,36);
 for(let i=0;i<23;i++){const x=9+((i*71)%293),y=82+((i*19)%21);line('#c5d0ae',1.2,[x,y],[x+4+(i%7)*2,y]);}
 for(const [x,y] of [[28,33],[44,28],[265,22]])line(deep,1.4,[x-4,y-2],[x,y],[x+4,y-3]);
 if(mark==='light'){
  poly(deep,[42,89],[67,69],[89,69],[104,77],[147,82],[171,93],[153,97],[68,97]);
  poly(paper,[77,70],[84,21],[96,21],[104,74]);poly(ink,[79,56],[81,45],[100,46],[101,57]);poly(ink,[82,36],[83,28],[97,28],[98,37]);
  fill(deep,80,21,20,4);fill(ink,84,12,12,9);fill('#f8d580',86,13,8,6);poly(deep,[79,12],[90,5],[102,12]);fill(deep,89,63,4,8);
 }else if(mark==='music'){
  poly(deep,[32,87],[39,52],[131,52],[144,86]);fill(ink,33,86,112,12);
  dot(deep,84,56,37);for(const r of [31,27,23]){c.strokeStyle=sea;c.lineWidth=1;c.beginPath();c.arc(84,56,r,.35,4.6);c.stroke()}
  dot('#e9ac69',84,56,12);dot(deep,84,56,2.7);line(paper,3,[125,49],[118,69],[106,72]);
 }else if(mark==='ferry'){
  poly(deep,[30,71],[160,71],[146,88],[54,88]);fill(paper,52,51,78,19);fill(ink,64,43,59,9);
  for(const x of [62,74,86,98,110])fill(sea,x,55,6,6);
  fill(deep,72,30,10,13);fill(ink,72,28,10,5);fill(deep,96,32,10,12);fill(ink,96,30,10,5);
 }else if(mark==='park'){
  for(const [x,y,h] of [[41,84,42],[68,79,53],[102,82,66],[135,82,42],[157,78,32]]){
   fill(ink,x-2,y-9,4,12);for(let j=0;j<3;j++)poly(j%2?sea:deep,[x,y-h+j*h*.19],[x-h*.23+j,y-h*.49+j*h*.19],[x+h*.23-j,y-h*.49+j*h*.19]);
  }
 }else if(mark==='film'){
  fill(ink,42,39,95,46);fill(deep,39,45,100,22);fill(paper,52,36,23,6);dot(deep,93,56,22);dot(paper,93,56,16);dot(sea,93,56,12);dot(deep,93,56,7);dot(paper,96,53,2);fill(paper,47,48,11,7);
 }else{
  c.strokeStyle=ink;c.lineWidth=3;c.beginPath();c.arc(88,49,31,0,2*Math.PI);c.stroke();
  for(let i=0;i<10;i++){const a=i*Math.PI/5,x=88+31*Math.cos(a),y=49+31*Math.sin(a);line(paper,1,[88,49],[x,y]);fill(i%2?ink:deep,x-3,y,6,5);}
  line(deep,3.5,[72,89],[88,49],[105,89]);fill(deep,66,88,46,3);
 }
 c.strokeStyle=deep;c.lineWidth=1;c.strokeRect(5,5,310,104);
 for(let i=0;i<430;i++){const x=6+(i*181.33%307),y=6+(i*53.1%101);fill(i%2?'#f2deac42':'#36595b26',x,y,.7,.7)}
 c.restore();
}
