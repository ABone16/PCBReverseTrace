"use strict";
const test=require("node:test"), assert=require("node:assert/strict");
const {fitAffine,map,inverse,trace,segment,wrapAngle,stackProjection,stackOrder}=require("./geometry.js");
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
