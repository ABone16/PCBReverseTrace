/* Stateless geometry: image pixels in; Canvas-compatible transforms out. */
(function (root) {
  "use strict";
  const finitePoint = p => p && Number.isFinite(p.x) && Number.isFinite(p.y);
  function requirePoint(p) {
    if (!finitePoint(p)) throw new Error("坐标无效");
  }
  const tangent = v => Number.isFinite(v) ? v : 0;
  function segment(p,q) {
    requirePoint(p); requirePoint(q);
    return [p, {x:p.x+tangent(p.dx), y:p.y+tangent(p.dy)},
      {x:q.x-tangent(q.dx), y:q.y-tangent(q.dy)}, q];
  }
  function trace(ctx,nodes,closed=true) {
    ctx.beginPath();
    if (!nodes.length) return;
    const first=nodes[0]; requirePoint(first);
    ctx.moveTo(first.x,first.y);
    const count=closed && nodes.length>1 ? nodes.length : nodes.length-1;
    for (let i=0;i<count;i++) {
      const [p,u,v,q]=segment(nodes[i],nodes[(i+1)%nodes.length]);
      if (u.x===p.x && u.y===p.y && v.x===q.x && v.y===q.y) ctx.lineTo(q.x,q.y);
      else ctx.bezierCurveTo(u.x,u.y,v.x,v.y,q.x,q.y);
    }
    if (closed) ctx.closePath();
  }
  function map(m,p) {
    return {x:m[0]*p.x+m[2]*p.y+m[4],y:m[1]*p.x+m[3]*p.y+m[5]};
  }
  function inverse(m) {
    if (!Array.isArray(m) || m.length!==6 || !m.every(Number.isFinite)) throw new Error("变换矩阵无效");
    const [a,b,c,d,e,f]=m, s=Math.max(Math.abs(a),Math.abs(b),Math.abs(c),Math.abs(d));
    const det=(a/s)*(d/s)-(b/s)*(c/s);
    if (!Number.isFinite(det) || Math.abs(det)<1e-12) throw new Error("变换不可逆");
    const inv=[(d/s)/det/s, -(b/s)/det/s, -(c/s)/det/s, (a/s)/det/s];
    inv.push(-inv[0]*e-inv[2]*f,-inv[1]*e-inv[3]*f);
    if (!inv.every(Number.isFinite)) throw new Error("变换超出精度范围");
    return inv;
  }
  function centered(points, ids) {
    const first=points[ids[0]], n=ids.length;
    let x=0,y=0;
    for (const i of ids) { x+=(points[i].x-first.x)/n; y+=(points[i].y-first.y)/n; }
    x+=first.x; y+=first.y;
    let scale=0;
    for (const i of ids) scale=Math.max(scale,Math.abs(points[i].x-x),Math.abs(points[i].y-y));
    if (!(scale>0) || !Number.isFinite(scale)) throw new Error("定位点重合或超出精度范围");
    return {x,y,scale};
  }
  function similarity(src,dst) {
    const x=src[1].x-src[0].x,y=src[1].y-src[0].y;
    const u=dst[1].x-dst[0].x,v=dst[1].y-dst[0].y;
    const s=Math.hypot(x,y);
    if (!(s>0) || !Number.isFinite(s) || !(Math.hypot(u,v)>0)) throw new Error("定位点重合或超出精度范围");
    const a=(u/s)*(x/s)+(v/s)*(y/s),b=(v/s)*(x/s)-(u/s)*(y/s);
    return [a,b,-b,a,dst[0].x-a*src[0].x+b*src[0].y,dst[0].y-b*src[0].x-a*src[0].y];
  }
  function leastSquares(src,dst,ids) {
    const s=centered(src,ids), t=centered(dst,ids);
    let xx=0,xy=0,yy=0,xu=0,yu=0,xv=0,yv=0;
    for (const i of ids) {
      const x=(src[i].x-s.x)/s.scale, y=(src[i].y-s.y)/s.scale;
      const u=(dst[i].x-t.x)/t.scale, v=(dst[i].y-t.y)/t.scale;
      xx+=x*x; xy+=x*y; yy+=y*y; xu+=x*u; yu+=y*u; xv+=x*v; yv+=y*v;
    }
    const det=xx*yy-xy*xy;
    if (det<=1e-10*(xx+yy)**2) throw new Error("定位点接近共线，请选择分散在板上的点");
    const k=t.scale/s.scale;
    const a=k*(yy*xu-xy*yu)/det, c=k*(xx*yu-xy*xu)/det;
    const b=k*(yy*xv-xy*yv)/det, d=k*(xx*yv-xy*xv)/det;
    const m=[a,b,c,d,t.x-a*s.x-c*s.y,t.y-b*s.x-d*s.y];
    inverse(m);
    return m;
  }
  function median(xs) {
    const s=[...xs].sort((a,b)=>a-b), i=s.length>>1;
    return s.length%2 ? s[i] : s[i-1]/2+s[i]/2;
  }
  function* candidateTriples(n) {
    if (n<=14) {
      for (let i=0;i<n-2;i++) for (let j=i+1;j<n-1;j++) for (let k=j+1;k<n;k++) yield [i,j,k];
      return;
    }
    // Deterministic, bounded trials keep interactive latency linear for long point lists.
    let z=0x9e3779b9;
    function index() { z^=z<<13; z^=z>>>17; z^=z<<5; return (z>>>0)%n; }
    for (let run=0;run<384;run++) {
      const i=index(), j=index(), k=index();
      if (i!==j && j!==k && k!==i) yield [i,j,k];
    }
  }
  function registrationError(m,p,q) {
    const h=map(m,p); return Math.hypot(h.x-q.x,h.y-q.y);
  }
  function fitAffine(src,dst) {
    if (!Array.isArray(src) || !Array.isArray(dst) || src.length!==dst.length || src.length<2) throw new Error("至少需要两组对应点");
    for (let i=0;i<src.length;i++) { requirePoint(src[i]); requirePoint(dst[i]); }
    if (src.length===2) { const m=similarity(src,dst); inverse(m); return m; }
    const all=src.map((_,i)=>i);
    if (src.length<=4) return leastSquares(src,dst,all);
    let best=null, bestScore=Infinity, bestTail=Infinity;
    for (const ids of candidateTriples(src.length)) {
      try {
        const m=leastSquares(src,dst,ids);
        const errors=src.map((p,i)=>registrationError(m,p,dst[i]));
        const score=median(errors);
        const tail=errors.slice().sort((a,b)=>a-b).slice(0,Math.ceil(src.length*.7)).reduce((a,b)=>a+b,0);
        // Median alone can tie when 3 seed locations coincide exactly with 3 of 5 targets.
        // Prefer additional agreement, without letting the largest residual dominate.
        const tolerance=1e-8+Math.min(score,bestScore)*.1;
        if (score<bestScore-tolerance || (Math.abs(score-bestScore)<=tolerance && tail<bestTail)) {
          best=errors; bestScore=score; bestTail=tail;
        }
      } catch (_) { /* Degenerate triples are not hypotheses. */ }
    }
    if (!best) return leastSquares(src,dst,all);
    const mad=median(best.map(e=>Math.abs(e-bestScore)));
    const extent=centered(dst,all).scale;
    const limit=Math.max(1e-7, extent*1e-6,bestScore*2.5,bestScore+3*1.4826*mad);
    const inliers=all.filter(i=>best[i]<=limit);
    if (inliers.length>=4 && inliers.length<all.length) {
      try { return leastSquares(src,dst,inliers); } catch (_) { /* Fall back to all points. */ }
    }
    return leastSquares(src,dst,all);
  }
  // Keep saved angles small without constraining which face is visible.
  function wrapAngle(value){
    const turn=2*Math.PI;
    return ((value+Math.PI)%turn+turn)%turn-Math.PI;
  }
  function stackProjection({width,height,count,index,yaw,pitch,spacing,viewWidth,viewHeight,zoom,pan}){
    const ca=Math.cos(yaw),sa=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch);
    const gap=height*.55*spacing*Math.min(1,5/Math.max(1,count-1));
    // Fit one envelope for the entire orbit. Fitting the current projection
    // would change camera magnification whenever the board is foreshortened.
    const diagonal=Math.hypot(width,height);
    const orbitHeight=Math.hypot(diagonal,gap*(count-1));
    const z=Math.max(.00001,Math.min(Math.max(1,viewWidth-62)/Math.max(1,diagonal),
      Math.max(1,viewHeight-62)/Math.max(1,orbitHeight)))*zoom*.96;
    const x=z*ca,y=z*sp*sa,u=-z*sa,v=z*sp*ca;
    const offset=(index-(count-1)/2)*gap;
    return [x,y,u,v,viewWidth/2+pan[0]-(x*width+u*height)/2,
      viewHeight/2+pan[1]-(y*width+v*height)/2-offset*z*cp];
  }
  function stackOrder(layers,pitch){return Math.sin(pitch)<0?layers.slice():layers.slice().reverse()}
  const compose=(a,b)=>[a[0]*b[0]+a[2]*b[1],a[1]*b[0]+a[3]*b[1],a[0]*b[2]+a[2]*b[3],a[1]*b[2]+a[3]*b[3],a[0]*b[4]+a[2]*b[5]+a[4],a[1]*b[4]+a[3]*b[5]+a[5]];
  const mirrored=m=>m[0]*m[3]-m[1]*m[2]<0;
  // Each edge maps original pixels from a to b. Walk both directions from an anchor.
  function alignmentGraph(links,anchor,base=[1,0,0,1,0,0]){
    const neighbors=new Map(),out=new Map([[anchor,base.slice()]]),queue=[anchor];
    function add(from,to,m){if(!neighbors.has(from))neighbors.set(from,[]);neighbors.get(from).push([to,m])}
    for(const {a,b,m} of links){add(b,a,m);add(a,b,inverse(m))}
    for(let i=0;i<queue.length;i++) for(const [id,m] of neighbors.get(queue[i])||[]){
      if(out.has(id))continue;
      const v=compose(out.get(queue[i]),m);inverse(v);
      if(v.some(n=>!Number.isFinite(n)||Math.abs(n)>1e8))throw new Error('Invalid composed alignment');
      out.set(id,v);queue.push(id);
    }
    return out;
  }
  function fitAlignment(pairs){
    if(!Array.isArray(pairs)||pairs.length<3)return null;
    try{
      const a=pairs.map(p=>p.a),b=pairs.map(p=>p.b),m=fitAffine(a,b);
      const span=centered(b,b.map((_,i)=>i)).scale;
      const errors=pairs.map(p=>registrationError(m,p.a,p.b));
      const error=median(errors),limit=Math.max(3,span*.035);
      if(error>limit||errors.filter(e=>e<=limit).length<Math.max(3,Math.ceil(pairs.length*.7)))return null;
      return {m,error,mirrored:mirrored(m)};
    }catch{return null}
  }
  // Harris points plus contrast-normalized circular intensity patches.
  // Circular shifts and reversals tolerate rotation and scan-side mirroring.
  const SIDES=12, RINGS=[3,6,10], MAX_POINTS=136;
  const rings=RINGS.flatMap(r=>Array.from({length:SIDES},(_,i)=>[Math.cos(i*2*Math.PI/SIDES)*r,Math.sin(i*2*Math.PI/SIDES)*r]));
  function features({width:w,height:h,data}){
    if(w<32||h<32||data.length!==4*w*h)return [];
    const g=new Float32Array(w*h),usable=new Uint8Array(w*h);
    for(let i=0;i<g.length;i++){const k=i*4;g[i]=.2126*data[k]+.7152*data[k+1]+.0722*data[k+2];usable[i]=data[k+3]>220}
    const x=new Float32Array(w*h),y=new Float32Array(w*h),response=new Float32Array(w*h);
    for(let j=1;j<h-1;j++)for(let i=1;i<w-1;i++){
      const k=j*w+i;if(usable[k]&&usable[k-1]&&usable[k+1]&&usable[k-w]&&usable[k+w]){x[k]=(g[k+1]-g[k-1])/2;y[k]=(g[k+w]-g[k-w])/2}
    }
    let peak=0;
    for(let j=12;j<h-12;j++)for(let i=12;i<w-12;i++){
      const k=j*w+i;if(!usable[k])continue;
      let xx=0,yy=0,xy=0;
      for(let v=-2;v<=2;v++)for(let u=-2;u<=2;u++){const z=k+v*w+u;xx+=x[z]**2;yy+=y[z]**2;xy+=x[z]*y[z]}
      const q=xx*yy-xy**2-.045*(xx+yy)**2;response[k]=q;if(q>peak)peak=q;
    }
    if(peak<1e4)return [];
    const candidates=[];
    for(let j=12;j<h-12;j++)for(let i=12;i<w-12;i++){
      const k=j*w+i,q=response[k];if(q>=peak*.005&&q>=response[k-1]&&q>=response[k+1]&&q>=response[k-w]&&q>=response[k+w])candidates.push({x:i,y:j,q});
    }
    candidates.sort((a,b)=>b.q-a.q);
    const out=[];
    for(const p of candidates){
      if(out.some(f=>(f.x-p.x)**2+(f.y-p.y)**2<49))continue;
      const samples=[];
      for(const [u,v] of rings){
        const fx=p.x+u,fy=p.y+v,i=Math.floor(fx),j=Math.floor(fy),k=j*w+i,dx=fx-i,dy=fy-j;
        if(!usable[k]||!usable[k+1]||!usable[k+w]||!usable[k+w+1])break;
        samples.push((1-dy)*((1-dx)*g[k]+dx*g[k+1])+dy*((1-dx)*g[k+w]+dx*g[k+w+1]));
      }
      if(samples.length!==rings.length)continue;
      const mean=samples.reduce((s,v)=>s+v,0)/samples.length;
      const norm=Math.sqrt(samples.reduce((s,v)=>s+(v-mean)**2,0));
      if(norm<34)continue;
      const desc=samples.map(v=>(v-mean)/norm);
      const pattern=RINGS.flatMap((_,k)=>desc.slice(k*SIDES,(k+1)*SIDES).sort((a,b)=>a-b));
      out.push({...p,desc,pattern});if(out.length>=MAX_POINTS)break;
    }
    return out;
  }
  function descriptorScore(a,b){
    let best=Infinity;
    for(const sign of [1,-1])for(let shift=0;shift<SIDES;shift++){
      let sum=0;
      for(let i=0;i<a.length&&sum<best;i++){
        const k=i-i%SIDES,j=(sign*(i%SIDES)+shift+SIDES)%SIDES;sum+=(a[i]-b[k+j])**2;
      }
      if(sum<best)best=sum;
    }
    return best;
  }
  function detectAlignment(source,target){
    const a=features(source),b=features(target);
    if(a.length<4||b.length<4)return null;
    const scores=a.map(p=>b.map(q=>{
      let lower=0;for(let i=0;i<p.pattern.length;i++)lower+=(p.pattern[i]-q.pattern[i])**2;
      return lower>.48?Infinity:descriptorScore(p.desc,q.desc);
    }));
    const best=row=>{
      let i=-1,d=Infinity,second=Infinity;
      row.forEach((v,j)=>{if(v<d){i=j;second=d;d=v}else if(v<second)second=v});
      return d<.48&&d<second*.83?i:-1;
    };
    const reverse=b.map((_,j)=>best(scores.map(row=>row[j])));
    const candidates=a.flatMap((p,i)=>{const j=best(scores[i]);return j>=0&&reverse[j]===i?[{a:p,b:b[j],score:scores[i][j]}]:[]}).sort((a,b)=>a.score-b.score).slice(0,60);
    if(candidates.length<4)return null;
    const src=candidates.map(p=>p.a),dst=candidates.map(p=>p.b),tol=3.5;
    function reasonable(m){
      const u=Math.hypot(m[0],m[1]),v=Math.hypot(m[2],m[3]),dot=Math.abs(m[0]*m[2]+m[1]*m[3])/(u*v);
      return u>.28&&u<3.6&&v>.28&&v<3.6&&Math.max(u,v)/Math.min(u,v)<1.55&&dot<.34;
    }
    let consensus=[],cost=Infinity;
    for(const ids of candidateTriples(candidates.length)){
      try{
        const m=leastSquares(src,dst,ids);if(!reasonable(m))continue;
        const hits=[];let e=0;
        candidates.forEach((p,i)=>{const n=registrationError(m,p.a,p.b);if(n<=tol){hits.push(i);e+=n}});
        if(hits.length>consensus.length||hits.length===consensus.length&&e<cost){consensus=hits;cost=e}
      }catch{}
    }
    const represent=(pts,frame)=>{
      const span=centered(pts,pts.map((_,i)=>i)).scale;
      return span>=Math.min(frame.width,frame.height)*.12;
    };
    if(consensus.length<Math.max(4,Math.ceil(candidates.length*.52)))return null;
    try{
      const sa=consensus.map(i=>src[i]),sb=consensus.map(i=>dst[i]);
      if(!represent(sa,source)||!represent(sb,target))return null;
      const m=leastSquares(src,dst,consensus);
      if(!reasonable(m)||median(consensus.map(i=>registrationError(m,src[i],dst[i])))>2.5)return null;
      return consensus.map(i=>({a:{x:src[i].x+.5,y:src[i].y+.5},b:{x:dst[i].x+.5,y:dst[i].y+.5}}));
    }catch{return null}
  }
  const Geo=Object.freeze({trace,segment,fitAffine,map,inverse,wrapAngle,stackProjection,stackOrder,compose,mirrored,alignmentGraph,fitAlignment,detectAlignment});
  root.Geo=Geo;
  if (typeof module==="object" && module.exports) module.exports=Geo;
})(globalThis);
