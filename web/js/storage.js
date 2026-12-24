(function (root, factory) {
  'use strict';
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Store = api;
})(globalThis, function (root) {
  'use strict';
  const MiB = 1024 * 1024, HEADER = 12;
  const LIMITS = Object.freeze({layers:64,imageBytes:32*MiB,totalBytes:384*MiB,manifestBytes:4*MiB,dimension:16000,pixels:64e6,nodes:4096,events:2048});
  const MIME = new Set(['image/png','image/jpeg','image/webp','image/bmp','image/avif','image/gif']);
  const MAGIC = [82,84,80,82,79,74,49,0]; // RTPROJ1 + NUL; uint32 LE manifest bytes follow
  const badKey = key => key === '__proto__' || key === 'constructor' || key === 'prototype';
  const own = (o,k) => Object.prototype.hasOwnProperty.call(o,k);
  const plain = o => typeof o === 'object' && o !== null && (Object.getPrototypeOf(o) === Object.prototype || Object.getPrototypeOf(o) === null);
  const identifier = v => typeof v === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(v);
  const nameOK = v => typeof v === 'string' && v.trim().length > 0 && v.length <= 512;
  const finite = v => typeof v === 'number' && Number.isFinite(v);
  const bounded = (v, lim) => finite(v) && Math.abs(v) <= lim;
  const isImageType = type => MIME.has(type);
  const stamp = v => finite(v) && Math.abs(v) <= 8.64e15 ? v : typeof v === 'string' && v.length <= 40 ? Date.parse(v) : NaN;
  const ensure = (truth, message) => { if (!truth) throw new Error(message); };
  function validateJSON(value, depth = 0, budget = {remaining:250000}) {
    ensure(depth <= 16 && --budget.remaining >= 0,'会话数据过于复杂');
    if (value === null || typeof value === 'boolean' || finite(value)) return;
    if (typeof value === 'string') { ensure(value.length <= 1048576,'会话文本太长'); return; }
    if (Array.isArray(value)) { for (const item of value) validateJSON(item,depth+1,budget); return; }
    ensure(plain(value),'会话字段必须是可序列化的数据');
    for (const [k,v] of Object.entries(value)) {
      ensure(!badKey(k) && k.length <= 128,'会话字段无效');
      validateJSON(v,depth+1,budget);
    }
  }
  function validateInk(ink){
      const validNet=n=>typeof n==='string'&&n.length>0&&n.length<=64&&n===n.trim()&&!/[\u0000-\u001f\u007f]/.test(n);
      const point=p=>plain(p)&&finite(p.x)&&finite(p.y);
      ensure(plain(ink)&&Array.isArray(ink.frame)&&ink.frame.length===6&&ink.frame.every(finite)&&
        Number.isFinite(ink.frame[0]*ink.frame[3]-ink.frame[1]*ink.frame[2])&&ink.frame[0]*ink.frame[3]-ink.frame[1]*ink.frame[2]!==0&&
        (ink.nets===undefined||Array.isArray(ink.nets)&&ink.nets.length<=128&&ink.nets.every(validNet)&&new Set(ink.nets).size===ink.nets.length)&&
        Array.isArray(ink.items)&&ink.items.length<=400&&ink.items.reduce((n,item)=>n+(Array.isArray(item?.points)?item.points.length:0),0)<=20000&&
        ink.items.every(i=>plain(i)&&typeof i.color==='string'&&/^#[0-9a-f]{6}$/i.test(i.color)&&finite(i.size)&&i.size>0&&i.size<=100&&
          (i.route===undefined||i.route===true&&i.kind==='stroke')&&(i.net==null||i.route===true&&validNet(i.net)&&(ink.nets||[]).includes(i.net))&&
          (i.kind==='stroke'&&Array.isArray(i.points)&&i.points.length>0&&i.points.length<=2048&&i.points.every(point)||
           i.kind==='text'&&point(i.at)&&typeof i.text==='string'&&i.text.trim().length>0&&i.text.length<=500)),'注释数据无效');
    }
  function validateMetadata(project) {
    validateJSON(project);
    ensure(plain(project) && identifier(project.id) && nameOK(project.name) && finite(stamp(project.updated)),'会话名称、编号或日期无效');
    ensure(Array.isArray(project.layers) && project.layers.length <= LIMITS.layers,'图层数量超限');
    ensure(Array.isArray(project.events) && project.events.length <= LIMITS.events,'会话记录过长');
    project.events.forEach(e => ensure(plain(e) && finite(stamp(e.at)) && typeof e.label === 'string' && e.label.length <= 2048,'会话记录无效'));
    const ids = new Set();
    for (const l of project.layers) {
      ensure(plain(l) && identifier(l.id) && !ids.has(l.id) && nameOK(l.name),'图层编号或名称无效');
      ids.add(l.id);
      ensure([l.width,l.height].every(v => Number.isInteger(v) && v > 0 && v <= LIMITS.dimension) && l.width*l.height <= LIMITS.pixels,'图层尺寸超限');
      ensure(Array.isArray(l.nodes) && l.nodes.length <= LIMITS.nodes &&
        l.nodes.every(n => plain(n) && ['x','y','dx','dy'].every(k=>bounded(n[k],1e6))) &&
        typeof l.closed === 'boolean' && (!l.closed || l.nodes.length >= 3),'钢笔轮廓无效');
      ensure(Array.isArray(l.matrix) && l.matrix.length === 6 && l.matrix.every(v=>bounded(v,1e8)),'图层定位无效');
      ensure(typeof l.visible === 'boolean' && finite(l.opacity) && l.opacity >= 0 && l.opacity <= 1,'图层显示设置无效');
      if(l.alignPoints!==undefined)ensure(Array.isArray(l.alignPoints)&&l.alignPoints.length<=64&&l.alignPoints.every(q=>q===null||plain(q)&&bounded(q.x,1e6)&&bounded(q.y,1e6)),'基准点数据无效');
      ensure(l.flip === undefined || typeof l.flip === 'boolean','图层镜像设置无效');
      if(l.alignMirror!==undefined)ensure(Array.isArray(l.alignMirror)&&l.alignMirror.length===2&&l.alignMirror.every(x=>typeof x==='boolean'),'图层镜像设置无效');
      if(l.alignViewMatrix!==undefined)ensure(Array.isArray(l.alignViewMatrix)&&l.alignViewMatrix.length===6&&l.alignViewMatrix.every(v=>bounded(v,1e8))&&Math.abs(l.alignViewMatrix[0]*l.alignViewMatrix[3]-l.alignViewMatrix[1]*l.alignViewMatrix[2])>1e-8,'图层镜像设置无效');
      if(l.ink!==undefined)validateInk(l.ink);
    }
    if(project.alignLinks!=null){
      const keys=new Set();
      ensure(Array.isArray(project.alignLinks)&&project.alignLinks.length<=128,'配准关系无效');
      for(const e of project.alignLinks){
        ensure(plain(e)&&ids.has(e.a)&&ids.has(e.b)&&e.a!==e.b,'配准关系无效');
        const key=[e.a,e.b].sort().join(':');
        ensure(!keys.has(key),'配准关系无效');keys.add(key);
        ensure(Array.isArray(e.m)&&e.m.length===6&&e.m.every(v=>bounded(v,1e8)),'配准关系无效');
        const k=Math.max(...e.m.slice(0,4).map(Math.abs));
        ensure(k>0&&Math.abs(e.m[0]/k*(e.m[3]/k)-e.m[1]/k*(e.m[2]/k))>=1e-12,'配准关系无效');
        ensure(Array.isArray(e.points)&&e.points.length>=3&&e.points.length<=64&&e.points.every(p=>plain(p)&&[p.a,p.b].every(v=>plain(v)&&bounded(v.x,1e6)&&bounded(v.y,1e6))),'配准关系无效');
      }
    }
    if(project.ruler!==undefined){
      const r=project.ruler, point=p=>plain(p)&&finite(p.x)&&finite(p.y);
      ensure(plain(r)&&finite(r.scale)&&r.scale>0&&Array.isArray(r.frame)&&r.frame.length===6&&r.frame.every(finite)&&
        Number.isFinite(r.frame[0]*r.frame[3]-r.frame[1]*r.frame[2])&&r.frame[0]*r.frame[3]-r.frame[1]*r.frame[2]!==0&&
        Array.isArray(r.lines)&&r.lines.length<=500&&r.lines.every(l=>plain(l)&&(l.visible===undefined||typeof l.visible==='boolean')&&point(l.a)&&point(l.b)&&
        Number.isFinite(Math.hypot(l.b.x-l.a.x,l.b.y-l.a.y)*r.scale)&&Math.hypot(l.b.x-l.a.x,l.b.y-l.a.y)>0),'测量数据无效');
    }
    if(project.ink!==undefined)validateInk(project.ink);
    if(project.globalLayer!==undefined){
      const g=project.globalLayer;
      ensure(plain(g)&&identifier(g.id)&&!ids.has(g.id)&&typeof g.visible==='boolean'&&finite(g.opacity)&&g.opacity>=0&&g.opacity<=1,'Invalid global drawing layer');
      if(g.ink!==undefined)validateInk(g.ink);
    }
    for (const key of ['active','reference']) {
      if (own(project,key) && project[key] !== null && project[key] !== '') ensure(ids.has(project[key]),'所引用图层不存在');
    }
  }
  function split(session) {
    ensure(plain(session) && Array.isArray(session.layers) && session.layers.length <= LIMITS.layers, '会话或图层数量无效');
    const images = [], layers = [];
    let total = 0;
    for (const layer of session.layers) {
      ensure(plain(layer),'图层无效');
      const {blob,...meta} = layer;
      ensure(blob instanceof Blob && isImageType(blob.type) && blob.size > 0 && blob.size <= LIMITS.imageBytes,'图片格式不支持或单张超过 32 MB');
      total += blob.size;
      ensure(total <= LIMITS.totalBytes,'会话原图合计超过 384 MB');
      images.push(blob);
      layers.push(meta);
    }
    const project = {...session,layers};
    validateMetadata(project);
    return {project, images};
  }
  async function pack(session) {
    const {project,images} = split(session);
    const manifest = new TextEncoder().encode(JSON.stringify({version:1,project,images:images.map(b=>({type:b.type,size:b.size}))}));
    ensure(manifest.length <= LIMITS.manifestBytes,'会话索引超过 4 MB');
    const header = new Uint8Array(HEADER);
    header.set(MAGIC);
    new DataView(header.buffer).setUint32(8,manifest.length,true);
    return new Blob([header,manifest,...images],{type:'application/octet-stream'});
  }
  async function unpack(file) {
    ensure(file instanceof Blob && file.size >= HEADER && file.size <= HEADER+LIMITS.manifestBytes+LIMITS.totalBytes,'会话文件大小无效');
    const header = await file.slice(0,HEADER).arrayBuffer();
    ensure(MAGIC.every((x,i)=>new Uint8Array(header)[i] === x),'不是支持的 ReverseTrace 会话文件');
    const mlen = new DataView(header).getUint32(8,true);
    ensure(mlen > 0 && mlen <= LIMITS.manifestBytes && HEADER+mlen <= file.size,'会话文件索引损坏');
    let manifest;
    try { manifest = JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await file.slice(HEADER,HEADER+mlen).arrayBuffer())); }
    catch { throw new Error('会话文件索引损坏'); }
    ensure(plain(manifest) && manifest.version === 1 && plain(manifest.project),'不支持的会话版本');
    const {project,images} = manifest;
    validateMetadata(project);
    ensure(Array.isArray(images) && images.length === project.layers.length,'会话文件缺少图片');
    let pos = HEADER+mlen;
    const layers = project.layers.map((layer,i)=>{
      const desc = images[i];
      ensure(plain(desc) && isImageType(desc.type) && Number.isInteger(desc.size) && desc.size > 0 && desc.size <= LIMITS.imageBytes,'图片文件索引损坏');
      const end = pos+desc.size;
      ensure(end <= file.size && end-HEADER-mlen <= LIMITS.totalBytes,'会话图片已截断或超过限制');
      const blob = file.slice(pos,end,desc.type);
      pos = end;
      return {...layer,blob};
    });
    ensure(pos === file.size,'会话文件有多余数据');
    return {...project,id:root.crypto.randomUUID(),updated:Date.now(),layers};
  }
  let opening;
  function db() {
    if (opening) return opening;
    opening = new Promise((resolve,reject)=>{
      const req = root.indexedDB.open('ReverseTraceNext',1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore('sessions',{keyPath:'id'});
        req.result.createObjectStore('summaries',{keyPath:'id'});
      };
      req.onerror = () => reject(req.error);
      req.onblocked = () => reject(new Error('请关闭旧版 ReverseTrace 标签页后重试'));
      req.onsuccess = () => {
        const conn = req.result;
        conn.onversionchange = () => { conn.close(); opening = null; };
        resolve(conn);
      };
    }).catch(error => { opening = null; throw error; });
    return opening;
  }
  async function tx(stores, mode, setup) {
    const conn = await db();
    return new Promise((resolve,reject)=>{
      const transaction = conn.transaction(stores,mode);
      let req;
      transaction.oncomplete = () => resolve(req?.result);
      transaction.onabort = () => reject(transaction.error ?? new Error('本地数据库事务取消'));
      try { req = setup(transaction); }
      catch (error) { transaction.abort(); reject(error); }
    });
  }
  async function list() {
    return (await tx(['summaries'],'readonly',t=>t.objectStore('summaries').getAll())).sort((a,b)=>stamp(b.updated)-stamp(a.updated));
  }
  async function load(id) {
    ensure(identifier(id),'无效的会话编号');
    return (await tx(['sessions'],'readonly',t=>t.objectStore('sessions').get(id))) ?? null;
  }
  async function save(session) {
    const snapshot = structuredClone(session);
    split(snapshot);
    return tx(['sessions','summaries'],'readwrite',t=>{
      t.objectStore('sessions').put(snapshot);
      const {id,name,updated,autoName} = snapshot;
      t.objectStore('summaries').put({id,name,updated,...(typeof autoName==='boolean'?{autoName}:{}),layers:snapshot.layers.length});
    });
  }
  async function remove(id) {
    ensure(identifier(id),'无效的会话编号');
    return tx(['sessions','summaries'],'readwrite',t=>{
      t.objectStore('sessions').delete(id);
      t.objectStore('summaries').delete(id);
    });
  }
  return Object.freeze({LIMITS,isImageType,list,load,save,remove,pack,unpack});
});
