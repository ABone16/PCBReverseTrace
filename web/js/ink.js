(function(root,factory){
 'use strict';
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;else root.Ink=api
})(globalThis,function(){
 'use strict';
 const LIMITS=Object.freeze({items:400,points:20000,stroke:2048,text:500});
 const EPS=1e-8,near=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)<EPS;
 const lerp=(a,b,t)=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});
 function axisInterval(p,d,lo,hi){
  if(Math.abs(d)<EPS)return p>=lo&&p<=hi?[0,1]:null;
  const a=(lo-p)/d,b=(hi-p)/d,l=Math.max(0,Math.min(a,b)),h=Math.min(1,Math.max(a,b));
  return l<=h?[l,h]:null
 }
 function intersect(a,b){if(!a||!b)return null;const l=Math.max(a[0],b[0]),h=Math.min(a[1],b[1]);return l<=h?[l,h]:null}
 function circleInterval(a,b,c,r){
  const x=a.x-c.x,y=a.y-c.y,dx=b.x-a.x,dy=b.y-a.y,A=dx*dx+dy*dy,C=x*x+y*y-r*r;
  if(A<EPS)return C<=0?[0,1]:null;
  const B=2*(x*dx+y*dy),disc=B*B-4*A*C;if(disc<0)return null;
  const l=Math.max(0,(-B-Math.sqrt(disc))/(2*A)),h=Math.min(1,(-B+Math.sqrt(disc))/(2*A));
  return l<=h?[l,h]:null
 }
 // Exact intervals where a segment intersects a swept round eraser (a capsule).
 function capsuleIntervals(a,b,c,d,r){
  const dx=d.x-c.x,dy=d.y-c.y,len=Math.hypot(dx,dy),parts=[circleInterval(a,b,c,r)];
  if(len>EPS){
   const u=dx/len,v=dy/len,x=a.x-c.x,y=a.y-c.y,sx=b.x-a.x,sy=b.y-a.y;
   parts.push(circleInterval(a,b,d,r),intersect(axisInterval(x*u+y*v,sx*u+sy*v,0,len),axisInterval(-x*v+y*u,-sx*v+sy*u,-r,r)))
  }
  const merged=[];for(const q of parts.filter(Boolean).sort((a,b)=>a[0]-b[0])){
   const last=merged.at(-1);if(last&&q[0]<=last[1]+EPS)last[1]=Math.max(last[1],q[1]);else merged.push(q)
  }
  return merged
 }
 function cutStroke(points,c,d,r){
  if(points.length===1)return capsuleIntervals(points[0],points[0],c,d,r).length?[]:[points];
  const pieces=[];let current=null,changed=false;
  const add=(a,b)=>{if(!current||!near(current.at(-1),a)){current=[a];pieces.push(current)}if(!near(current.at(-1),b))current.push(b)};
  for(let i=1;i<points.length;i++){
   const a=points[i-1],b=points[i],cuts=capsuleIntervals(a,b,c,d,r);
   if(!cuts.length){add(a,b);continue}
   changed=true;let start=0;
   for(const [lo,hi] of cuts){if(lo>start+EPS)add(lerp(a,b,start),lerp(a,b,lo));current=null;start=Math.max(start,hi)}
   if(start<1-EPS)add(lerp(a,b,start),b)
  }
  return changed?pieces:[points]
 }
 function segmentHitsBox(a,b,box,r=0){
  return !!intersect(axisInterval(a.x,b.x-a.x,box.x-r,box.x+box.w+r),axisInterval(a.y,b.y-a.y,box.y-r,box.y+box.h+r))
 }
 function fits(items){return items.length<=LIMITS.items&&items.reduce((n,i)=>n+(i.points?.length||0),0)<=LIMITS.points&&items.every(i=>!i.points||i.points.length<=LIMITS.stroke)}
 // Routes are intentional vector traces. Ordinary brush marks are not electrical connectivity.
 function segments(points){return points.length===1?[[points[0],points[0]]]:points.slice(1).map((p,i)=>[points[i],p])}
 function nearestRoute(items,p,tolerance,includeLegacy=false){
  let hit=null;
  items.forEach((item,index)=>{
   if(!item.route&&!(includeLegacy&&item.kind==='stroke'))return;
   for(const [a,b] of segments(item.points)){
    const dx=b.x-a.x,dy=b.y-a.y,d=dx*dx+dy*dy;
    const q=lerp(a,b,d>EPS?Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/d)):0);
    const distance=Math.hypot(p.x-q.x,p.y-q.y);
    if(distance<=tolerance+(includeLegacy?item.size/2:0)&&(!hit||distance<hit.distance))hit={index,point:q,distance}
   }
  });return hit
 }
 function routesTouch(a,b){
  if(!a.route||!b.route)return false;
  // Two same-layer copper-width traces touching or intersecting form a connection.
  const r=(a.size+b.size)/2;
  return segments(a.points).some(([x,y])=>segments(b.points).some(([u,v])=>{
   if(Math.max(x.x,y.x)+r<Math.min(u.x,v.x)||Math.max(u.x,v.x)+r<Math.min(x.x,y.x)||
      Math.max(x.y,y.y)+r<Math.min(u.y,v.y)||Math.max(u.y,v.y)+r<Math.min(x.y,y.y))return false;
   return capsuleIntervals(x,y,u,v,r).length>0
  }))
 }
 function component(items,index,eligible=()=>true){
  if(!items[index]?.route)return [];
  const seen=new Set([index]),queue=[index];
  for(let k=0;k<queue.length;k++)for(let j=0;j<items.length;j++)
   if(!seen.has(j)&&eligible(items[j])&&routesTouch(items[queue[k]],items[j])){seen.add(j);queue.push(j)}
  return queue
 }
 function selectionIndices(items,index,single=false){
  const item=items[index];if(!item||item.kind!=='stroke')return [];
  if(single||!item.route)return [index];
  const net=item.net||null;
  return component(items,index,i=>i.route&&(i.net||null)===net)
 }
 function assignNetwork(items,indices,net){
  const set=new Set(indices);return items.map((item,i)=>set.has(i)?{...item,net:net||null}:item)
 }
 function joinRoute(items,route){
  const all=[...items,route];return reconcileRoute(all,all.length-1)
 }
 function reconcileRoute(all,index){
  if(!all[index]?.route)return {items:all};
  const indices=component(all,index);
  const names=[...new Set(indices.map(i=>all[i].net).filter(Boolean))];
  if(names.length>1)return {conflict:names};
  const net=names[0]||null;
  return {items:assignNetwork(all,indices,net),net,indices}
 }
 return Object.freeze({LIMITS,cutStroke,segmentHitsBox,fits,nearestRoute,routesTouch,component,selectionIndices,assignNetwork,joinRoute,reconcileRoute})
});

