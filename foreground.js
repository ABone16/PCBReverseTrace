(function(root,factory){
  'use strict';
  const api=factory();
  if(typeof module==='object'&&module.exports) module.exports=api;
  else root.Foreground=api;
})(globalThis,function(){
  'use strict';
  const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
  const percentile=(a,p)=>a.sort((x,y)=>x-y)[Math.min(a.length-1,Math.floor(p*a.length))];
  const dist2=(d,i,r,g,b)=>(d[i]-r)**2+(d[i+1]-g)**2+(d[i+2]-b)**2;
  function rasterMask(d,w,h){
    const samples=[];
    for(let x=0;x<w;x++)samples.push(x*4,((h-1)*w+x)*4);
    for(let y=1;y<h-1;y++)samples.push(y*w*4,(y*w+w-1)*4);
    const clear=samples.filter(i=>d[i+3]<32).length/samples.length;
    const flags=new Uint8Array(w*h);
    if(clear>=.93){
      for(let p=0;p<flags.length;p++)flags[p]=d[p*4+3]>=112;
      return {flags,source:'alpha',agreement:clear};
    }
    // This mode assumes that the visible image perimeter mostly depicts the
    // same presentation surface. Mixed, cluttered borders are not inferred.
    if(clear>.06)return null;
    const r=percentile(samples.map(i=>d[i]),.5),g=percentile(samples.map(i=>d[i+1]),.5),b=percentile(samples.map(i=>d[i+2]),.5);
    const variation=percentile(samples.map(i=>Math.sqrt(dist2(d,i,r,g,b))),.9);
    if(variation>33)return null;
    const threshold=clamp(variation*2.4+12,24,64);
    const pass=samples.filter(i=>dist2(d,i,r,g,b)<=threshold**2).length/samples.length;
    if(pass<.93)return null;
    for(let p=0;p<flags.length;p++)flags[p]=d[p*4+3]>=112&&dist2(d,p*4,r,g,b)>threshold**2;
    return {flags,source:'border',agreement:pass};
  }
  function component(flags,w,h){
    const queue=new Uint32Array(w*h);
    // Assign labels in one pass. This lets us choose the component without
    // copying every transient blob into an array.
    const labels=new Uint32Array(w*h);
    let tag=0,big=null,second=0;
    const push=q=>{if(flags[q]&&!labels[q]){labels[q]=tag;queue[tail++]=q}};
    let tail=0;
    for(let p=0;p<flags.length;p++){
      if(!flags[p]||labels[p])continue;
      tag++;tail=0;push(p);
      let minX=w,maxX=-1,minY=h,maxY=-1;
      for(let k=0;k<tail;k++){
        const q=queue[k],y=Math.floor(q/w),x=q-y*w;
        minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);
        if(x>0)push(q-1);
        if(x+1<w)push(q+1);
        if(y>0)push(q-w);
        if(y+1<h)push(q+w);
      }
      if(!big||tail>big.count){if(big)second=big.count;big={tag,count:tail,minX,minY,maxX,maxY}}
      else second=Math.max(second,tail);
    }
    if(!big||big.count<Math.max(70,w*h*.012)||big.count>w*h*.90||second>big.count*.42)return null;
    // A clipped board cannot be assigned a reliable closed outer contour.
    if(big.minX===0||big.minY===0||big.maxX===w-1||big.maxY===h-1)return null;
    const box=(big.maxX-big.minX+1)*(big.maxY-big.minY+1);
    if(big.count/box<.12||Math.min(big.maxX-big.minX,big.maxY-big.minY)<5)return null;
    return {big,labels,second};
  }
  function signedArea(points){
    let area=0;
    for(let i=0;i<points.length;i++){
      const a=points[i],b=points[(i+1)%points.length];
      area+=a.x*b.y-b.x*a.y;
    }
    return area/2;
  }
  function borderPath(obj,w,h){
    const {labels,big}=obj,n=w+1,edges=new Uint8Array(n*(h+1));
    const solid=q=>labels[q]===big.tag;
    for(let y=big.minY;y<=big.maxY;y++)for(let x=big.minX;x<=big.maxX;x++){
      const p=y*w+x,e=y*n+x;
      if(!solid(p))continue;
      if(!solid(p-w))edges[e]|=1;            // top: east
      if(!solid(p+1))edges[e+1]|=2;          // right: south
      if(!solid(p+w))edges[e+n+1]|=4;        // bottom: west
      if(!solid(p-1))edges[e+n]|=8;          // left: north
    }
    const delta=[1,n,-1,-n];
    let outer=null,outerArea=0;
    for(let p=0;p<edges.length;p++)while(edges[p]){
      let at=p,dir=31-Math.clz32(edges[p]&-edges[p]),path=[];
      for(let guard=0;guard<=4*big.count;guard++){
        const y=Math.floor(at/n);
        path.push({x:at-y*n,y});
        edges[at]&=~(1<<dir);
        at+=delta[dir];
        if(at===p)break;
        const choices=edges[at];
        if(!choices){path=null;break}
        // The board is on the right of every directed edge. Rightmost
        // continuation keeps diagonally touching outlines distinct.
        dir=[(dir+1)&3,dir,(dir+3)&3,(dir+2)&3].find(q=>choices&(1<<q));
      }
      if(path&&at===p&&path.length>3){
        const area=signedArea(path);
        if(area>outerArea){outer=path;outerArea=area}
      }
    }
    return outerArea>=big.count*.88?outer:null;
  }
  function arc(points,eps){
    if(points.length<=2)return points;
    const keep=new Uint8Array(points.length),stack=[[0,points.length-1]];
    keep[0]=keep[points.length-1]=1;
    while(stack.length){
      const [from,to]=stack.pop(),a=points[from],b=points[to],dx=b.x-a.x,dy=b.y-a.y,den=dx*dx+dy*dy;
      let best=eps*eps,idx=-1;
      for(let i=from+1;i<to;i++){
        const p=points[i],u=den?clamp(((p.x-a.x)*dx+(p.y-a.y)*dy)/den,0,1):0;
        const d=(p.x-a.x-dx*u)**2+(p.y-a.y-dy*u)**2;
        if(d>best){best=d;idx=i}
      }
      if(idx!==-1){keep[idx]=1;stack.push([from,idx],[idx,to])}
    }
    return points.filter((_,i)=>keep[i]);
  }
  function simplify(path){
    let opposite=1,best=0;
    for(let i=1;i<path.length;i++){
      const d=(path[i].x-path[0].x)**2+(path[i].y-path[0].y)**2;
      if(d>best){best=d;opposite=i}
    }
    for(const tol of [.85,1.2,1.8,2.7,4.2]){
      const nodes=arc(path.slice(0,opposite+1),tol).slice(0,-1).concat(arc(path.slice(opposite).concat(path[0]),tol).slice(0,-1));
      if(nodes.length>=3&&nodes.length<=440&&signedArea(nodes)>0)return nodes;
    }
    return null;
  }
  function suggest(image){
    const {width:w,height:h,data}=image||{};
    if(!Number.isInteger(w)||!Number.isInteger(h)||w<16||h<16||w*h>700000||data?.length!==4*w*h)return null;
    const mask=rasterMask(data,w,h);
    if(!mask)return null;
    const picked=component(mask.flags,w,h);
    if(!picked)return null;
    const path=borderPath(picked,w,h);
    if(!path)return null;
    const shape=simplify(path);
    if(!shape)return null;
    return {nodes:shape.map(p=>({...p,dx:0,dy:0})),source:mask.source,
      confidence:Math.min(mask.agreement,1-picked.second/picked.big.count)};
  }
  return {suggest};
});
