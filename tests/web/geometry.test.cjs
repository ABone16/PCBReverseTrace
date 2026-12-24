"use strict";
const test=require("node:test"), assert=require("node:assert/strict");
const {fitAffine,map,inverse,trace,segment,wrapAngle,stackProjection,stackOrder}=require("../../web/js/geometry.js");
const pt=(x,y)=>({x,y});
const near=(p,q,tolerance=1e-7)=>{ assert.ok(Math.hypot(p.x-q.x,p.y-q.y)<tolerance,JSON.stringify({p,q})); };
const grid=[pt(0,0),pt(20,0),pt(1,18),pt(24,19),pt(8,5),pt(4,12),pt(18,5),pt(10,16)];
test("two clicks recover translated, rotated and scaled placement",()=>{
  const s=[pt(12,34),pt(80,45)], m=[0,2,-2,0,73,20];
  const found=fitAffine(s,s.map(p=>map(m,p)));
  near(map(found,pt(4,7)),map(m,pt(4,7)));
});
test("normalized affine solves mirrored source with large offsets",()=>{
  const s=grid.map(p=>pt(1e9+p.x,1e9+p.y)), m=[-2,.3,.4,1.3,42,-91];
  const found=fitAffine(s,s.map(p=>map(m,p)));
  for (const p of s) {
    near(map(found,p),map(m,p),1e-5);
    near(map(inverse(found),map(found,p)),p,1e-5);
  }
});
test("overdetermined solve rejects one mismatched correspondence",()=>{
  const m=[1.2,.21,-.3,2.4,12,22], dst=grid.map(p=>map(m,p));
  dst[3]=pt(-200,10000);
  const found=fitAffine(grid,dst);
  for (const p of grid) near(map(found,p),map(m,p));
});
test("reject malformed, repeated, near-collinear and singular input",()=>{
  assert.throws(()=>fitAffine([pt(0,0),pt(0,0)],[pt(1,0),pt(0,0)]));
  assert.throws(()=>fitAffine([pt(0,0),pt(1,0),pt(2,1e-12)],[pt(0,0),pt(1,0),pt(0,1)]));
  assert.throws(()=>fitAffine(grid,[pt(3,4)]));
  assert.throws(()=>inverse([1,2,2,4,0,0]));
});
test("pen has explicit mirrored cubic handles and curved closing edge",()=>{
  const nodes=[{x:0,y:0,dx:5,dy:3},pt(10,0),pt(10,10)];
  const events=[], ctx=new Proxy({},{get:(_,m)=>(...args)=>events.push([m,...args])});
  const [,a,b]=segment(nodes[0],nodes[1]);
  assert.deepEqual(a,pt(5,3)); assert.deepEqual(b,pt(10,0));
  trace(ctx,nodes);
  assert.deepEqual(events,[["beginPath"],["moveTo",0,0],["bezierCurveTo",5,3,10,0,10,0],
    ["lineTo",10,10],["bezierCurveTo",10,10,-5,-3,0,0],["closePath"]]);
  events.length=0; trace(ctx,nodes,false);
  assert.equal(events.at(-1)[0],"lineTo");
});

test("full stack orbit stays centered and flips layer order on the underside",()=>{
 const opts={width:900,height:330,count:6,index:0,yaw:.41,spacing:.65,viewWidth:790,viewHeight:520,zoom:1,pan:[0,0]};
 const signs=[];
 for(const pitch of [-3,-1.7,-Math.PI/2,-.6,0,.6,Math.PI/2,1.8,3]){
  const m=stackProjection({...opts,pitch}), last=stackProjection({...opts,index:5,pitch});
  const det=m[0]*m[3]-m[1]*m[2];signs.push(Math.sign(det));
  for(const matrix of [m,last])for(const [x,y] of [[0,0],[900,0],[900,330],[0,330]]){
   const q=map(matrix,pt(x,y));assert.ok(q.x>=0&&q.x<=790&&q.y>=0&&q.y<=520,JSON.stringify({pitch,q}));
  }
  const a=map(m,pt(450,165)), b=map(last,pt(450,165));near(pt((a.x+b.x)/2,(a.y+b.y)/2),pt(395,260));
 }
 assert.deepEqual(signs,[-1,-1,-1,-1,0,1,1,1,1]);
 assert.deepEqual(stackOrder([1,2,3],-.8),[1,2,3]);
 assert.deepEqual(stackOrder([1,2,3],.8),[3,2,1]);
 assert.ok(Math.abs(wrapAngle(2*Math.PI*3+1.9)-1.9)<1e-10);
 assert.ok(Math.abs(wrapAngle(-2*Math.PI*3-1.9)+1.9)<1e-10);
});

test("3D rotation keeps camera magnification fixed; explicit zoom still works",()=>{
 const opts={width:1100,height:310,count:8,index:2,spacing:.71,viewWidth:900,viewHeight:610,zoom:1,pan:[0,0]};
 const scale=(yaw,pitch,zoom=1)=>{
  const m=stackProjection({...opts,yaw,pitch,zoom});
  return Math.hypot(m[0],m[2]);
 };
 const initial=scale(-.16,.33);
 for(let i=-12;i<=12;i++)for(let j=-12;j<=12;j++){
  assert.ok(Math.abs(scale(i*Math.PI/12,j*Math.PI/12)-initial)<1e-10);
 }
 assert.ok(Math.abs(scale(1,-2,1.8)-1.8*initial)<1e-10);
});

test('three non-collinear shared landmarks are required, and affine registration detects mirroring',()=>{
 const samples=[{x:14,y:22},{x:109,y:37},{x:40,y:111}];
 const ab=[-1,0,0,1,230,-8];
 const pairs=samples.map(p=>({a:p,b:Geo.map(ab,p)}));
 assert.equal(Geo.fitAlignment(pairs.slice(0,2)),null);
 assert.equal(Geo.fitAlignment(pairs).mirrored,true);
 assert.equal(Geo.fitAlignment([0,1,2].map(x=>({a:{x,y:x},b:{x,y:x}}))),null);
 for(const p of pairs)near(Geo.map(Geo.fitAlignment(pairs).m,p.a),p.b);
});
test('automatic correspondences recover a mirrored translated textured synthetic PCB and reject a blank image',()=>{
 const width=230,height=172;
 const frame=()=>({width,height,data:new Uint8ClampedArray(width*height*4)});
 const source=frame(),target=frame(),blank=frame();
 const set=(image,x,y,g)=>{if(x<0||y<0||x>=width||y>=height)return;const k=(y*width+x)*4;image.data.set([g,g,g,255],k)};
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){set(source,x,y,37);set(target,x,y,37);set(blank,x,y,37)}
 let seed=12343;const next=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return (seed>>>10)%n};
 for(let i=0;i<35;i++){
  const x=23+next(171),y=21+next(122),w=4+next(10),h=4+next(10),g=85+next(150);
  for(let j=0;j<h;j++)for(let k=0;k<w;k++)if(j<h-2||k<w-3)set(source,x+k,y+j,g);
 }
 for(let y=0;y<height;y++)for(let x=0;x<width;x++)set(target,width-x-1+3,y-4,source.data[(y*width+x)*4]);
 const hits=Geo.detectAlignment(source,target);
 assert.ok(hits?.length>=4);
 const solved=Geo.fitAlignment(hits);assert.ok(solved?.mirrored);
 const check=Geo.map(solved.m,{x:100,y:80});assert.ok(Math.hypot(check.x-133,check.y-76)<2);
 assert.equal(Geo.detectAlignment(source,blank),null);
});

test("horizontal orbit preserves its on-screen direction after a 180-degree vertical flip",()=>{
 const opts={width:900,height:330,count:6,index:2,spacing:.65,viewWidth:790,viewHeight:520,zoom:1,pan:[0,0]};
 const deltaAngle=(a,b)=>{
  const before=stackProjection({...opts,yaw:a[0],pitch:a[1]}),after=stackProjection({...opts,yaw:b[0],pitch:b[1]});
  return Math.sign(before[0]*after[1]-before[1]*after[0]);
 };
 for(const pitch of [.33,1.4,2.8]){
  const top=[.2,pitch],bottom=Geo.stackOrbitDrag(top,0,Math.PI*180);
  for(const dx of [-20,20]){
   assert.equal(deltaAngle(top,Geo.stackOrbitDrag(top,dx,0)),deltaAngle(bottom,Geo.stackOrbitDrag(bottom,dx,0)));
  }
 }
 let o=[.2,.01];
 for(let i=0;i<10;i++){
  const next=Geo.stackOrbitDrag(o,2,1);
  assert.ok(Math.abs(wrapAngle(next[0]-o[0]))<.02);
  o=next;
 }
 assert.ok(o[1]<0);
});

test("the first list layer is above the last at the initial 3D view",()=>{
 const opts={width:900,height:330,count:6,index:0,yaw:-.16,pitch:.33,spacing:.65,viewWidth:790,viewHeight:520,zoom:1,pan:[0,0]};
 const top=map(stackProjection(opts),pt(450,165)),bottom=map(stackProjection({...opts,index:5}),pt(450,165));
 assert.ok(top.y<bottom.y);
 assert.deepEqual(stackOrder([1,2,3],opts.pitch),[3,2,1]);
});
