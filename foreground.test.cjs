'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{suggest}=require('./foreground.js');
function raster(w,h,f){const data=new Uint8ClampedArray(w*h*4);for(let y=0;y<h;y++)for(let x=0;x<w;x++)data.set(f(x,y),4*(y*w+x));return {data,width:w,height:h}}
const BOARD=[27,113,72,255],BG=[218,210,205,255];
const range=(x,a,b)=>x>=a&&x<b;
function inside(nodes,x,y){
  let hit=false;
  for(let i=0,j=nodes.length-1;i<nodes.length;j=i++){
    const p=nodes[i],q=nodes[j];
    if((p.y>y)!==(q.y>y)&&x<(q.x-p.x)*(y-p.y)/(q.y-p.y)+p.x)hit=!hit;
  }
  return hit;
}
test('rectangle on slightly varying background keeps board and excludes surrounding surface',()=>{
  const img=raster(227,132,(x,y)=>range(x,30,190)&&range(y,31,100)?BOARD:[211+(x%13),203+(y%9),192,255]);
  const out=suggest(img);
  assert.equal(out.source,'border');
  assert.ok(inside(out.nodes,100,80));assert.ok(!inside(out.nodes,29,80));
  assert.ok(out.nodes.length>=4&&out.nodes.length<=12);
});
test('concave L shaped board conserves its notch rather than using a convex hull',()=>{
  const l=(x,y)=>range(x,20,89)&&range(y,23,140)&&(x<48||y>=108);
  const out=suggest(raster(188,166,(x,y)=>l(x,y)?BOARD:BG));
  assert.ok(inside(out.nodes,29,70));assert.ok(inside(out.nodes,68,126));assert.ok(!inside(out.nodes,68,70));
  assert.ok(out.nodes.length>=6);
});
test('transparent photo respects non-rectangular alpha contour',()=>{
  const out=suggest(raster(191,181,(x,y)=>Math.hypot(x-54,y-107)<37?[169,108,17,255]:[17,7,34,0]));
  assert.equal(out.source,'alpha');assert.ok(inside(out.nodes,54,107));assert.ok(!inside(out.nodes,99,107));
  assert.ok(out.nodes.length>6);
});
test('rejects blank, edge-clipped and similarly plausible separated subjects',()=>{
  assert.equal(suggest(raster(160,120,()=>BG)),null);
  assert.equal(suggest(raster(160,120,(x,y)=>x<62&&range(y,25,91)?BOARD:BG)),null);
  assert.equal(suggest(raster(190,120,(x,y)=>range(y,22,95)&&(range(x,22,76)||range(x,102,157))?BOARD:BG)),null);
});
test('rejects unsupported dimensions and a visually inconsistent surrounding border',()=>{
  assert.equal(suggest(raster(5,5,()=>BG)),null);
  assert.equal(suggest(raster(160,120,(x,y)=>x<80?[226,220,18,255]:[74,62,197,255])),null);
});
