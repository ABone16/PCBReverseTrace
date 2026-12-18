'use strict';
const T=I18n.text;
const $=id=>document.getElementById(id), C=$('canvas'), ctx=C.getContext('2d'), I=[1,0,0,1,0,0], uid=()=>crypto.randomUUID(), MODES=['edit','align','overlay','wipe','stack'];
const images=new Map(), history=new Map(), persisted=new Map(), clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
let dragId=null, suggestion=null;
let s=null, entries=[], pen=true, mask=false, viaMode=false, gesture=null, pending=null, cursor=null, busy=false, pairs=[], half=null, picked=new Set(), q=Promise.resolve(), pendingSave, epoch=0;
function el(tag,txt,action){const e=document.createElement(tag);e.textContent=txt;if(action)e.onclick=action;return e}
function button(txt,action,opts={}){const b=el('button',txt,action);b.type='button';if(opts.id)b.id=opts.id;if(opts.title)b.title=opts.title;if(opts.pressed!==undefined)b.setAttribute('aria-pressed',opts.pressed);b.disabled=!!opts.disabled;return b}
function row(...nodes){const e=el('div','');e.className='row';e.append(...nodes);return e}
let notice=null;
function paintStatus(){if(!notice)return;const {key,vars,error}=notice;const e=$('status');const params=vars.rejected?{items:new Intl.ListFormat(I18n.locale).format(vars.rejected.map(x=>typeof x==='string'?x:T(x.key,{n:I18n.number(x.n)})))}:vars;e.textContent=key?T(key,params):I18n.error(vars.message);e.dataset.error=String(error)}
function state(key,vars={},error=false){notice={key,vars,error};paintStatus()}
function fail(e){if(e?.localeKey)state(e.localeKey,e.vars,true);else state(null,{message:e?.message||String(e)},true)}
function localizedError(localeKey,vars={}){return Object.assign(Error(T(localeKey,vars)),{localeKey,vars})}
function displayName(x){return x.autoName===true||(x.autoName!==false&&x.name===T('session.untitled',{},'zh-CN'))?T('session.untitled'):x.name}
function current(){return s?.layers.find(l=>l.id===s.active)}
function ref(){return s?.layers.find(l=>l.id===s.reference)||s?.layers[0]}
function choices(caption,val,fn){const label=el('label',caption+' '),sel=el('select',''); for(const l of s.layers){const o=el('option',l.name);o.value=l.id;sel.append(o)}sel.value=val;sel.onchange=()=>fn(sel.value);label.append(sel);return label}
function slider(caption,a,b,step,value,fn,end){const label=el('label',caption+' '),input=el('input','');input.type='range';Object.assign(input,{min:a,max:b,step,value});input.setAttribute('aria-label',caption);input.oninput=()=>fn(+input.value);input.onchange=end||null;label.append(input);label.className='row';return label}
function event(key,vars){s.events.push(I18n.projectEvent(key,vars));if(s.events.length>120)s.events.shift()}
function touched(key,vars){if(key)event(key,vars);s.updated=Math.max(Date.now(),s.updated+1);state('saving');clearTimeout(pendingSave);pendingSave=setTimeout(()=>save(false),220)}
async function list(){entries=await Store.list();entries.sort((a,b)=>b.updated-a.updated);sidebar()}
function save(announce=false){clearTimeout(pendingSave);pendingSave=null;if(!s)return q;if(persisted.get(s.id)===s.updated){if(announce)state('saved');return q}const shot=structuredClone(s), id=s.id, rev=s.updated;
 q=q.catch(()=>{}).then(()=>Store.save(shot)).then(async()=>{persisted.set(id,rev);if(s?.id===id&&s.updated===rev)state(announce?'saved.manual':'saved.auto');await list()});
 q.catch(fail);return q;
}
function sidebar(){$('sessions').replaceChildren(...entries.map(x=>{const b=button('',()=>act(()=>open(x.id)),{pressed:s?.id===x.id});b.className='session';b.append(el('strong',displayName(x)),el('small',I18n.count('photos',x.layers)+' · '+I18n.date(x.updated,{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})));return b}))}
async function act(fn){if(busy)return;busy=true;try{await fn()}catch(e){fail(e)}finally{busy=false}}
async function mount(data){s=data;epoch++;suggestion=null;images.clear();history.clear();pending=null;cursor=null;gesture=null;pairs=[];half=null;picked.clear();mask=false;viaMode=false;pen=true;
 if(s){s.zoom=clamp(s.zoom||1,.25,12);s.pan=Array.isArray(s.pan)&&s.pan.length===2&&s.pan.every(Number.isFinite)?s.pan.map(x=>clamp(x,-1e6,1e6)):[0,0];s.mode=MODES.includes(s.mode)?s.mode:'edit';s.wipe=Number.isFinite(s.wipe)?s.wipe:.5;s.spacing=Number.isFinite(s.spacing)?s.spacing:.55;s.orbit=Array.isArray(s.orbit)&&s.orbit.length===2&&s.orbit.every(Number.isFinite)?[s.orbit[0],clamp(s.orbit[1],.16,1.25)]:[-.16,.33];
 s.vias=Array.isArray(s.vias)?s.vias.filter(v=>v&&typeof v.id==='string'&&typeof v.label==='string'&&Number.isFinite(v.x)&&Number.isFinite(v.y)).slice(0,500):[];
 s.lastVia=Math.max(Number.isInteger(s.lastVia)&&s.lastVia>=0?s.lastVia:0,...s.vias.map(v=>/^V\d{1,8}$/.test(v.label)?+v.label.slice(1):0));
 s.compare=Array.isArray(s.compare)?s.compare.slice(0,2).map(x=>typeof x==='string'?x:null):[];while(s.compare.length<2)s.compare.push(null);
 for(const l of s.layers){l.control=Array.isArray(l.control)?l.control.filter(p=>p?.a&&p?.b&&[p.a.x,p.a.y,p.b.x,p.b.y].every(Number.isFinite)).slice(0,64):[];decode(l)}
 mask=!!current()?.previewMask;if(s.mode==='align')loadPairs();localStorage.setItem('rt-open',s.id);state('restored')}
 paintUI();
}
async function open(id){if(s?.id===id)return;await save();const data=await Store.load(id);if(!data)throw localizedError('session.missing');persisted.set(data.id,data.updated);await mount(data)}
async function create(){await save();const t=Date.now();await mount({id:uid(),name:T('session.untitled',{},'zh-CN'),autoName:true,updated:t,layers:[],active:null,reference:null,mode:'edit',events:[I18n.projectEvent('event.created')]});await save(true);$('name').focus();$('name').select()}
function decode(l){const key=epoch, image=new Image(),u=URL.createObjectURL(l.blob);image.onload=()=>{URL.revokeObjectURL(u);if(epoch!==key||!s?.layers.includes(l))return;if(image.naturalWidth!==l.width||image.naturalHeight!==l.height){state('photo.sizeMismatch',{name:l.name},true);return}images.set(l.id,image);draw()};image.onerror=()=>{URL.revokeObjectURL(u);if(epoch===key)state('photo.decodeFailed',{name:l.name},true)};image.src=u}
const ext={png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',bmp:'image/bmp',gif:'image/gif',avif:'image/avif'};
async function importPhotos(list){if(!s)return;const before=s;let total=s.layers.reduce((n,l)=>n+l.blob.size,0), count=0,reject=[];
 for(const f of list){if(s.layers.length>=Store.LIMITS.layers){reject.push({key:'photo.layerLimit',n:Store.LIMITS.layers});break}
  const type=f.type||ext[f.name.split('.').pop().toLowerCase()];if(!Store.isImageType(type)||f.size>Store.LIMITS.imageBytes||total+f.size>Store.LIMITS.totalBytes){reject.push(f.name);continue}
  const blob=f.slice(0,f.size,type);
  try{const bm=await createImageBitmap(blob),{width,height}=bm;bm.close();if(!width||!height||width>Store.LIMITS.dimension||height>Store.LIMITS.dimension||width*height>Store.LIMITS.pixels)throw Error();if(before!==s)return;
   const r=ref(),k=r?Math.min(r.width/width,r.height/height):1,seed=r?[k,0,0,k,(r.width-k*width)/2,(r.height-k*height)/2]:I.slice();
   const l={id:uid(),name:f.name.slice(0,100),blob,width,height,nodes:[],closed:false,matrix:seed,opacity:1,visible:true,flip:false,registered:!s.reference};
   s.layers.push(l);decode(l);s.reference||=l.id;s.active||=l.id;total+=blob.size;count++;
  }catch{reject.push(f.name)}
 }
 if(count){touched(count===1?'event.photosSingle':'event.photos',{n:count});paintUI();await save()}
 if(reject.length)state('photo.notImported',{rejected:reject},true);
}
function loadPairs(){const l=current();pairs=l?.controlRef===s.reference?structuredClone(l.control||[]):[];half=null}
function mode(m){if(!m||s.mode===m)return;s.mode=m;suggestion=null;mask=m==='edit'&&!!current()?.previewMask;viaMode=false;pending=null;if(m==='align')loadPairs();else{pairs=[];half=null}resetView(false);touched();paintUI()}
function active(id){if(id===s.active)return;s.active=id;suggestion=null;loadPairs();pending=null;mask=!!current()?.previewMask;resetView(false);touched();paintUI()}
function resetView(record=true){s.zoom=1;s.pan=[0,0];if(record){touched();draw()}}
function changeRef(id){if(id===s.reference)return;
 const other=s.layers.find(l=>l.id===id);let inv;try{inv=Geo.inverse(other.matrix)}catch{return fail(localizedError('reference.badTransform'))}
 const mul=(a,b)=>[a[0]*b[0]+a[2]*b[1],a[1]*b[0]+a[3]*b[1],a[0]*b[2]+a[2]*b[3],a[1]*b[2]+a[3]*b[3],a[0]*b[4]+a[2]*b[5]+a[4],a[1]*b[4]+a[3]*b[5]+a[5]];
 for(const l of s.layers)l.matrix=mul(inv,l.matrix);
 s.vias=s.vias.map(v=>({...v,...Geo.map(inv,v)}));s.reference=id;loadPairs();resetView(false);touched('event.reference');paintUI()
}
function snapshot(l){return {nodes:structuredClone(l.nodes),closed:l.closed}}
function record(l){const h=history.get(l.id)||{undo:[],redo:[]};h.undo.push(snapshot(l));if(h.undo.length>80)h.undo.shift();h.redo=[];history.set(l.id,h)}
function undo(redo=false){const l=current(),h=l&&history.get(l.id),a=redo?'redo':'undo',b=redo?'undo':'redo';if(!h?.[a].length)return;h[b].push(snapshot(l));Object.assign(l,h[a].pop());if(!l.closed){mask=false;l.previewMask=false}touched(redo?'event.penRedo':'event.penUndo');paintUI()}
function closePath(){const l=current();if(!l||l.closed||l.nodes.length<3)return;record(l);l.closed=true;mask=true;l.previewMask=true;touched('event.penClosed',{name:l.name});paintUI()}
function pathEdit(){const l=current();if(!l)return;mask=false;l.previewMask=false;pen=true;touched();paintUI()}
function download(blob,name){const u=URL.createObjectURL(blob),a=el('a','');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),15000)}
function basename(n){return n.replace(/[\\/:*?"<>|]+/g,'_').slice(0,100)||'ReverseTrace'}
function crop(){const l=current(),image=l&&images.get(l.id);if(!l?.closed||!image)return;const c=el('canvas','');c.width=l.width;c.height=l.height;const x=c.getContext('2d');Geo.trace(x,l.nodes);x.clip();x.drawImage(image,0,0);c.toBlob(b=>b?download(b,basename(l.name.replace(/\.[^.]+$/,''))+T('crop.fileSuffix')):fail(localizedError('crop.pngFailed')),'image/png')}
function errorPairs(m){return pairs.map(p=>{const a=Geo.map(m,p.a);return Math.hypot(a.x-p.b.x,a.y-p.b.y)})}
function alignApply(){const l=current();if(!l||l===ref()||pairs.length<2)return;
 try{const m=Geo.fitAffine(pairs.map(p=>p.a),pairs.map(p=>p.b));l.matrix=m;l.registered=true;l.control=structuredClone(pairs);l.controlRef=s.reference;const err=errorPairs(m).sort((a,b)=>a-b);touched('event.align',{n:pairs.length,error:Number(err[Math.floor(err.length/2)].toFixed(2))});paintUI();state('alignment.done')}catch(e){fail(e)}
}
function moveLayer(l,d){const i=s.layers.indexOf(l),n=i+d;if(n<0||n>=s.layers.length)return;s.layers.splice(i,1);s.layers.splice(n,0,l);touched('event.layerOrder');paintUI()}
function removeLayer(l){if(!confirm(T('layer.removeConfirm',{name:l.name})))return;
 const i=s.layers.indexOf(l);if(l===ref()&&s.layers.length>1)changeRef(s.layers.find(x=>x!==l).id);
 s.layers.splice(i,1);images.delete(l.id);history.delete(l.id);if(s.active===l.id)s.active=s.layers[Math.min(i,s.layers.length-1)]?.id||null;if(!s.layers.length){s.reference=null;s.vias=[]}s.compare=s.compare.map(id=>id===l.id?null:id);pairs=[];half=null;touched('event.layerRemoved',{name:l.name});paintUI()
}
function setPos(l,k,v){l.matrix[k]=v;touched();draw()}
function drawLayers(){
 const box=$('layers'),old=new Map([...box.children].map(e=>[e.dataset.layer,e.getBoundingClientRect().top]));box.replaceChildren(...s.layers.map((l,i)=>{
  const show=button(l.visible?'◉':'○',()=>{l.visible=!l.visible;touched();paintUI()},{title:l.visible?T('layer.hide'):T('layer.show'),pressed:l.visible});
  const name=button(l.name,()=>active(l.id),{pressed:l.id===s.active,title:l.name});name.className='layer-name';
  const b=row(show,name,l.id===s.reference?el('small',T('layer.refShort')):el('small',l.registered?'✓':'·'),button('↑',()=>moveLayer(l,-1),{disabled:i===0,title:T('layer.up')}),button('↓',()=>moveLayer(l,1),{disabled:i===s.layers.length-1,title:T('layer.down')}));b.className='layer';b.dataset.layer=l.id;
  const handle=button('⠿',null,{title:T('layer.reorder')});handle.draggable=true;handle.ondragstart=e=>{dragId=l.id;e.dataTransfer.setData('text/plain',l.id);e.dataTransfer.effectAllowed='move'};handle.ondragend=()=>{dragId=null;box.querySelectorAll('.drag-target').forEach(e=>e.classList.remove('drag-target'))};b.prepend(handle);
  b.ondragover=e=>{if(dragId&&dragId!==l.id){e.preventDefault();e.dataTransfer.dropEffect='move';b.classList.add('drag-target')}};b.ondragleave=e=>{if(!b.contains(e.relatedTarget))b.classList.remove('drag-target')};b.ondrop=e=>{if(!dragId||dragId===l.id)return;e.preventDefault();const from=s.layers.findIndex(x=>x.id===dragId);dragId=null;if(from>=0)moveLayer(s.layers[from],i-from)};
  return b;
 }));
 if(!matchMedia('(prefers-reduced-motion: reduce)').matches)for(const e of box.children){const d=(old.get(e.dataset.layer)??e.getBoundingClientRect().top)-e.getBoundingClientRect().top;if(Math.abs(d)>1)e.animate([{transform:'translateY('+d+'px)'},{transform:'none'}],{duration:200,easing:'cubic-bezier(.2,.7,.3,1)'})}
 const l=current(),t=$('layerTools');t.replaceChildren();if(!l)return;
 const review=l.agentReview;if(review&&(review.crop==='review'||review.alignment==='review'))t.append(el('small',[review.crop==='review'?T('layer.agentCropReview'):'',review.alignment==='review'?T('layer.agentAlignReview'):''].filter(Boolean).join(' · ')));t.append(el('small',I18n.number(l.width)+' × '+I18n.number(l.height)+' px · '+(l.closed?T('layer.withMask'):T('layer.original'))+' · '+(l===ref()?T('layer.reference'):l.registered?T('layer.aligned'):T('layer.unaligned'))),
  row(button(T('layer.setReference'),()=>changeRef(l.id),{disabled:l===ref()}),button(T('layer.remove'),()=>removeLayer(l))),
  slider(T('layer.opacity'),0,1,.01,l.opacity,v=>{l.opacity=v;touched();draw()}));
 if(l!==ref()&&['overlay','wipe'].includes(s.mode))for(const [k,label] of [[4,T('layer.offsetX')],[5,T('layer.offsetY')]]){
  const n=el('input','');n.type='number';n.value=+l.matrix[k].toFixed(2);n.step='0.25';n.setAttribute('aria-label',label);n.onchange=()=>{if(Number.isFinite(n.valueAsNumber))setPos(l,k,clamp(n.valueAsNumber,-1e6,1e6));else n.value=l.matrix[k]};n.size=6; t.append(row(el('label',label),n))
 }
}
function suggestContour(){
 const l=current(),img=l&&images.get(l.id);if(!img){state('contour.wait',{},true);return}
 const w=Math.max(1,Math.round(l.width*Math.min(1,720/Math.max(l.width,l.height)))),h=Math.max(1,Math.round(l.height*Math.min(1,720/Math.max(l.width,l.height))));
 const c=el('canvas','');c.width=w;c.height=h;const p=c.getContext('2d',{willReadFrequently:true});p.drawImage(img,0,0,w,h);
 const result=Foreground.suggest(p.getImageData(0,0,w,h));
 if(!result){suggestion=null;state('contour.unknown',{},true);controls();draw();return}
 suggestion={id:l.id,nodes:result.nodes.map(n=>({x:n.x*l.width/w,y:n.y*l.height/h,dx:0,dy:0}))};
 mask=false;state('contour.preview');controls();draw();
}
function acceptContour(){const l=current();if(!suggestion||suggestion.id!==l.id)return;record(l);l.nodes=suggestion.nodes;l.closed=true;l.previewMask=true;mask=true;suggestion=null;touched('event.suggestion',{name:l.name});paintUI()}
function controls(){
 const box=$('tools'),l=current(),m=s.mode;box.replaceChildren();if(!l)return;
 if(m==='edit'){
  box.append(button(T('contour.suggest'),suggestContour,{id:'suggest'}));if(suggestion?.id===l.id)box.append(button(T('contour.accept'),acceptContour,{id:'acceptSuggest'}),button(T('contour.ignore'),()=>{suggestion=null;draw();controls()}));
  const h=history.get(l.id);box.append(button(T('pen.tool'),pathEdit,{pressed:pen&&!mask}),button(T('pen.close'),closePath,{id:'closePath',disabled:l.closed||l.nodes.length<3}),
  button(mask?T('pen.showAnchors'):T('pen.previewMask'),()=>{mask=!mask;l.previewMask=mask;touched();draw();controls()},{id:'mask',pressed:mask,disabled:!l.closed}),
  button(T('pen.undo'),()=>undo(),{disabled:!h?.undo.length}),button(T('pen.redo'),()=>undo(true),{disabled:!h?.redo.length}),
  button(T('pen.clear'),()=>{record(l);l.nodes=[];l.closed=false;mask=false;l.previewMask=false;touched('event.cleared');paintUI()},{disabled:!l.nodes.length}),
  button(T('pen.export'),crop,{id:'crop',disabled:!l.closed}));
 }else if(m==='align'){
  box.append(choices(T('layer.reference'),s.reference,changeRef),el('span',I18n.count('align.pairs',pairs.length)),button(T('align.undoPoint'),()=>{if(half)half=null;else pairs.pop();paintUI()},{disabled:!half&&!pairs.length}),
  button(T('align.loadPoints'),()=>{loadPairs();paintUI()},{disabled:l===ref()||l.controlRef!==s.reference||!l.control?.length}),
  button(T('align.apply'),alignApply,{id:'applyAlign',disabled:l===ref()||pairs.length<2}));
 }else if(m==='wipe'){
  const [a,b]=compareLayers();
  box.append(choices(T('wipe.left'),a.id,id=>{s.compare[0]=id;touched();draw()}),choices(T('wipe.right'),b.id,id=>{s.compare[1]=id;touched();draw()}),slider(T('wipe.slider'),0,1,.005,s.wipe,v=>{s.wipe=v;touched();draw()}));
 }else if(m==='stack'){
  box.append(slider(T('stack.spacing'),.15,1.1,.01,s.spacing,v=>{s.spacing=v;touched();draw()}),button(T('stack.reset'),()=>{s.orbit=[-.16,.33];resetView() }));
 }
 if(m==='overlay'||m==='wipe')box.append(button(T('layer.move'),()=>{s.tool=s.tool==='move'?'':'move';viaMode=false;touched();controls();draw()},{pressed:s.tool==='move'&&!viaMode,disabled:l===ref()}),button(T('via.add'),()=>{viaMode=!viaMode;controls();draw()},{pressed:viaMode}));
}
function compareLayers(){return [s.layers.find(l=>l.id===s.compare[0])||ref(),s.layers.find(l=>l.id===s.compare[1])||s.layers.find(l=>l!==ref())||ref()]}
function drawVias(){const b=$('vias');b.replaceChildren();if(!s.vias.length)return;b.append(el('h2',T('via.heading')));for(const v of s.vias){const name=button(v.label,()=>{if(picked.has(v.id))picked.delete(v.id);else picked.add(v.id);drawVias();draw()},{pressed:picked.has(v.id)});const show=button(v.visible===false?T('via.show'):T('via.hide'),()=>{v.visible=v.visible===false;touched();paintUI()});const del=button(T('via.delete'),()=>{s.vias=s.vias.filter(x=>x!==v);picked.delete(v.id);touched('event.viaDeleted',{label:v.label});paintUI()});b.append(row(name,show,del))}}
function paintUI(){sidebar();$('workspace').hidden=!s;$('welcome').hidden=!!s;$('save').disabled=!s;$('export').disabled=!s;$('title').textContent=s?displayName(s):T('session.choose');if(!s)return;
 if(document.activeElement!==$('name'))$('name').value=displayName(s);
 $('drop').hidden=!!s.layers.length;$('count').textContent=s.layers.length||'';
 for(const b of $('tabs').querySelectorAll('button')){b.setAttribute('aria-pressed',b.dataset.mode===s.mode);b.disabled=!s.layers.length}
 drawLayers();controls();drawVias();$('events').replaceChildren(...s.events.slice(-25).reverse().map(e=>el('li',I18n.date(e.at,{hour:'2-digit',minute:'2-digit'})+' · '+I18n.eventLabel(e))));draw();
}
let W=0,H=0,D=1;
function viewport(l,x=0,y=0,w=W,h=H){
 const z=Math.max(.005,Math.min((w-48)/l.width,(h-48)/l.height))*s.zoom;
 return [z,0,0,z,x+(w-l.width*z)/2+s.pan[0],y+(h-l.height*z)/2+s.pan[1]];
}
function trans(a,b){return [a[0]*b[0]+a[2]*b[1],a[1]*b[0]+a[3]*b[1],a[0]*b[2]+a[2]*b[3],a[1]*b[2]+a[3]*b[3],a[0]*b[4]+a[2]*b[5]+a[4],a[1]*b[4]+a[3]*b[5]+a[5]]}
function line(p,q){ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(q.x,q.y);ctx.stroke()}
function rect(x,y,w,h){ctx.beginPath();ctx.rect(x,y,w,h);ctx.clip()}
function photo(l,m,cut,op=1){
 const img=images.get(l.id);if(!img)return;
 ctx.save();ctx.transform(...m);ctx.globalAlpha=op;
 if(cut&&l.closed){Geo.trace(ctx,l.nodes,true);ctx.clip()}
 ctx.drawImage(img,0,0,l.width,l.height);ctx.restore()
}
function dot(p,color,r=4){ctx.fillStyle=color;ctx.beginPath();ctx.arc(p.x,p.y,r,0,Math.PI*2);ctx.fill()}
function annotate(text,p){ctx.font='12px system-ui';const w=ctx.measureText(text).width+11;ctx.fillStyle='#101f2ee8';ctx.fillRect(p.x+7,p.y-15,w,17);ctx.fillStyle='#e3f9f3';ctx.fillText(text,p.x+12,p.y-3)}
function pathDraw(l,m){
 if((!l.nodes.length&&!pending)||mask)return;
 const list=pending?[...l.nodes,pending]:l.nodes, points=list.map(a=>({...Geo.map(m,a),dx:a.dx*m[0],dy:a.dy*m[3]}));
 ctx.strokeStyle='#67ffcb';ctx.lineWidth=1.6;Geo.trace(ctx,points,l.closed);ctx.stroke();
 if(!l.closed&&cursor&&!pending&&points.length){ctx.setLineDash([3,4]);line(points.at(-1),cursor);ctx.setLineDash([])}
 for(let i=0;i<points.length;i++){
  const p=points[i];if(Math.hypot(p.dx,p.dy)>2){const a={x:p.x-p.dx,y:p.y-p.dy},b={x:p.x+p.dx,y:p.y+p.dy};ctx.strokeStyle='#b398fa';ctx.lineWidth=1;line(a,b);dot(a,'#d3bbff',3.6);dot(b,'#d3bbff',3.6)}
  ctx.fillStyle=i===0?'#ffe19b':'#58f3bd';ctx.fillRect(p.x-4,p.y-4,8,8);ctx.strokeStyle='#173628';ctx.strokeRect(p.x-4,p.y-4,8,8)
 }
}
function panelLabel(text,x){ctx.font='13px system-ui';ctx.fillStyle='#101f2eee';ctx.fillRect(x+10,9,Math.min(W/2-20,ctx.measureText(text).width+18),25);ctx.fillStyle='#def4ed';ctx.save();ctx.beginPath();ctx.rect(x+10,9,Math.max(20,W/2-20),25);ctx.clip();ctx.fillText(text,x+19,26);ctx.restore()}
function grid(){
 ctx.fillStyle='#0a141e';ctx.fillRect(0,0,W,H);
 ctx.strokeStyle='#152737';ctx.lineWidth=1;ctx.beginPath();
 for(let x=.5;x<W;x+=24){ctx.moveTo(x,0);ctx.lineTo(x,H)}
 for(let y=.5;y<H;y+=24){ctx.moveTo(0,y);ctx.lineTo(W,y)}ctx.stroke();
}
function viaMark(v,p,normal='#69dfd0'){
 const yes=picked.has(v.id);ctx.strokeStyle=yes?'#ffd175':normal;ctx.lineWidth=yes?2:1.2;ctx.beginPath();ctx.arc(p.x,p.y,yes?5:3,0,2*Math.PI);ctx.stroke();if(yes)annotate(v.label,p);
}
function stackBase(R,N,i){
 const [a,b]=s.orbit, cs=Math.cos(a),sn=Math.sin(a), cb=Math.cos(b),sb=Math.sin(b);
 const z=Math.max(.005,Math.min((W-65)/Math.max(1,R.width), (H-65)/Math.max(1,R.height+R.height*s.spacing*.55)))*s.zoom*.9;
 const step=Math.min(R.height*.55*s.spacing,Math.max(26,(H-45)/Math.max(N,1)/Math.max(z,.01)));
 const h=(i-(N-1)/2)*step;
 const A=z*cs,B=z*sb*sn,F=-z*sn,K=z*sb*cs;
 return [A,B,F,K,W/2+s.pan[0]-A*R.width/2-F*R.height/2,H/2+s.pan[1]-B*R.width/2-K*R.height/2-h*z*cb];
}
function draw(){
 if(!s)return;
 const r=C.getBoundingClientRect();W=r.width;H=r.height;if(!W||!H)return;D=Math.min(2,devicePixelRatio||1);
 const w=Math.ceil(W*D),h=Math.ceil(H*D);if(C.width!==w||C.height!==h){C.width=w;C.height=h}
 ctx.setTransform(D,0,0,D,0,0);grid();$('scaleLabel').textContent=I18n.number(s.zoom,{style:'percent',maximumFractionDigits:0});
 const l=current(),R=ref(),m=s.mode;if(!l||!R){$('hint').textContent=T('hint.import');return}
 C.style.cursor=m==='edit'&&!mask||m==='align'||viaMode?'crosshair':m==='stack'?'grab':s.tool==='move'?'move':'default';
 if(m==='edit'){
  const v=viewport(l);photo(l,v,mask);pathDraw(l,v);
  if(suggestion?.id===l.id){ctx.strokeStyle='#ffda79';ctx.lineWidth=2;ctx.setLineDash([6,4]);Geo.trace(ctx,suggestion.nodes.map(n=>Geo.map(v,n)));ctx.stroke();ctx.setLineDash([])}
  $('hint').textContent=mask?T('hint.mask'):T('hint.pen');
 }else if(m==='align'){
  const a=viewport(l,0,0,W/2,H),b=viewport(R,W/2,0,W/2,H);
  ctx.save();rect(0,0,W/2,H);photo(l,a,false);ctx.restore();ctx.save();rect(W/2,0,W/2,H);photo(R,b,false);ctx.restore();
  ctx.strokeStyle='#80a4b2';ctx.lineWidth=1;line({x:W/2,y:0},{x:W/2,y:H});
  pairs.forEach((p,i)=>{const aa=Geo.map(a,p.a),bb=Geo.map(b,p.b);dot(aa,'#67ffcb');annotate(''+(i+1),aa);dot(bb,'#67ffcb');annotate(''+(i+1),bb)});
  if(half){const p=Geo.map(a,half);dot(p,'#ffe19b');annotate(T('align.pending'),p)}
  panelLabel(T('align.currentPane',{name:l.name}),0);panelLabel(T('align.referencePane',{name:R.name}),W/2);
  $('hint').textContent=l===R?T('hint.alignChoose'):half?T('hint.alignMatch'):T('hint.alignPoints');
 }else if(m==='stack'){
  const v=s.layers.map((l,i)=>({l,base:stackBase(R,s.layers.length,i)})).filter(a=>a.l.visible);
  for(const a of v.slice().reverse())photo(a.l,trans(a.base,a.l.matrix),true,a.l.opacity*.85);
  for(const k of s.vias.filter(v=>v.visible!==false)){
   const points=v.map(a=>Geo.map(a.base,k)), yes=picked.has(k.id);
   ctx.strokeStyle=yes?'#ffd175':'#7dcfc695';ctx.lineWidth=yes?2:1;ctx.setLineDash([4,5]);
   if(points.length>1)line(points[0],points.at(-1));ctx.setLineDash([]);
   points.forEach(p=>viaMark(k,p));
  }
  $('hint').textContent=T('hint.stack');
 }else{
  const v=viewport(R);
  if(m==='wipe'){
   const [a,b]=compareLayers(),x=W*s.wipe;ctx.save();rect(0,0,x,H);photo(a,trans(v,a.matrix),true,a.opacity);ctx.restore();ctx.save();rect(x,0,W-x,H);photo(b,trans(v,b.matrix),true,b.opacity);ctx.restore();
   ctx.strokeStyle='#72f1cb';ctx.lineWidth=1.5;line({x,y:0},{x,y:H});dot({x,y:H/2},'#72f1cb',7);
   panelLabel(a.name,0);panelLabel(b.name,W/2);
  }else for(const layer of s.layers.slice().reverse().filter(l=>l.visible))photo(layer,trans(v,layer.matrix),true,layer.opacity);
  for(const k of s.vias.filter(v=>v.visible!==false))viaMark(k,Geo.map(v,k));
  $('hint').textContent=viaMode?T('hint.vias'):s.tool==='move'&&l!==R?T('hint.move'):m==='wipe'?T('hint.wipe'):T('hint.overlay');
 }
}
function point(e){const r=C.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top}}
const near=(a,b,d=10)=>Math.hypot(a.x-b.x,a.y-b.y)<=d;
function onPhoto(m,p,l){const q=Geo.map(Geo.inverse(m),p);return q.x>=0&&q.y>=0&&q.x<=l.width&&q.y<=l.height?q:null}
function clipped(p,l){return {x:clamp(p.x,0,l.width),y:clamp(p.y,0,l.height)}}
C.addEventListener('pointerdown',e=>{
 if((e.button!==0&&e.button!==1)||!current()||gesture)return;const l=current(),R=ref(),p=point(e),m=s.mode;
 if(e.shiftKey||e.button===1){gesture={type:'pan',p,data:[...s.pan]}}
 else if(m==='edit'&&!mask){
  const v=viewport(l),q=onPhoto(v,p,l);
  let h=null,i=l.nodes.findIndex(n=>near(Geo.map(v,n),p));
  if(i<0)for(let k=0;k<l.nodes.length;k++){const n=l.nodes[k];if(Math.hypot(n.dx,n.dy)*v[0]<3)continue;for(const sign of [1,-1])if(near(Geo.map(v,{x:n.x+n.dx*sign,y:n.y+n.dy*sign}),p,8))h={i:k,sign}}
  if(e.altKey&&i>=0){record(l);l.nodes.splice(i,1);if(l.nodes.length<3)l.closed=false;touched('event.anchorRemoved');paintUI();return}
  if(i===0&&!l.closed&&l.nodes.length>=3){closePath();return}
  if(i>=0||h){gesture={type:h?'handle':'anchor',l,i:h?h.i:i,sign:h?.sign||1, p,v,snap:snapshot(l),moved:false}}
  else if(q&&!l.closed&&l.nodes.length<512){pending={...q,dx:0,dy:0};gesture={type:'pen',p,v,l}}
  else return;
 }else if(m==='align'&&l!==R){
  if(!half&&p.x<W/2){const q=onPhoto(viewport(l,0,0,W/2,H),p,l);if(q)half=q}
  else if(half&&p.x>=W/2&&pairs.length<64){const q=onPhoto(viewport(R,W/2,0,W/2,H),p,R);if(q){pairs.push({a:half,b:q});half=null;l.control=structuredClone(pairs);touched()}}
  paintUI();return;
 }else if(m==='stack'){
  for(const k of s.vias){if(k.visible===false)continue;const points=s.layers.map((l,i)=>({l,p:Geo.map(stackBase(R,s.layers.length,i),k)})).filter(o=>o.l.visible);if(!points.length)continue;const a=points[0].p,b=points.at(-1).p,yy=clamp(p.y,Math.min(a.y,b.y),Math.max(a.y,b.y));if(near(p,{x:a.x,y:yy},6)){picked.has(k.id)?picked.delete(k.id):picked.add(k.id);drawVias();draw();return}}
  gesture={type:'orbit',p,data:[...s.orbit]};
 }else if(m==='overlay'||m==='wipe'){
  const v=viewport(R);
  if(m==='wipe'&&Math.abs(p.x-W*s.wipe)<12)gesture={type:'wipe',p,data:s.wipe};
  else if(viaMode){const q=onPhoto(v,p,R);if(q&&s.vias.length<500){s.lastVia=(s.lastVia||0)+1;const k={id:uid(),label:'V'+String(s.lastVia).padStart(3,'0'),...q,visible:true};s.vias.push(k);picked.add(k.id);touched('event.viaAdded',{label:k.label});paintUI()}return}
  else {const hit=s.vias.find(k=>k.visible!==false&&near(Geo.map(v,k),p,8));if(hit){picked.has(hit.id)?picked.delete(hit.id):picked.add(hit.id);drawVias();draw();return}
   if(s.tool==='move'&&l!==R)gesture={type:'move',p,l,data:[...l.matrix],z:v[0]};else if(m==='wipe')gesture={type:'wipe',p,data:s.wipe};else return
  }
 }else return;
 e.preventDefault();C.setPointerCapture(e.pointerId);gesture.pointer=e.pointerId
});
C.addEventListener('pointermove',e=>{
 const p=point(e);cursor=p;const g=gesture;if(!g){if(s?.mode==='edit'&&!mask)draw();return}if(g.pointer!==e.pointerId)return;
 const dx=p.x-g.p.x,dy=p.y-g.p.y;
 if(g.type==='pen'){if(Math.hypot(dx,dy)>2){pending.dx=clamp(dx/g.v[0],-g.l.width,g.l.width);pending.dy=clamp(dy/g.v[3],-g.l.height,g.l.height)}}
 else if(g.type==='anchor'||g.type==='handle'){
  if(Math.hypot(dx,dy)>1)g.moved=true;if(!g.moved)return;
  const n=g.l.nodes[g.i],old=g.snap.nodes[g.i];
  if(g.type==='anchor')Object.assign(n,clipped({x:old.x+dx/g.v[0],y:old.y+dy/g.v[3]},g.l));
  else{const q=Geo.map(Geo.inverse(g.v),p);n.dx=g.sign*clamp(q.x-n.x,-g.l.width,g.l.width);n.dy=g.sign*clamp(q.y-n.y,-g.l.height,g.l.height)}
 }else if(g.type==='pan')s.pan=[g.data[0]+dx,g.data[1]+dy];
 else if(g.type==='wipe')s.wipe=clamp(p.x/W,0,1);
 else if(g.type==='move'){g.l.matrix[4]=g.data[4]+dx/g.z;g.l.matrix[5]=g.data[5]+dy/g.z}
 else if(g.type==='orbit')s.orbit=[g.data[0]+dx/160,clamp(g.data[1]-dy/180,.16,1.25)];
 draw()
});
function end(e,cancel=false){
 const g=gesture;if(!g||e&&g.pointer!==e.pointerId)return;gesture=null;
 if(g.type==='pen'){if(!cancel&&pending){record(g.l);g.l.nodes.push(pending);touched()}pending=null}
 else if(g.type==='anchor'||g.type==='handle'){if(cancel)Object.assign(g.l,g.snap);else if(g.moved){const newShape=snapshot(g.l);Object.assign(g.l,g.snap);record(g.l);Object.assign(g.l,newShape);touched()}}
 else if(cancel){if(g.type==='pan')s.pan=g.data;if(g.type==='wipe')s.wipe=g.data;if(g.type==='orbit')s.orbit=g.data;if(g.type==='move')g.l.matrix=g.data}
 else touched();
 paintUI()
}
C.addEventListener('pointerup',e=>end(e));C.addEventListener('pointercancel',e=>end(e,true));
C.addEventListener('lostpointercapture',e=>end(e,true));C.addEventListener('pointerleave',()=>{cursor=null;if(!gesture)draw()});
function zoom(f,p={x:W/2,y:H/2}){if(!current())return;const prev=s.zoom,next=clamp(prev*f,.25,12),k=next/prev;
 const cx=s.mode==='align'?(p.x<W/2?W/4:W*3/4):W/2;
 s.pan=[p.x-cx-(p.x-cx-s.pan[0])*k,p.y-H/2-(p.y-H/2-s.pan[1])*k];s.zoom=next;touched();draw()
}
C.addEventListener('wheel',e=>{if(!current())return;e.preventDefault();zoom(Math.exp(-e.deltaY*.0018),point(e))},{passive:false});new ResizeObserver(draw).observe($('stage'));
$('new').onclick=$('start').onclick=()=>act(create);$('save').onclick=()=>act(()=>save(true));
$('add').onclick=()=>$('photos').click();$('photos').onchange=e=>{const list=[...e.target.files];e.target.value='';act(()=>importPhotos(list))};
$('name').oninput=e=>{if(!s)return;s.autoName=!e.target.value.trim();s.name=e.target.value.trim()||T('session.untitled',{},'zh-CN');$('title').textContent=displayName(s);touched()};
$('name').onchange=e=>{e.target.value=displayName(s);touched('event.renamed');paintUI()};
$('fit').onclick=()=>resetView();$('in').onclick=()=>zoom(1.28);$('out').onclick=()=>zoom(1/1.28);
$('tabs').onclick=e=>{if(e.target.dataset.mode)mode(e.target.dataset.mode)};
$('export').onclick=()=>act(async()=>{if(!s)return;const data=structuredClone(s);await save();download(await Store.pack(data),basename(displayName(data))+'.rtproject')});
$('restore').onclick=()=>$('projectFile').click();
$('deleteSession').onclick=()=>act(async()=>{if(!s||!confirm(T('session.removeConfirm')))return;const id=s.id;await save();await Store.remove(id);persisted.delete(id);localStorage.removeItem('rt-open');await mount(null);await list();if(entries.length)await open(entries[0].id);else{state('session.removed')}});
$('projectFile').onchange=e=>{const f=e.target.files[0];e.target.value='';if(!f)return;act(async()=>{
 const candidate=await Store.unpack(f);for(const l of candidate.layers){const bm=await createImageBitmap(l.blob);const ok=bm.width===l.width&&bm.height===l.height;bm.close();if(!ok)throw localizedError('project.sizeMismatch',{name:l.name})}
 await save();await mount(candidate);touched('event.restored');paintUI();await save(true)
})};
const drop=$('stage');
for(const type of ['dragenter','dragover'])drop.addEventListener(type,e=>{if(e.dataTransfer.types.includes('Files')){e.preventDefault();drop.classList.add('dropping')}});
drop.addEventListener('dragleave',e=>{if(!drop.contains(e.relatedTarget))drop.classList.remove('dropping')});
drop.addEventListener('drop',e=>{e.preventDefault();drop.classList.remove('dropping');const files=[...e.dataTransfer.files];if(files.length)act(()=>importPhotos(files))});
document.addEventListener('keydown',e=>{
 if(!s)return;if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){e.preventDefault();act(()=>save(true));return}
 if(e.target.matches('input,select,textarea,button'))return;
 if(e.key==='Escape'&&gesture)end(null,true);
 if(s.mode==='edit'){if(e.key==='Enter')closePath();if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();undo(e.shiftKey)}}
});
const agentCropDialog=$('agentCropDialog'), agentCropPrompt=$('agentCropPrompt');
let agentCropNotice='', cropDialogVersion=0;
function paintAgentCropNotice(){$('agentCropStatus').textContent=agentCropNotice?T(agentCropNotice):''}
$('agentCrop').onclick=()=>{
 if(agentCropDialog.open)return;
 cropDialogVersion++;agentCropNotice='';paintAgentCropNotice();
 agentCropDialog.showModal();agentCropPrompt.focus();agentCropPrompt.select();
};
$('closeAgentCrop').onclick=()=>agentCropDialog.close();
agentCropDialog.addEventListener('close',()=>{$('agentCrop').focus({preventScroll:true})});
$('copyAgentCropPrompt').onclick=async()=>{
 const version=cropDialogVersion;
 let copied=false;
 try{await navigator.clipboard.writeText(agentCropPrompt.value);copied=true}catch{}
 if(!agentCropDialog.open||version!==cropDialogVersion)return;
 agentCropNotice=copied?'cropDialog.copied':'cropDialog.manualCopy';
 if(!copied){agentCropPrompt.focus();agentCropPrompt.select()}
 paintAgentCropNotice();
};
I18n.onChange(paintAgentCropNotice);
I18n.onChange(()=>{paintStatus();paintUI()});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&pendingSave)save()});
(async()=>{await list();const id=localStorage.getItem('rt-open');if(entries.some(x=>x.id===id))await open(id);else paintUI()})().catch(fail);
