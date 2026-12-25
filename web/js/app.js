'use strict';
const T=I18n.text;
const $=id=>document.getElementById(id), C=$('canvas'), ctx=C.getContext('2d'), I=[1,0,0,1,0,0], uid=()=>crypto.randomUUID(), MODES=['edit','align','wipe','stack'];
const images=new Map(), selections=new Map(), transformDrafts=new Map(), persisted=new Map(), clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
let dragId=null,layerDrag=null,layerDropPositions=null,suppressLayerClickUntil=0, editTool='move', transform=null, timeline=[], head=0;
let rulerMode=false, rulerRecalibrate=false, rulerCandidate=null,paletteFolded=false,paletteFoldHeight=90;
let inkTool=null,inkTextCandidate=null,inkHistoryOpen=false;
let routeStart=null,netPick=false,netSelection=[],activeNet='',netManagerOpen=false,routeNew=[],netPrompt=null;
let traceSelected=null,globalInkActive=false,tracePropertyTarget=null,viaRenameTarget=null;
const inkTarget=()=>globalInkActive?s?.globalLayer:current();
const inkOwner=id=>s?.globalLayer?.id===id?s.globalLayer:s?.layers.find(l=>l.id===id);
function traceMoveMode(){return !!inkTarget()?.visible&&!transform&&!inkTool&&!viaMode&&!rulerMode&&(s.mode==='edit'&&editTool==='move'||s.mode==='align'&&alignPan||s.mode==='wipe'&&s.tool==='move')}
function selectedTrace(){const l=inkTarget();return traceMoveMode()&&traceSelected?.layer===l?.id&&traceSelected.indices.every((i,k)=>l.ink?.items[i]===traceSelected.originals[k])?traceSelected:null}
function selectTrace(l,index,single=false){const items=l.ink?.items||[],indices=Ink.selectionIndices(items,index,single);traceSelected={layer:l.id,index,indices,originals:indices.map(i=>items[i]),single};return traceSelected}
const routingTool=()=>inkTool==='line',drawingTool=()=>routingTool()||inkTool==='brush';
function resetRouting(){routeStart=null;netPick=false;netSelection=[];activeNet='';routeNew=[]}
const INK_COLORS=['#ff5151','#ff9a38','#ffdf65','#68d391','#44d7df','#60a5fa','#b68bff','#f472b6','#ffffff','#20242b'];
const INK_LABEL={brush:'ink.brush',line:'ink.line',eraser:'ink.eraser',text:'ink.text'},INK_HINT={brush:'ink.hint.brush',line:'ink.hint.line',eraser:'ink.hint.eraser',text:'ink.hint.text'};
const inkOptions={brushColor:'#ff5151',brushSize:4,eraserSize:18,textColor:'#ffdf65',textSize:24};
try{
 const prefs=JSON.parse(localStorage.getItem('rt-ink-options')||'{}');
 for(const key of ['brushColor','textColor'])if(/^#[0-9a-f]{6}$/i.test(prefs[key]))inkOptions[key]=prefs[key];
 for(const [key,min,max] of [['brushSize',1,40],['eraserSize',4,100],['textSize',10,96]])if(Number.isFinite(prefs[key]))inkOptions[key]=clamp(prefs[key],min,max)
}catch{}
const RULER_LIMIT=500;
const LANDMARK_LIMIT=64;
const alignSlots=new Map(),alignAutoFull=new Set();
let alignSlot=0,alignSlotLayerId=null,alignCrop=false;
let manager='vias', landmarkLayerId=null;
let cropWipe={enabled:false,peer:null,split:.5};
let s=null, entries=[], mask=false, viaMode=false, alignPan=false, gesture=null, pending=null, cursor=null, busy=false, pairs=[], picked=new Set(), q=Promise.resolve(), pendingSave, epoch=0;
function el(tag,txt,action){const e=document.createElement(tag);e.textContent=txt;if(action)e.onclick=action;return e}
function button(txt,action,opts={}){const b=el('button',txt,action);b.type='button';if(opts.id)b.id=opts.id;if(opts.title)b.title=opts.title;if(opts.pressed!==undefined)b.setAttribute('aria-pressed',opts.pressed);b.disabled=!!opts.disabled;return b}
function row(...nodes){const e=el('div','');e.className='row';e.append(...nodes);return e}
let notice=null;
function paintStatus(){const e=$('status');if(!notice){e.textContent='';e.removeAttribute('title');delete e.dataset.error;return}const {key,vars,error}=notice;const params=vars.rejected?{items:new Intl.ListFormat(I18n.locale).format(vars.rejected.map(x=>typeof x==='string'?x:T(x.key,{n:I18n.number(x.n)})))}:vars;e.textContent=key?T(key,params):I18n.error(vars.message);e.dataset.error=String(error);e.title=e.textContent}
function state(key,vars={},error=false){notice={key,vars,error};paintStatus()}
function fail(e){if(e?.localeKey)state(e.localeKey,e.vars,true);else state(null,{message:e?.message||String(e)},true)}
function localizedError(localeKey,vars={}){return Object.assign(Error(T(localeKey,vars)),{localeKey,vars})}
function displayName(x){return x.autoName===true||(x.autoName!==false&&x.name===T('session.untitled',{},'zh-CN'))?T('session.untitled'):(x.name?.trim()||T('session.untitled'))}
function current(){return s?.layers.find(l=>l.id===s.active)}
function ref(){return s?.layers.find(l=>l.id===s.reference)||s?.layers[0]}
function choices(key,val,fn,layers=s.layers){const label=el('label',''),caption=T(key),sel=el('select',''); for(const l of layers){const o=el('option',l.name);o.value=l.id;sel.append(o)}sel.value=val;sel.onchange=()=>fn(sel.value);sel.setAttribute('aria-label',caption);label.className='tool-choice';label.append(reserveLabel(el('span',caption),key),sel);return label}
function slider(caption,a,b,step,value,fn,end){const label=el('label',caption+' '),input=el('input','');input.type='range';Object.assign(input,{min:a,max:b,step,value});input.setAttribute('aria-label',caption);input.oninput=()=>fn(+input.value);input.onchange=end||null;label.append(input);label.className='row';return label}
function toolSlider(key,a,b,step,value,fn){
 const caption=T(key),label=slider(caption,a,b,step,value,fn);
 label.firstChild.remove();label.prepend(reserveLabel(el('span',caption),key));return label;
}
function event(key,vars){s.events.push(I18n.projectEvent(key,vars));if(s.events.length>120)s.events.shift()}
function touched(key,vars){if(key)event(key,vars);s.updated=Math.max(Date.now(),s.updated+1);clearTimeout(pendingSave);pendingSave=setTimeout(()=>save(),220)}
async function list(){entries=await Store.list();entries.sort((a,b)=>b.updated-a.updated);sidebar()}
function save(){clearTimeout(pendingSave);pendingSave=null;if(!s)return q;if(persisted.get(s.id)===s.updated)return q;const shot=structuredClone(s), id=s.id, rev=s.updated;
 q=q.catch(()=>{}).then(()=>Store.save(shot)).then(async()=>{persisted.set(id,rev);await list()});
 q.catch(fail);return q;
}
function sidebar(){const list=$('sessions'),top=list.scrollTop,left=list.scrollLeft;list.replaceChildren(...entries.map(x=>{const b=button('',()=>act(()=>open(x.id)),{pressed:s?.id===x.id});b.className='session';b.title=displayName(x);b.append(el('strong',displayName(x)),el('small',I18n.count('photos',x.layers)+' · '+I18n.date(x.updated,{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})));return b}));list.scrollTop=top;list.scrollLeft=left}
async function act(fn){if(busy)return;busy=true;try{await fn()}catch(e){fail(e)}finally{busy=false}}
async function mount(data){traceSelected=null;resetRouting();parkTransform();s=data;globalInkActive=false;if(s&&!s.globalLayer)s.globalLayer={id:uid(),visible:true,opacity:1};epoch++;landmarkLayerId=null;cropWipe={enabled:false,peer:null,split:.5};notice=null;paintStatus();transform=null;timeline=[];head=0;selections.clear();images.clear();pending=null;cursor=null;gesture=null;pairs=[];alignSlots.clear();alignAutoFull.clear();alignSlot=0;alignSlotLayerId=null;alignCrop=false;picked.clear();mask=false;viaMode=false;alignPan=s.mode==='align';editTool='move';if(s.mode==='wipe')s.tool='move';rulerMode=false;rulerRecalibrate=false;rulerCandidate=null;inkTool=null;inkTextCandidate=null;$('inkTextBubble').hidden=true;
 if(s){s.zoom=clamp(s.zoom||1,.25,12);s.pan=Array.isArray(s.pan)&&s.pan.length===2&&s.pan.every(Number.isFinite)?s.pan.map(x=>clamp(x,-1e6,1e6)):[0,0];s.mode=MODES.includes(s.mode)?s.mode:'edit';s.wipe=Number.isFinite(s.wipe)?s.wipe:.5;s.spacing=Number.isFinite(s.spacing)?s.spacing:.55;s.orbit=Array.isArray(s.orbit)&&s.orbit.length===2&&s.orbit.every(Number.isFinite)?s.orbit.map(Geo.wrapAngle):[-.16,.33];
 s.vias=Array.isArray(s.vias)?s.vias.filter(v=>v&&typeof v.id==='string'&&typeof v.label==='string'&&Number.isFinite(v.x)&&Number.isFinite(v.y)).slice(0,500):[];
 s.lastVia=Math.max(Number.isInteger(s.lastVia)&&s.lastVia>=0?s.lastVia:0,...s.vias.map(v=>/^V\d{1,8}$/.test(v.label)?+v.label.slice(1):0));
 s.compare=Array.isArray(s.compare)?s.compare.slice(0,2).map(x=>typeof x==='string'?x:null):[];while(s.compare.length<2)s.compare.push(null);
 for(const l of s.layers){l.control=Array.isArray(l.control)?l.control.filter(p=>p?.a&&p?.b&&[p.a.x,p.a.y,p.b.x,p.b.y].every(Number.isFinite)).slice(0,64):[];decode(l)}
 migrateLegacyInk();seedLegacyPoints();mask=!!current()?.previewMask;if(s.mode==='align')loadPairs();localStorage.setItem('rt-open',s.id);resumeTransform()}
 paintUI();
}
async function open(id){if(s?.id===id)return;finishInkText(true,false);await save();const data=await Store.load(id);if(!data)throw localizedError('session.missing');persisted.set(data.id,data.updated);await mount(data)}
async function create(){finishInkText(true,false);await save();const t=Date.now();await mount({id:uid(),name:T('session.untitled',{},'zh-CN'),autoName:true,updated:t,layers:[],active:null,reference:null,mode:'edit',events:[I18n.projectEvent('event.created')]});await save();$('name').focus();$('name').select()}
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
function alignPeer(){return ref()}
function landmarks(l){return l?.alignPoints||[]}
function sharedPairs(l=current(),r=ref()){
 return !l||l===r?[]:landmarks(l).flatMap((p,i)=>p&&landmarks(r)[i]?[{a:p,b:landmarks(r)[i]}]:[]);
}
function nextFreeSlot(l,fallback=0){
 const i=Array.from({length:LANDMARK_LIMIT},(_,k)=>k).find(k=>!landmarks(l)[k]);
 if(i===undefined){alignAutoFull.add(l.id);alignSlots.set(l.id,fallback);return fallback}
 alignAutoFull.delete(l.id);alignSlots.set(l.id,i);return i
}
function slotFor(l){
 if(!l)return 0;
 return alignSlots.get(l.id)??nextFreeSlot(l);
}
function slotLayer(){
 return [current(),ref()].find(l=>l?.id===alignSlotLayerId)||current();
}
function loadPairs(resetSlot=true){
 pairs=sharedPairs();
 const l=resetSlot?current():slotLayer();
 alignSlotLayerId=l?.id??null;alignSlot=slotFor(l);
}
function seedLegacyPoints(){
 if(!s?.layers.length||s.layers.some(l=>Array.isArray(l.alignPoints)))return;
 const root=ref(),r=[];
 const old=Array.isArray(s.alignLinks)?s.alignLinks:[];
 for(const l of s.layers)if(l!==root){
  const edge=old.find(e=>e.a===l.id&&e.b===root.id||e.a===root.id&&e.b===l.id);
  const raw=edge?(edge.a===l.id?edge.points:edge.points.map(p=>({a:p.b,b:p.a}))):l.controlRef===root.id?l.control:null;
  if(!Array.isArray(raw)||!raw.length)continue;
  const out=[];
  for(const p of raw){
   if(![p?.a,p?.b].every(q=>q&&Number.isFinite(q.x)&&Number.isFinite(q.y)))continue;
   let i=r.findIndex(q=>Math.hypot(q.x-p.b.x,q.y-p.b.y)<5);
   if(i<0&&r.length<LANDMARK_LIMIT){i=r.length;r.push(p.b)}
   if(i>=0&&!out[i])out[i]=p.a;
  }
  if(out.length)l.alignPoints=Array.from(out,x=>x||null);
 }
 if(r.length)root.alignPoints=r;
}
function selectedSlot(index,l=slotLayer(),source=null){
 if(!l||!Number.isFinite(index))return;
 alignSlot=clamp(Math.trunc(index),0,LANDMARK_LIMIT-1);alignSlotLayerId=l.id;alignSlots.set(l.id,alignSlot);alignAutoFull.delete(l.id);
 const number=$('alignSlot');
 if(number&&number!==source)number.value=String(alignSlot+1);
 if($('alignSlotDown'))$('alignSlotDown').disabled=alignSlot===0;
 if($('alignSlotUp'))$('alignSlotUp').disabled=alignSlot===LANDMARK_LIMIT-1;
 if($('removeAlignPoint'))$('removeAlignPoint').disabled=!landmarks(l)[alignSlot];
 if(manager==='landmarks')drawLandmarkManager();
 draw();
}
function assignPoint(list,i,p){
 while(list.length<=i)list.push(null);list[i]=p;
 while(list.length&&list.at(-1)===null)list.pop();
}
function alignFlipMatrix(l){
 const [horizontal,vertical]=l.alignMirror||[false,false];return [horizontal?-1:1,0,0,vertical?-1:1,horizontal?l.width:0,vertical?l.height:0]
}
function alignLocalMatrix(l){return trans(l.alignViewMatrix||I,alignFlipMatrix(l))}
function alignDisplayView(l,x=0,y=0,w=W,h=H){
 return trans(viewport(l,x,y,w,h),alignLocalMatrix(l))
}
function alignFrame(l,left){
 if(l===ref()&&current()===l)return transform?.id===l.id&&transform.scope==='align'?alignLeft(l):alignDisplayView(l);
 return left?alignLeft(l):alignDisplayView(l,W/2,0,W/2,H);
}
function rotateAlignView(direction){
 const l=current();if(!l?.visible||gesture||transform||s.mode!=='align')return;
 const v=l.alignViewMatrix||I,c=Geo.map(v,{x:l.width/2,y:l.height/2}),si=direction>0?1:-1;
 const next=trans([0,si,-si,0,c.x+si*c.y,c.y-si*c.x],v);
 if(next.some(x=>!Number.isFinite(x)||Math.abs(x)>1e8))return;
 record(l,'event.alignViewRotate',{name:l.name});l.alignViewMatrix=next;touched('event.alignViewRotate',{name:l.name});paintUI()
}
function markLandmark(p){
 if(!p||!current()||s.mode!=='align'||transform||alignCrop||viaMode||alignPan)return false;
 const main=current(),root=ref(),left=main===root||p.x<W/2,l=left?main:root;
 const q=onPhoto(alignFrame(l,left),p,l);if(!q)return false;
 const n=slotFor(l),vars={n:n+1};if(alignAutoFull.has(l.id)){state('align.slotsFull',{},true);return false}record(l,'event.alignPoint',vars);
 l.alignPoints=landmarks(l).slice();assignPoint(l.alignPoints,n,q);
 nextFreeSlot(l,n);alignSlotLayerId=l.id;
 loadPairs(false);touched('event.alignPoint',vars);paintUI();return true;
}
function removeLandmark(l=slotLayer(),i=alignSlot){
 if(!landmarks(l)[i])return;
 const vars={n:i+1};
 record(l,'event.alignPointRemoved',vars);l.alignPoints=landmarks(l).slice();assignPoint(l.alignPoints,i,null);
 nextFreeSlot(l,i);if(l===current()||l===ref())alignSlotLayerId=l.id;
 loadPairs(false);touched('event.alignPointRemoved',vars);paintUI();
}
function mode(m){if(!MODES.includes(m)||s.mode===m)return;traceSelected=null;finishInkText(true,false);parkTransform();s.mode=m;alignCrop=false;rulerMode=false;rulerRecalibrate=false;routeStart=null;netPick=false;netSelection=[];resumeTransform();if(transform){inkTool=null;resetRouting()}else if(inkTool)ensureInkComparison();mask=m==='edit'&&!!current()?.previewMask;viaMode=false;alignPan=globalInkActive;pending=null;if(m==='align')loadPairs();else pairs=[];resetView(false);touched();paintUI()}
function active(id){
 if(!s?.layers.some(l=>l.id===id))return;
 if(globalInkActive){if(gesture)end(null,true);finishInkText(true,false);globalInkActive=false;traceSelected=null;resetRouting();if(id===s.active){resumeTransform();if(transform)inkTool=null;touched();paintUI();return}}
 if(id===s.active){if(s.mode==='wipe'&&ensureInkComparison()){touched();paintUI()}return}
 if(gesture)end(null,gesture.type!=='transform');
 traceSelected=null;resetRouting();finishInkText(true,false);parkTransform();s.active=id;alignCrop=false;cropWipe.peer=null;resumeTransform();
 if(transform){rulerMode=false;rulerRecalibrate=false;inkTool=null}
 ensureInkComparison();loadPairs();pending=null;mask=!!current()?.previewMask;touched();paintUI()
}
function selectGlobalInk(){
 if(!current()||globalInkActive)return;
 if(gesture)end(null,true);finishInkText(true,false);parkTransform();traceSelected=null;resetRouting();globalInkActive=true;alignCrop=false;viaMode=false;rulerMode=false;alignPan=true;editTool='move';
 if(!inkTool)inkTool='line';paintUI();C.focus({preventScroll:true});
}
function resetView(record=true){s.zoom=1;s.pan=[0,0];if(record){touched();draw()}}
function changeRef(id){if(id===s.reference)return;resetRouting();
 const other=s.layers.find(l=>l.id===id);if(!other)return;if(transform)finishTransform(true,false);let inv;try{inv=Geo.inverse(other.matrix)}catch{return fail(localizedError('reference.badTransform'))}
 const mul=(a,b)=>[a[0]*b[0]+a[2]*b[1],a[1]*b[0]+a[3]*b[1],a[0]*b[2]+a[2]*b[3],a[1]*b[2]+a[3]*b[3],a[0]*b[4]+a[2]*b[5]+a[4],a[1]*b[4]+a[3]*b[5]+a[5]];
 for(const l of s.layers)l.matrix=mul(inv,l.matrix);
 s.vias=s.vias.map(v=>({...v,...Geo.map(inv,v)}));
 if(s.ruler)s.ruler.frame=trans(inv,s.ruler.frame);
 if(s.ink)s.ink.frame=trans(inv,s.ink.frame);
 if(s.globalLayer?.ink)s.globalLayer.ink.frame=trans(inv,s.globalLayer.ink.frame);
 s.reference=id;alignSlot=0;timeline=[];head=0;loadPairs();resetView(false);touched('event.reference');paintUI()
}
function snapshot(l){return {nodes:structuredClone(l.nodes),closed:l.closed,previewMask:!!l.previewMask,matrix:l.matrix.slice(),registered:!!l.registered,control:structuredClone(l.control||[]),controlRef:l.controlRef||null,alignPoints:structuredClone(landmarks(l)),alignMirror:[...(l.alignMirror||[false,false])],alignViewMatrix:[...(l.alignViewMatrix||I)]}}
function selection(l=current()){return l&&selections.get(l.id)}
function restoreEdit(l,shot,points){
 const changed=JSON.stringify(landmarks(l))!==JSON.stringify(shot.alignPoints||[]);
 Object.assign(l,structuredClone(shot));if(changed)nextFreeSlot(l);if(points)selections.set(l.id,structuredClone(points));else selections.delete(l.id);
 if(l===current())mask=!!l.previewMask;if(s.mode==='align')loadPairs(false)
}
function appendHistory(step){
 timeline.splice(head);timeline.push(step);
 if(timeline.length>80)timeline.shift();head=timeline.length;
}
function record(l,key='event.anchorAdded',vars={}){
 appendHistory({id:l.id,key,vars,before:snapshot(l),beforeSelection:structuredClone(selection(l)||null)});
}
function snapshotVias(){return {items:structuredClone(s.vias),picked:[...picked]}}
function restoreVias(state){
 s.vias=structuredClone(state.items);
 picked.clear();for(const id of state.picked)picked.add(id);
}
function editVias(key,vars,apply){
 appendHistory({kind:'vias',key,vars,before:snapshotVias()});
 apply();touched(key,vars);paintUI();
}
function stepHistory(target,key='event.historyJump'){
 if(!s||target<0||target>timeline.length||target===head)return;
 traceSelected=null;resetRouting();
 if(gesture)end(null,true);
 transform=null;
 while(head>target){
  const step=timeline[--head];
  if(step.kind==='vias'){step.after=snapshotVias();restoreVias(step.before);continue}
  if(step.kind==='ruler'){step.after=structuredClone(s.ruler||null);restoreRuler(step.before);continue}
  if(step.kind==='ink'){const l=inkOwner(step.id);if(l){step.after=structuredClone(l.ink||null);restoreInk(l,step.before)}continue}
  if(step.kind==='alignment'){step.after=alignmentSnapshot();restoreAlignment(step.before);continue}
  const l=s.layers.find(x=>x.id===step.id);if(!l)continue;
  step.after=snapshot(l);step.afterSelection=structuredClone(selection(l)||null);
  restoreEdit(l,step.before,step.beforeSelection);
 }
 while(head<target){
  const step=timeline[head++];
  if(step.kind==='vias'){if(step.after)restoreVias(step.after);continue}
  if(step.kind==='ruler'){restoreRuler(step.after);continue}
  if(step.kind==='ink'){const l=inkOwner(step.id);if(l)restoreInk(l,step.after);continue}
  if(step.kind==='alignment'){if(step.after)restoreAlignment(step.after);continue}
  const l=s.layers.find(x=>x.id===step.id);
  if(l&&step.after)restoreEdit(l,step.after,step.afterSelection);
 }
 touched(key);paintUI()
}
function undo(redo=false){
 if(gesture){end(null,true);return}
 if(transform){finishTransform(false);return}
 const target=head+(redo?1:-1);if(target>=0&&target<=timeline.length&&target!==head)stepHistory(target,redo?'event.editRedo':'event.editUndo');
}
function closePath(){const l=current();if(!l||l.closed||l.nodes.length<3)return;record(l,'event.penClosed',{name:l.name});l.closed=true;mask=true;l.previewMask=true;editTool='move';if(alignCrop)alignPan=true;alignCrop=false;touched('event.penClosed',{name:l.name});paintUI()}
function setTool(tool){
 if(globalInkActive&&tool!=='move')return;
 finishInkText(true,false);
 if(transform)finishTransform(true,false);
 viaMode=false;rulerMode=false;rulerRecalibrate=false;inkTool=null;editTool=tool;const l=current();
 if(tool==='pen'&&l&&mask){mask=false;l.previewMask=false;touched()}
 paintUI()
}
function deselect(){
 const l=current();if(!selection(l))return;
 record(l,'event.selectionClear');selections.delete(l.id);touched('event.selectionClear');paintUI();
}
function selectionMask(){
 const l=current(),points=selection(l);if(!points?.length)return;
 record(l,'event.selectionMask');l.nodes=points.map(p=>({...p,dx:0,dy:0}));l.closed=true;l.previewMask=true;
 selections.delete(l.id);mask=true;editTool='move';if(alignCrop){alignCrop=false;alignPan=true}touched('event.selectionMask');paintUI()
}
function download(blob,name){const u=URL.createObjectURL(blob),a=el('a','');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),15000)}
function basename(n){return n.replace(/[\\/:*?"<>|]+/g,'_').slice(0,100)||'ReverseTrace'}
function crop(){const l=current(),image=l&&images.get(l.id);if(!l?.closed||!image)return;const c=el('canvas','');c.width=l.width;c.height=l.height;const x=c.getContext('2d');Geo.trace(x,l.nodes);x.clip();x.drawImage(image,0,0);c.toBlob(b=>b?download(b,basename(l.name.replace(/\.[^.]+$/,''))+T('crop.fileSuffix')):fail(localizedError('crop.pngFailed')),'image/png')}
function alignmentSnapshot(){
 return s.layers.map(l=>({id:l.id,matrix:l.matrix.slice(),registered:!!l.registered,control:structuredClone(l.control||[]),controlRef:l.controlRef||null,alignPoints:structuredClone(landmarks(l))}));
}
function restoreAlignment(shot){
 for(const {id,...data} of shot){const l=s.layers.find(x=>x.id===id);if(l){const changed=JSON.stringify(landmarks(l))!==JSON.stringify(data.alignPoints||[]);Object.assign(l,structuredClone(data));if(changed)nextFreeSlot(l)}}
 if(s.mode==='align')loadPairs(false);
}
function alignApply(){
 const l=current(),root=ref();if(!l||l===root||pairs.length<3||transform||alignCrop)return;
 const fit=Geo.fitAlignment(pairs);
 if(!fit)return fail(localizedError('align.invalid'));
 applyAlignmentFit(l,root,pairs,fit);
}
function applyAlignmentFit(l,root,matched,fit,auto=null){
 const m=trans(root.matrix,fit.m);
 if(m.some(v=>!Number.isFinite(v)||Math.abs(v)>1e8))return fail(localizedError('align.invalid'));
 const detail={n:matched.length,error:Number(fit.error.toFixed(2))};
 const key=auto?'event.autoApplied':'event.align';
 if(auto){
  appendHistory({kind:'alignment',key,vars:detail,before:alignmentSnapshot()});
  l.alignPoints=auto.next;root.alignPoints=auto.target;
  nextFreeSlot(l);nextFreeSlot(root);
 }else record(l,key,detail);
 l.matrix=m;l.registered=true;l.control=structuredClone(matched);l.controlRef=root.id;
 loadPairs(false);alignPan=false;viaMode=false;
 touched(key,detail);paintUI();state(fit.mirrored?'align.mirrorDone':'alignment.done');
}
function drawAlignmentFeedback(){
 const banner=$('alignmentFeedback'),l=current(),root=ref(),matched=sharedPairs(l,root),control=l?.control||[];
 const aligned=s?.mode==='align'&&!transform&&!alignCrop&&l!==root&&l?.registered&&l.controlRef===root?.id&&matched.length>=3&&matched.length===control.length&&matched.every(({a,b},i)=>a.x===control[i].a.x&&a.y===control[i].a.y&&b.x===control[i].b.x&&b.y===control[i].b.y);
 banner.hidden=!aligned;
 const label=aligned?T('align.appliedBanner',{n:matched.length})+(Geo.mirrored(l.matrix)?' · '+T('align.mirroredBadge'):''):'';
 if($('alignmentFeedbackText').textContent!==label)$('alignmentFeedbackText').textContent=label;
}
function alignPixels(l){
 const c=el('canvas',''),scale=Math.min(1,448/Math.max(l.width,l.height));
 c.width=Math.max(1,Math.round(l.width*scale));c.height=Math.max(1,Math.round(l.height*scale));
 const g=c.getContext('2d',{willReadFrequently:true});
 g.setTransform(c.width/l.width,0,0,c.height/l.height,0,0);
 if(l.closed&&l.nodes.length>=3){Geo.trace(g,l.nodes);g.clip()}
 g.drawImage(images.get(l.id),0,0);
 return {frame:g.getImageData(0,0,c.width,c.height),sx:l.width/c.width,sy:l.height/c.height};
}
function autoAlign(){
 const l=current(),peer=ref();if(!l||l===peer||transform||alignCrop||!images.has(l.id)||!images.has(peer.id))return;
 try{
  const a=alignPixels(l),b=alignPixels(peer),hits=Geo.detectAlignment(a.frame,b.frame);
  if(!hits)return fail(localizedError('align.noAuto'));
  const proposed=hits.map(p=>({a:{x:p.a.x*a.sx,y:p.a.y*a.sy},b:{x:p.b.x*b.sx,y:p.b.y*b.sy}}));
  const next=landmarks(l).slice(),target=landmarks(peer).slice();
  const rtol=Math.max(4,Math.max(peer.width,peer.height)*.007),ltol=Math.max(4,Math.max(l.width,l.height)*.007);
  for(const p of proposed){
   let i=target.findIndex(q=>q&&Math.hypot(q.x-p.b.x,q.y-p.b.y)<rtol);
   if(i<0){
    if(next.some(q=>q&&Math.hypot(q.x-p.a.x,q.y-p.a.y)<ltol))continue;
    i=Array.from({length:LANDMARK_LIMIT},(_,n)=>n).find(n=>!next[n]&&!target[n]);if(i===undefined)continue;
    assignPoint(target,i,p.b);
   }
   if(!next[i])assignPoint(next,i,p.a);
  }
  const matched=next.flatMap((p,i)=>p&&target[i]?[{a:p,b:target[i]}]:[]);
  const fit=Geo.fitAlignment(matched);
  if(!fit)return fail(localizedError('align.noAuto'));
  applyAlignmentFit(l,peer,matched,fit,{next,target});
 }catch(e){fail(e)}
}
function moveLayer(l,d){const i=s.layers.indexOf(l),n=i+d;if(n<0||n>=s.layers.length)return;s.layers.splice(i,1);s.layers.splice(n,0,l);touched('event.layerOrder');paintUI()}
function removeLayer(l){if(!confirm(T('layer.removeConfirm',{name:l.name})))return;
 const i=s.layers.indexOf(l);if(l===ref()&&s.layers.length>1)changeRef(s.layers.find(x=>x!==l).id);
 s.layers.splice(i,1);alignSlots.delete(l.id);alignAutoFull.delete(l.id);
 if(s.alignLinks)s.alignLinks=s.alignLinks.filter(e=>e.a!==l.id&&e.b!==l.id);
 images.delete(l.id);selections.delete(l.id);timeline=[];head=0;transform=null;if(s.active===l.id){resetRouting();s.active=s.layers[Math.min(i,s.layers.length-1)]?.id||null;}if(!s.layers.length){globalInkActive=false;s.reference=null;s.vias=[];delete s.ruler;delete s.ink;rulerMode=false;rulerRecalibrate=false;inkTool=null}s.compare=s.compare.map(id=>id===l.id?null:id);loadPairs();touched('event.layerRemoved',{name:l.name});paintUI()
}
function setPos(l,k,v){if(l.matrix[k]===v)return;record(l,'event.moveLayer',{name:l.name});l.matrix[k]=v;touched('event.moveLayer',{name:l.name});paintUI()}
function layerPositions(box){return new Map([...box.children].map(e=>[e.dataset.layer,e.getBoundingClientRect().top]))}
function animateLayerPositions(box,old){
 if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
 for(const e of box.children){const d=(old.get(e.dataset.layer)??e.getBoundingClientRect().top)-e.getBoundingClientRect().top;if(Math.abs(d)>1)e.animate([{transform:'translateY('+d+'px)'},{transform:'none'}],{duration:220,easing:'cubic-bezier(.22,.8,.3,1)'})}
}
function beginLayerDrag(e,l,row,handle){
 if(e.button!==0||layerDrag||gesture)return;
 const box=$('layers'),rows=[...box.children],from=rows.indexOf(row);
 if(from<0)return;
 layerDrag={session:s.id,id:l.id,row,handle,box,rows,from,to:from,pointer:e.pointerId,startY:e.clientY,lastY:e.clientY,startScroll:box.scrollTop,active:false,raf:0};
 handle.setPointerCapture(e.pointerId);
}
function updateLayerDrag(g,y){
 g.lastY=y;
 if(!g.active&&Math.abs(y-g.startY)<4)return;
 if(!g.active){
  g.active=true;dragId=g.id;g.box.dataset.dragging='true';g.row.classList.add('layer-dragging');
  for(const row of g.rows)for(const anim of row.getAnimations())anim.cancel();
 }
 const base=g.row.offsetTop,height=g.row.offsetHeight,first=g.rows[0].offsetTop,last=g.rows.at(-1).offsetTop;
 const dy=clamp(y-g.startY+g.box.scrollTop-g.startScroll,first-base,last-base),center=base+height/2+dy;
 let to=g.from;
 for(let i=0;i<g.rows.length;i++){const row=g.rows[i],middle=row.offsetTop+row.offsetHeight/2;if(i<g.from&&center<=middle+.5){to=i;break}if(i>g.from&&center>=middle-.5)to=i}
 const step=height+(parseFloat(getComputedStyle(g.box).rowGap)||0);
 g.to=to;g.row.style.transform='translateY('+dy+'px)';
 for(const [i,r] of g.rows.entries())if(i!==g.from){
  const d=to>g.from&&i>g.from&&i<=to?-step:to<g.from&&i>=to&&i<g.from?step:0;
  r.style.transform=d?'translateY('+d+'px)':'';
 }
}
function scrollLayerDrag(g){
 if(layerDrag!==g||!g.active)return;
 const bounds=g.box.getBoundingClientRect(),edge=Math.min(36,bounds.height/4),y=g.lastY;
 const speed=y<bounds.top+edge?-clamp((bounds.top+edge-y)/edge,0,1)*12:y>bounds.bottom-edge?clamp((y-bounds.bottom+edge)/edge,0,1)*12:0;
 if(speed){const before=g.box.scrollTop;g.box.scrollTop+=speed;if(g.box.scrollTop!==before)updateLayerDrag(g,y)}
 g.raf=requestAnimationFrame(()=>scrollLayerDrag(g));
}
function moveLayerDrag(e){
 const g=layerDrag;if(!g||e.pointerId!==g.pointer)return;
 if(s?.id!==g.session){finishLayerDrag(null,true);return}
 updateLayerDrag(g,e.clientY);
 if(g.active){e.preventDefault();if(!g.raf)g.raf=requestAnimationFrame(()=>scrollLayerDrag(g))}
}
function finishLayerDrag(e,cancel=false){
 const g=layerDrag;if(!g||e&&e.pointerId!==g.pointer)return;
 if(e&&g.active){const r=g.box.getBoundingClientRect();if(e.clientX<r.left-12||e.clientX>r.right+12||e.clientY<r.top-12||e.clientY>r.bottom+12)cancel=true;else updateLayerDrag(g,e.clientY)}
 const old=g.active?layerPositions(g.box):null;layerDrag=null;dragId=null;cancelAnimationFrame(g.raf);
 delete g.box.dataset.dragging;g.row.classList.remove('layer-dragging');
 for(const row of g.rows)row.style.removeProperty('transform');
 if(g.handle.hasPointerCapture(g.pointer))g.handle.releasePointerCapture(g.pointer);
 if(!g.active)return;
 suppressLayerClickUntil=performance.now()+250;
 const layer=s?.id===g.session?s.layers.find(l=>l.id===g.id):null;
 if(!cancel&&layer&&g.from!==g.to){
  layerDropPositions=old;moveLayer(layer,g.to-s.layers.indexOf(layer));
 }else if(old)animateLayerPositions(g.box,old);
}
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&layerDrag){e.preventDefault();e.stopImmediatePropagation();finishLayerDrag(null,true)}},true);
window.addEventListener('blur',()=>finishLayerDrag(null,true));
function drawGlobalLayer(){
 const box=$('globalInkLayer'),l=s.globalLayer;box.hidden=!s.layers.length;if(box.hidden)return;
 const eye=$('globalInkVisibility'),name=$('globalInkName');eye.title=T(l.visible?'layer.hide':'layer.show');eye.setAttribute('aria-label',eye.title);eye.setAttribute('aria-pressed',String(l.visible));eye.replaceChildren(svgIcon(l.visible?'eye':'eyeOff'));
 eye.onclick=()=>{l.visible=!l.visible;touched();paintUI();eye.focus({preventScroll:true})};
 name.textContent=T('layer.globalInk');name.title=T('layer.globalInkHint');name.setAttribute('aria-pressed',String(globalInkActive));name.onclick=selectGlobalInk;
}
function drawLayers(){
 drawGlobalLayer();
 const box=$('layers'),scrollTop=box.scrollTop,old=layerDropPositions||layerPositions(box);
 layerDropPositions=null;
 const existing=new Map([...box.children].map(e=>[e.dataset.layer,e]));
 // Keep the click target stable during redraws, including while an ink
 // gesture is being completed or another control changes.
 for(const [i,l] of s.layers.entries()){
  let b=existing.get(l.id);
  if(!b){
   const name=button('',null);name.className='layer-name';
   const show=button('',null);show.className='layer-visibility';
   const handle=button('⠿',null);handle.className='layer-reorder';handle.draggable=false;
   b=row(handle,show,name);b.className='layer';b.dataset.layer=l.id;
  }
  existing.delete(l.id);
  const [handle,show,name]=b.children;
  show.id='visibility-'+l.id;show.title=l.visible?T('layer.hide'):T('layer.show');
  show.setAttribute('aria-pressed',String(l.visible));show.setAttribute('aria-label',show.title);show.replaceChildren(svgIcon(l.visible?'eye':'eyeOff'));
  show.onclick=e=>{e.stopPropagation();l.visible=!l.visible;if(l===current()){if(!l.visible&&transform)parkTransform();else if(l.visible)resumeTransform()}touched();paintUI();show.focus({preventScroll:true})};
  name.textContent=l.name;name.title=l.name;name.setAttribute('aria-pressed',String(l.id===s.active&&!globalInkActive));b.dataset.active=String(l.id===s.active&&!globalInkActive);
  b.onclick=e=>{if(e.target.closest('.layer-visibility')||dragId||performance.now()<suppressLayerClickUntil&&e.target.closest('.layer-reorder'))return;active(l.id)};
  handle.title=T('layer.reorder');
  handle.onpointerdown=e=>beginLayerDrag(e,l,b,handle);handle.onpointermove=moveLayerDrag;handle.onpointerup=e=>finishLayerDrag(e);
  handle.onpointercancel=e=>finishLayerDrag(e,true);handle.onlostpointercapture=e=>{if(layerDrag?.pointer===e.pointerId)finishLayerDrag(e,true)};
  handle.onkeydown=e=>{if(e.key==='ArrowUp'||e.key==='ArrowDown'){e.preventDefault();moveLayer(l,e.key==='ArrowUp'?-1:1);handle.focus({preventScroll:true})}};
  if(box.children[i]!==b)box.insertBefore(b,box.children[i]||null);
 }
 for(const b of existing.values())b.remove();
 box.scrollTop=scrollTop;
 const reordered=old.size===s.layers.length&&s.layers.every(l=>old.has(l.id))&&[...old.keys()].some((id,i)=>id!==s.layers[i].id);
 if(reordered)animateLayerPositions(box,old);
 const l=current(),t=$('layerTools');t.replaceChildren();if(!l)return;
 if(globalInkActive){const g=s.globalLayer;t.append(slider(T('layer.opacity'),0,1,.01,g.opacity,v=>{g.opacity=v;touched();draw()}));return}
 const review=l.agentReview;if(review&&(review.crop==='review'||review.alignment==='review'))t.append(el('small',[review.crop==='review'?T('layer.agentCropReview'):'',review.alignment==='review'?T('layer.agentAlignReview'):''].filter(Boolean).join(' · ')));
 t.append(
  row(localizedEditButton('reference','layer.setReference',()=>changeRef(l.id),{disabled:l===ref()}),localizedEditButton('delete','layer.remove',()=>removeLayer(l))),
  slider(T('layer.opacity'),0,1,.01,l.opacity,v=>{l.opacity=v;touched();draw()}));
 if(l!==ref()&&s.mode==='wipe')for(const [k,label] of [[4,T('layer.offsetX')],[5,T('layer.offsetY')]]){
  const n=el('input','');n.type='number';n.value=+l.matrix[k].toFixed(2);n.step='0.25';n.setAttribute('aria-label',label);n.onchange=()=>{if(Number.isFinite(n.valueAsNumber))setPos(l,k,clamp(n.valueAsNumber,-1e6,1e6));else n.value=l.matrix[k]};n.size=6; t.append(row(el('label',label),n))
 }
}
const ICONS={
 reset:[['path','M4 10a8 8 0 1 1 1 7M4 4v6h6']],
 reference:[['circle',{cx:12,cy:12,r:7}],['circle',{cx:12,cy:12,r:2.4}],['path','M12 2v3m0 14v3M2 12h3m14 0h3']],
 import:[['path','M12 20V8m-4 4 4-4 4 4M4 8V4h16v4']],
 mirrorHorizontal:[['path','M12 3v18M9 5 3 18h6zm6 0 6 13h-6z']],
 mirrorVertical:[['path','M3 12h18M5 9h13L5 3zm0 6h13L5 21z']],
 wipe:[['path','M3 5h18v14H3zm9 0v14m-3-7H6m9 0h3']],
 move:[['path','M12 3v18M3 12h18m-12-6 3-3 3 3m-6 12 3 3 3-3M6 9l-3 3 3 3m12-6 3 3-3 3']],
 eye:[['path','M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6z'],['circle',{cx:12,cy:12,r:2.6}]],
 eyeOff:[['path','M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6z'],['path','m8 8 8 8m0-8-8 8']],
 pen:[['path','M12 2 5 9l1 7 6 6 6-6 1-7-7-7zm0 20v-9'],['circle',{cx:12,cy:11,r:2}]],
 lasso:[['path','M9 15.5C5 15 3 13.4 3 10.5 3 7 7 4 12 4s9 2.5 9 6-3.6 5.5-8.5 5.5H9zm0 0c-2 1-3 2.5-2 4s3 1 4 .1c1.5-1.4 1.7-2.7 1.5-4.1'],['path','M7 19.5C6 21 4.5 22 3 22']],
 marquee:[['rect',{x:3,y:5,width:18,height:14,'stroke-dasharray':'2.2 2.2'}]],
 transform:[['path','M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6']],
 image:[['path','M3 5h18v14H3zM4 16l5-5 3 3 3-4 5 6m-4-7h.01']],
 mask:[['path','M4 4h16v16H4zM12 7a5 5 0 1 0 0 10 5 5 0 1 0 0-10z']],
 delete:[['path','M4 7h16m-13 0 1 13h8l1-13M9 7V4h6v3m-4 3v7m2-7v7']],
 undo:[['path','M9 5 4 10l5 5m-5-5h10a6 6 0 0 1 6 6v2']],
 redo:[['path','m15 5 5 5-5 5m5-5H10a6 6 0 0 0-6 6v2']],
 align:[['path','M3 7h6v6H3zm12 6h6v6h-6zM9 10l6 6']],
 layer:[['path','m12 4 9 5-9 5-9-5 9-5zm-9 9 9 5 9-5m-18 4 9 5 9-5']],
 via:[['circle',{cx:12,cy:12,r:6}],['path','M12 2v5m0 10v5M2 12h5m10 0h5']],
 ruler:[['path','M3 15 15 3l6 6L9 21zM7 11l3 3m1-7 3 3m1-7 3 3']],
 line:[['path','M4 20 20 4']],
 brush:[['path','M3 17 2 22l5-1L20.5 7.5a2 2 0 0 0 0-2.83L19.33 3.5a2 2 0 0 0-2.83 0L3 17ZM14 6l4 4M3 17l4 4M5 19 16 8']],
 eraser:[['path','M4 15 14 4a2 2 0 0 1 3 0l4 4a2 2 0 0 1 0 3l-9 10H9l-5-5zm5-5 7 7M12 21h10']],
 text:[['path','M4 6V3h16v3M12 3v18m-4 0h8']],
 check:[['path','m5 12 4 4L19 6']],
 rotateLeft:[['path','M8 4 3 9l5 5M3 9h10a7 7 0 1 1-6 10']],
 rotateRight:[['path','m16 4 5 5-5 5M21 9H11a7 7 0 1 0 6 10']],
 right:[['path','m9 6 6 6-6 6']],
 up:[['path','m6 15 6-6 6 6']],
 down:[['path','m6 9 6 6 6-6']],
 close:[['path','M6 6l12 12M18 6 6 18']],
 export:[['path','M12 3v12m-4-4 4 4 4-4m-12 5v4h16v-4']],
 sun:[['circle',{cx:12,cy:12,r:4}],['path','M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11 1.5 1.5M5 19l1.5-1.5m11-11L19 5']],
 moon:[['path','M20.8 15.1A9 9 0 0 1 8.9 3.2 9 9 0 1 0 20.8 15.1Z']],
 note:[['path','M6 3h9l4 4v14H6zM14 3v5h5M9 12h7m-7 4h7']]
};
function svgIcon(kind){
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');
 for(const [k,v] of Object.entries({viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':'1.45','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))svg.setAttribute(k,v);
 for(const [tag,attrs] of ICONS[kind]){const shape=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(typeof attrs==='string'?{d:attrs}:attrs))shape.setAttribute(k,v);svg.append(shape)}
 return svg
}
const TOOL_KEYS={move:'M',align:'A',pen:'P',lasso:'L',marquee:'R',transform:'T',via:'V',ruler:'U',brush:'B',eraser:'E',text:'X'};
function toolIcon(name,fn,pressed,{labelKey,disabled=false}={}){
 const label=T(labelKey||{move:'edit.move',align:'align.pointsTool',pen:'edit.pen',lasso:'edit.lasso',marquee:'edit.marquee',transform:'edit.transform',via:'via.add',ruler:'ruler.tool',brush:'ink.brush',eraser:'ink.eraser',text:'ink.text'}[name]),b=button('',fn,{id:'tool-'+name,title:label,pressed,disabled});
 b.className='tool-icon';b.setAttribute('aria-label',label);b.setAttribute('aria-keyshortcuts',TOOL_KEYS[name]);
 b.append(svgIcon(name));return b
}
function historyIcon(key){
 const kind={
  'edit.original':'image','event.created':'image','event.photos':'image','event.photosSingle':'image','event.restored':'image',
  'event.lasso':'lasso','event.marquee':'marquee','event.selectionMask':'mask','event.selectionClear':'marquee',
  'event.mirrorHorizontal':'mirrorHorizontal','event.mirrorVertical':'mirrorVertical',
  'event.freeTransform':'transform','event.alignViewTransform':'transform','event.alignViewRotate':'rotateRight','event.moveLayer':'move','event.align':'align','event.reference':'align','event.autoApplied':'align','event.alignPoint':'align','event.alignPointRemoved':'delete',
  'event.penClosed':'pen','event.anchorAdded':'pen','event.anchorMoved':'pen','event.anchorRemoved':'pen',
  'event.cleared':'delete','event.layerRemoved':'delete','event.viaDeleted':'delete','event.viaAdded':'via','event.viaShown':'eye','event.viaHidden':'eyeOff','event.viaRenamed':'note',
  'event.layerOrder':'layer','event.editUndo':'undo','event.penUndo':'undo','event.editRedo':'redo','event.penRedo':'redo',
  'event.rulerCalibrated':'ruler','event.rulerMeasured':'ruler','event.rulerCleared':'delete','event.rulerHidden':'eyeOff','event.rulerShown':'eye','event.rulerDeleted':'delete','event.inkStroke':'brush','event.inkLine':'line','event.traceMoved':'move','event.traceDeleted':'delete','event.traceProperties':'note','event.netCreate':'via','event.netRename':'note','event.netDelete':'delete','event.netAssign':'align','event.netUnassign':'via','event.inkErased':'eraser','event.inkText':'text','event.historyJump':'note','event.suggestion':'mask','event.agentReview':'mask','event.agentReviewSingle':'mask'
 }[key]||'note';
 return svgIcon(kind)
}
function historyText(icon,label){
 const span=el('span',label);span.className='history-label';
 return [icon,span]
}
function editGroup(className,...children){const g=el('div','');g.className='edit-group '+className;g.append(...children);return g}
// Reserve space for both translations without exposing duplicate accessible labels.
function reserveLabel(label,...keys){return reserveCopy(label,keys.flatMap(key=>['en','zh-CN'].map(lang=>T(key,{},lang))))}
function reserveCopy(label,measurements){
 if(!measurements.length)return label;
 const wrap=el('span','');wrap.className='stable-copy';
 const variants=new Set(measurements);
 wrap.append(label);
 for(const text of variants){
  const sample=el('span',text);sample.className='copy-measure';sample.setAttribute('aria-hidden','true');wrap.append(sample);
 }
 return wrap;
}
for(const label of document.querySelectorAll('.workbench-shell button > [data-i18n]')){
 const parent=label.parentNode,next=label.nextSibling;
 parent.insertBefore(reserveLabel(label,label.dataset.i18n),next);
}
function localizedEditButton(icon,key,fn,opts={}){
 return editButton(icon,T(key),fn,{...opts,copyKeys:opts.copyKeys||[key]});
}
function editButton(icon,label,fn,opts={}){
 const b=button('',fn,{...opts,title:opts.title||label});
 b.className='edit-control'+(opts.emphasis?' '+opts.emphasis:'');b.setAttribute('aria-label',label);
 b.append(svgIcon(icon),reserveLabel(el('span',label),...(opts.copyKeys||[])));return b
}
function drawHistory(){
 const box=$('editStates');box.replaceChildren();
 const list=[{key:'edit.original',vars:{}},...timeline];
 list.forEach((step,i)=>{
  const item=el('li',''),label=T(step.key,step.vars),b=button('',()=>stepHistory(i),{title:label});b.append(...historyText(historyIcon(step.key),label));
  if(i===head)b.setAttribute('aria-current','step');if(i>head)b.className='future';item.append(b);box.append(item)
 });
 const selected=box.querySelector('[aria-current=step]');const body=$('historyBody');
 if(selected&&!body.hidden&&(selected.offsetTop<body.scrollTop||selected.offsetTop+selected.offsetHeight>body.scrollTop+body.clientHeight))body.scrollTop=Math.max(0,selected.offsetTop-body.clientHeight+selected.offsetHeight);
}
// Ruler coordinates live in a stable calibration plane, not in screen pixels.
function restoreRuler(shot){if(shot)s.ruler=structuredClone(shot);else delete s.ruler;rulerRecalibrate=false}
function editRuler(key,apply){
 appendHistory({kind:'ruler',key,before:structuredClone(s.ruler||null)});
 apply();touched(key);paintUI()
}
function setRulerTool(enabled=true){
 if(globalInkActive||!current()||s.mode==='stack'||gesture||rulerMode===enabled)return;
 finishInkText(true,false);
 if(transform)finishTransform(true,false);
 rulerMode=enabled;rulerRecalibrate=false;viaMode=false;alignCrop=false;inkTool=null;
 if(s.mode==='align')alignPan=true;
 else if(s.mode==='edit')editTool='move';
 paintUI()
}
function rulerLength(a,b){return Math.hypot(b.x-a.x,b.y-a.y)}
function rulerValue(seg){return s.ruler?rulerLength(seg.a,seg.b)*s.ruler.scale:null}
function rulerText(seg){
 const value=rulerValue(seg);
 return value===null||rulerRecalibrate&&seg===gesture?T('ruler.referenceLine'):I18n.number(value,{maximumSignificantDigits:7,useGrouping:false})
}
function rulerViews(){return planeViews(s.ruler?.frame||I)}
function planeViews(frame){
 const l=current(),root=ref();
 if(s.mode!=='align')return [{v:trans(viewport(root),frame),left:0,right:W}];
 const panes=l===root?[[l,true,0,W]]:[[l,true,0,W/2],[root,false,W/2,W]];
 return panes.flatMap(([layer,left,x,right])=>{
  try{return [{v:trans(alignFrame(layer,left),trans(Geo.inverse(layer.matrix),frame)),left:x,right}]}catch{return []}
 })
}
function drawRulerSegment(seg,v,text){
 const a=Geo.map(v,seg.a),b=Geo.map(v,seg.b),dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy);
 if(d<.01)return;
 const nx=-dy/d,ny=dx/d,mid={x:(a.x+b.x)/2,y:(a.y+b.y)/2};
 ctx.save();ctx.lineCap='round';
 for(const [color,width] of [['#101820',4],['#ffd46b',1.7]]){
  ctx.strokeStyle=color;ctx.lineWidth=width;ctx.beginPath();
  ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);
  for(const p of [a,b]){ctx.moveTo(p.x-5*nx,p.y-5*ny);ctx.lineTo(p.x+5*nx,p.y+5*ny)}
  ctx.stroke()
 }
 ctx.font='bold 13px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
 const tw=ctx.measureText(text).width+14,x=mid.x+nx*15,y=mid.y+ny*15;
 ctx.fillStyle='#17212cee';ctx.fillRect(x-tw/2,y-10,tw,20);ctx.fillStyle='#ffe493';ctx.fillText(text,x,y);
 ctx.restore()
}
function drawRulers(){
 const views=rulerViews(),lines=s.ruler?.lines||[];
 for(const view of views){
  ctx.save();rect(view.left,0,view.right-view.left,H);
  for(const seg of lines)if(seg.visible!==false)drawRulerSegment(seg,view.v,I18n.number(rulerValue(seg),{maximumSignificantDigits:7,useGrouping:false}));
  if(gesture?.type==='ruler'&&gesture.view.left===view.left)drawRulerSegment(gesture,gesture.view.v,rulerText(gesture));
  if(rulerCandidate)drawRulerSegment(rulerCandidate.seg,view.v,T('ruler.referenceLine'));
  ctx.restore()
 }
}
function addRulerLine(g){
 const seg={a:g.a,b:g.b},pixels=rulerLength(seg.a,seg.b);
 if(!Number.isFinite(pixels)||pixels<=0||rulerLength(Geo.map(g.view.v,seg.a),Geo.map(g.view.v,seg.b))<3)return;
 if((s.ruler?.lines.length||0)>=RULER_LIMIT){state('ruler.limit',{n:RULER_LIMIT},true);return}
 if(!s.ruler||rulerRecalibrate){
  rulerCandidate={seg,pixels,session:s.id};const input=$('rulerValue');
  input.value='';$('rulerError').hidden=true;$('rulerDialog').showModal();input.focus();return
 }
 if(!Number.isFinite(pixels*s.ruler.scale)){state('ruler.invalid',{},true);return}
 editRuler('event.rulerMeasured',()=>s.ruler.lines.push(seg))
}
// Each layer owns its ink in original-image coordinates. Legacy global annotations
// are attached to the layer that was active when that project was last saved.
function migrateLegacyInk(){
 if(!s.ink)return;
 for(const l of [current(),ref(),...s.layers].filter(Boolean)){
  if(l.ink)continue;
  try{l.ink={...s.ink,frame:trans(Geo.inverse(l.matrix),s.ink.frame),items:s.ink.items};delete s.ink;touched();return}catch{}
 }
}
function restoreInk(l,shot){if(shot)l.ink=structuredClone(shot);else delete l.ink}
function editInk(key,items,l=inkTarget(),nets=l?.ink?.nets||[]){
 if(!l||inkOwner(l.id)!==l)return false;
 if(!Ink.fits([...s.layers,s.globalLayer].filter(Boolean).flatMap(x=>x===l?items:x.ink?.items||[]))){state('ink.limit',{},true);return false}
 appendHistory({kind:'ink',id:l.id,key,before:structuredClone(l.ink||null)});
 l.ink={frame:l.ink?.frame||I.slice(),items,...(nets.length?{nets:[...nets]}:{})};touched(key);paintUI();return true
}
function ensureInkComparison(){
 if(!globalInkActive&&s.mode==='wipe'&&current()?.visible&&!compareLayers().includes(current())){s.compare[0]=current().id;return true}
 return false;
}
function setInkTool(tool){
 if(!current()||gesture)return;
 finishInkText(true,false);
 if(transform)finishTransform(true,false);
 resetRouting();
 inkTool=inkTool===tool?null:tool;rulerMode=false;rulerRecalibrate=false;viaMode=false;alignCrop=false;
 if(s.mode==='align')alignPan=true;else if(s.mode==='edit')editTool='move';
 if(inkTool)ensureInkComparison();paintUI()
}
function globalInkViews(frames=null,all=false){
 const l=s.globalLayer,root=ref();if(!l?.visible||!root)return [];
 const frame=l.ink?.frame||I;
 if(s.mode==='stack'){
  const list=(frames??stackFrames(root)).slice().sort((a,b)=>s.layers.indexOf(a.l)-s.layers.indexOf(b.l));
  const order=Geo.stackOrder(list,s.orbit[1]);if(!order.length)order.push({l:root,base:stackBase(root,Math.max(1,s.layers.length),0)});const front=order.at(-1);
  return (all?order:front?[front]:[]).map(a=>({v:trans(a.base,frame),left:0,right:W,editable:Math.abs(Math.sin(s.orbit[1]))>=.06,layer:a.l}));
 }
 return planeViews(frame);
}
function inkViews(frames=null){
 if(globalInkActive)return globalInkViews(frames);
 const l=current(),root=ref();if(!l?.visible||!root)return [];
 const frame=l.ink?.frame||I,m=s.mode;
 if(m==='stack'){
  const plane=(frames??stackFrames(root)).find(x=>x.l===l);return plane?[{v:trans(trans(plane.base,l.matrix),frame),left:0,right:W,editable:Math.abs(Math.sin(s.orbit[1]))>=.06}]:[]
 }
 if(m==='align')return [{v:trans(alignFrame(l,true),frame),left:0,right:l===root?W:W/2}];
 const v=trans(m==='edit'?editView(l):trans(viewport(root),l.matrix),frame);
 if(m==='edit')return [{v,left:0,right:cropWipeLayer(l)?W*cropWipe.split:W}];
 if(m==='wipe'){
  const [a,b]=compareLayers(),split=W*s.wipe;
  if(a===l&&b===l)return [{v,left:0,right:W}];
  if(a===l)return [{v,left:0,right:split}];if(b===l)return [{v,left:split,right:W}];return []
 }
 return [{v,left:0,right:W}]
}
function inkScale(v){return Math.max(.01,(Math.hypot(v[0],v[1])+Math.hypot(v[2],v[3]))/2)}
function inkTextLayout(item){
 const p=item.at,size=item.size,rows=item.text.split('\n');
 ctx.font=size+'px system-ui';const spacing=size*1.25;
 const w=Math.max(1,...rows.map(line=>ctx.measureText(line).width));
 return {p,size,rows,spacing,box:{x:p.x,y:p.y,w,h:rows.length*spacing}}
}
function drawInkItem(item,v){
 ctx.save();ctx.transform(...v);ctx.lineCap='round';ctx.lineJoin='round';ctx.strokeStyle=item.color;ctx.fillStyle=item.color;
 if(item.kind==='stroke'){
  const p=item.points;ctx.lineWidth=item.size;ctx.beginPath();
  if(p.length===1){ctx.arc(p[0].x,p[0].y,item.size/2,0,2*Math.PI);ctx.fill()}
  else{ctx.moveTo(p[0].x,p[0].y);for(const q of p.slice(1))ctx.lineTo(q.x,q.y);ctx.stroke()}
 }else{
  const {p,size,rows,spacing}=inkTextLayout(item);ctx.textAlign='left';ctx.textBaseline='top';
  ctx.strokeStyle='#111c';ctx.lineWidth=Math.max(.5,size*.095);
  for(const [i,line] of rows.entries()){ctx.strokeText(line,p.x,p.y+i*spacing);ctx.fillText(line,p.x,p.y+i*spacing)}
 }
 ctx.restore()
}
function drawNetLabels(items,view){
 const placed=[];ctx.save();ctx.textAlign='center';ctx.textBaseline='middle';ctx.lineJoin='round';
 for(const item of items){
  if(!item.route||!item.net)continue;
  const points=item.points.map(p=>Geo.map(view.v,p)),lengths=points.slice(1).map((p,i)=>Math.hypot(p.x-points[i].x,p.y-points[i].y));
  const total=lengths.reduce((a,b)=>a+b,0);let target=total/2,a=points[0],angle=0,displayWidth=item.size*inkScale(view.v);
  const [m00,m10,m01,m11]=view.v,det=Math.abs(m00*m11-m01*m10);
  for(let i=0;i<lengths.length;i++){
   if(lengths[i]&&target<=lengths[i]){
    const t=target/lengths[i];a={x:points[i].x+(points[i+1].x-points[i].x)*t,y:points[i].y+(points[i+1].y-points[i].y)*t};
    angle=Math.atan2(points[i+1].y-points[i].y,points[i+1].x-points[i].x);
    // Perpendicular screen thickness of the same transformed stroke, including nonuniform projection.
    const src=item.points[i],dst=item.points[i+1];
    displayWidth=item.size*det*Math.hypot(dst.x-src.x,dst.y-src.y)/lengths[i];break
   }target-=lengths[i]
  }
  if(angle>Math.PI/2)angle-=Math.PI;else if(angle<-Math.PI/2)angle+=Math.PI;
  if(a.x<view.left||a.x>view.right||a.y<0||a.y>H)continue;
  const size=Math.max(2,displayWidth*.82);ctx.font='600 '+size+'px ui-monospace,monospace';
  const w=ctx.measureText(item.net).width,h=size+2;
  const bw=Math.abs(Math.cos(angle))*w+Math.abs(Math.sin(angle))*h,bh=Math.abs(Math.sin(angle))*w+Math.abs(Math.cos(angle))*h,x=a.x-bw/2,y=a.y-bh/2;
  if(placed.some(q=>q.x<x+bw+2&&q.x+q.w+2>x&&q.y<y+bh+2&&q.y+q.h+2>y))continue;
  placed.push({x,y,w:bw,h:bh});ctx.save();ctx.translate(a.x,a.y);ctx.rotate(angle);
  const c=parseInt(item.color.slice(1),16),lum=.2126*(c>>16&255)+.7152*(c>>8&255)+.0722*(c&255),dark=lum>155;
  ctx.fillStyle=dark?'#101820':'#ffffff';ctx.strokeStyle=dark?'rgba(255,255,255,.8)':'rgba(0,0,0,.85)';ctx.lineWidth=Math.max(.3,size*.11);
  ctx.strokeText(item.net,0,0);ctx.fillText(item.net,0,0);ctx.restore()
 }
 ctx.restore()
}
function drawInk(l,views,opacity=l.opacity){
 if(!l?.visible)return;
 const active=l===inkTarget(),g=active&&gesture?.layer===l.id?gesture:null,items=g?.type==='inkErase'||g?.type==='traceMove'?g.items:l.ink?.items||[],selected=active?selectedTrace():null;
 const preview=g?.type==='inkStroke'?g.item:null;
 if(!items.length&&!preview&&!(active&&(inkTool==='eraser'||inkTool==='line')))return;
 for(const view of views){
  ctx.save();rect(view.left,0,view.right-view.left,H);ctx.globalAlpha=opacity;
  for(const [i,item] of items.entries()){
   if(selected?.indices.includes(i)||active&&routingTool()&&item.route&&(netSelection.includes(i)||activeNet&&item.net===activeNet)){
    ctx.save();ctx.globalAlpha*=.38;drawInkItem({...item,color:'#65d9ff',size:item.size+6/inkScale(view.v)},view.v);ctx.restore()
   }
   drawInkItem(item,view.v);
   if(selected?.indices.includes(i)){
    for(const endpoint of [item.points[0],item.points.at(-1)]){
     const q=Geo.map(view.v,endpoint);ctx.fillStyle='#65d9ff';ctx.fillRect(q.x-3,q.y-3,6,6);ctx.strokeStyle='#172231';ctx.lineWidth=1;ctx.strokeRect(q.x-3,q.y-3,6,6)
    }
   }
  }
  drawNetLabels(items,view);
  ctx.globalAlpha=1; // Keep the uncommitted drawing and editing cursor usable at zero opacity.
  if(preview)drawInkItem(preview,view.v);
  if(active&&view.editable!==false&&inkTool==='line'&&routeStart?.layer===l?.id){
   const q=cursor&&cursor.x>=view.left&&cursor.x<view.right&&cursor.y>=0&&cursor.y<H?routePoint(view,cursor).point:null;
   if(q){ctx.save();ctx.globalAlpha=.65;drawInkItem({kind:'stroke',color:inkOptions.brushColor,size:inkOptions.brushSize,points:[routeStart.point,q]},view.v);ctx.restore()}
   const a=Geo.map(view.v,routeStart.point);dot(a,'#65d9ff',4)
  }
  if(active&&view.editable!==false&&inkTool==='eraser'&&cursor&&cursor.x>=view.left&&cursor.x<view.right&&!gesture){
   try{
    const a=inkPoint(view,cursor);ctx.save();ctx.transform(...view.v);ctx.beginPath();ctx.arc(a.x,a.y,inkOptions.eraserSize/2,0,2*Math.PI);
    ctx.strokeStyle='#181818';ctx.lineWidth=3/inkScale(view.v);ctx.stroke();ctx.strokeStyle='#fff';ctx.lineWidth=1/inkScale(view.v);ctx.stroke();ctx.restore()
   }catch{}
  }
  ctx.restore()
 }
}
function paintInkLayer(l,photoView,cut,opacity=l.opacity,left=0,right=W,editable=true){
 if(!l.visible)return;
 photo(l,photoView,cut,opacity);drawInk(l,[{v:trans(photoView,l.ink?.frame||I),left,right,editable}],opacity);
}
function inkPoint(view,p){return Geo.map(Geo.inverse(view.v),{x:clamp(p.x,view.left,view.right),y:clamp(p.y,0,H)})}
function eraseInk(g,q){
 const out=[];let changed=false;
 const a=g.last,b=q,r=g.radius;
 for(const item of g.items){
  if(item.kind==='stroke'){
   const pieces=Ink.cutStroke(item.points,a,b,r+item.size/2);
   if(pieces.length===1&&pieces[0]===item.points)out.push(item);
   else{changed=true;for(const points of pieces)out.push({...item,points})}
  }else{
   ctx.save();const {box}=inkTextLayout(item);ctx.restore();
   if(Ink.segmentHitsBox(a,b,box,r))changed=true;else out.push(item)
  }
 }
 if(changed&&Ink.fits(out)){g.items=out;g.changed=true}
 g.last=q
}
function placeInkBubble(){
 const bubble=$('inkTextBubble'),g=inkTextCandidate;
 if(!g||g.session!==s?.id||g.layer!==inkTarget()?.id||inkTool!=='text'){bubble.hidden=true;return}
 const view=inkViews().find(v=>v.left===g.viewLeft)||inkViews()[0];if(!view){bubble.hidden=true;return}
 const p=Geo.map(view.v,g.at);bubble.hidden=false;
 const width=bubble.offsetWidth,height=bubble.offsetHeight;
 bubble.style.left=clamp(p.x+8,4,Math.max(4,W-width-4))+'px';
 bubble.style.top=clamp(p.y+8,4,Math.max(4,H-height-4))+'px'
}
function finishInkText(commit=true,refocus=true){
 const g=inkTextCandidate;if(!g)return;
 const text=$('inkTextValue').value.trim();inkTextCandidate=null;$('inkTextBubble').hidden=true;
 const l=s?.id===g.session?inkOwner(g.layer):null;
 if(commit&&l&&text&&text.length<=Ink.LIMITS.text){
  const {at,color,size}=g;editInk('event.inkText',[...(l.ink?.items||[]),{kind:'text',at,color,size,text}],l)
 }
 if(refocus)C.focus({preventScroll:true})
}
function beginTraceMove(p,l,clickCount=1){
 const view=inkViews().find(v=>p.x>=v.left&&p.x<v.right);
 const items=l.ink?.items||[],hit=view&&Ink.nearestRoute(items,inkPoint(view,p),7/inkScale(view.v),true);
 if(!hit){if(traceSelected){traceSelected=null;draw()}return false}
 const previous=selectedTrace(),single=clickCount>=2||!!(previous?.single&&previous.index===hit.index);
 const selected=selectTrace(l,hit.index,single);
 gesture={type:'traceMove',layer:l.id,index:hit.index,indices:selected.indices,originals:selected.originals,single,clickCount,items:[...items],view,p,start:inkPoint(view,p),moved:false};
 draw();return true
}
function updateTraceMove(g,p){
 if(!g.moved&&Math.hypot(p.x-g.p.x,p.y-g.p.y)<2)return;
 g.moved=true;const a=inkPoint(g.view,p),dx=a.x-g.start.x,dy=a.y-g.start.y;
 for(const [k,i] of g.indices.entries()){const item=g.originals[k];g.items[i]={...item,points:item.points.map(q=>({x:q.x+dx,y:q.y+dy}))}}
}
function finishTraceMove(g,e,cancel){
 if(!cancel&&e)updateTraceMove(g,point(e));
 const l=inkTarget();
 if(!cancel&&l?.id===g.layer&&g.indices.every((i,k)=>l.ink?.items[i]===g.originals[k])){
  if(!g.moved){selectTrace(l,g.index,g.clickCount>=2)}
  else{
   let items=g.items,conflict=null;
   for(const i of g.indices){const next=Ink.reconcileRoute(items,i);if(next.conflict){conflict=next.conflict;break}items=next.items}
   if(conflict)state('net.conflict',{names:conflict.join(' / ')},true);
   else if(editInk('event.traceMoved',items,l))selectTrace(l,g.index,g.single)
  }
 }
 draw()
}
function openTraceProperties(){
 const selected=selectedTrace(),l=inkTarget();if(!selected||gesture)return;
 tracePropertyTarget={session:s.id,layer:l.id,index:selected.index,indices:[...selected.indices],originals:[...selected.originals],single:selected.single};
 const all=selected.originals,common=key=>all.every(i=>i[key]===all[0][key])?all[0][key]:'';
 $('tracePropertiesCount').textContent=T('trace.propertyCount',{n:all.length});
 $('traceWidth').value=common('size');$('traceColor').value=common('color');paintTraceColor();
 $('traceNetField').hidden=!all.every(i=>i.route);$('traceNet').value=common('net')||'';
 $('traceNetOptions').replaceChildren(...(l.ink?.nets||[]).map(n=>{const o=el('option',n);o.value=n;return o}));
 $('tracePropertiesError').hidden=true;$('tracePropertiesDialog').showModal();$('traceWidth').focus()
}
function deleteTrace(){
 const selected=selectedTrace(),l=inkTarget();if(!selected)return;
 traceSelected=null;const indices=new Set(selected.indices);editInk('event.traceDeleted',l.ink.items.filter((_,i)=>!indices.has(i)),l)
}
function routePoint(view,p){
 const a=inkPoint(view,p),items=inkTarget()?.ink?.items||[],hit=Ink.nearestRoute(items,a,8/inkScale(view.v));
 return hit||{point:a,index:-1}
}
function commitRoute(l,route,key){
 const items=l.ink?.items||[],result=Ink.joinRoute(items,route);
 if(result.conflict){state('net.conflict',{names:result.conflict.join(' / ')},true);return false}
 netSelection=[];if(!editInk(key,result.items,l))return false;routeNew.push(items.length);return true
}
function finishRouting(){
 const l=inkTarget(),items=l?.ink?.items||[],indices=new Set();
 for(const i of routeNew)if(items[i]?.route&&!items[i].net)for(const j of Ink.component(items,i))if(!items[j].net)indices.add(j);
 // Preserve every confirmed segment, even when the assignment prompt is dismissed.
 const pending=indices.size?{session:s.id,layer:l.id,indices:[...indices]}:null;
 setInkTool(inkTool);
 if(!pending)return;
 netPrompt=pending;
 const dialog=$('netAssignDialog'),input=$('netPromptName'),list=$('netPromptOptions');list.replaceChildren();
 for(const n of l.ink?.nets||[]){const o=el('option',n);o.value=n;list.append(o)}
 $('netPromptError').hidden=true;input.value='';dialog.showModal();input.focus()
}
function routeClick(view,p,l){
 const items=l.ink?.items||[],{point:a,index}=routePoint(view,p);
 if(netPick){
  netSelection=index>=0?Ink.component(items,index):[];
  netPick=false;netManagerOpen=true;controls();draw();
  if(index<0)state('net.noTrace',{},true);return
 }
 if(!routeStart||routeStart.layer!==l.id){routeStart={layer:l.id,point:a};draw();return}
 if(Math.hypot(a.x-routeStart.point.x,a.y-routeStart.point.y)*inkScale(view.v)<1)return;
 const route={kind:'stroke',route:true,net:activeNet||null,color:inkOptions.brushColor,size:inkOptions.brushSize,points:[routeStart.point,a]};
 if(commitRoute(l,route,'event.inkLine'))routeStart={layer:l.id,point:a};draw()
}
function networkPanel(){
 const l=inkTarget(),items=l.ink?.items||[],nets=l.ink?.nets||[];
 if(!nets.includes(activeNet))activeNet='';
 const panel=el('div','');panel.className='net-panel';panel.dataset.expanded=String(netManagerOpen);
 const body=el('div','');body.id='netBody';body.className='net-body';body.inert=!netManagerOpen;
 const toggle=button('',()=>{netManagerOpen=!netManagerOpen;panel.dataset.expanded=String(netManagerOpen);body.inert=!netManagerOpen;toggle.setAttribute('aria-expanded',String(netManagerOpen))},{id:'netToggle'});
 toggle.setAttribute('aria-expanded',String(netManagerOpen));toggle.setAttribute('aria-controls','netBody');toggle.append(svgIcon('via'),el('span',T('net.manage',{n:nets.length})),svgIcon('up'));
 const top=el('div','');top.className='net-top';top.append(toggle);
 const select=el('select','');select.id='routeNet';select.setAttribute('aria-label',T('net.active'));const none=el('option',T('net.none'));none.value='';select.append(none);
 for(const name of nets){const o=el('option',name);o.value=name;select.append(o)}
 select.value=activeNet;select.onchange=()=>{activeNet=select.value;controls();draw()};
 top.append(select);
 const inner=el('div','');inner.className='net-inner';
 const input=el('input','');input.type='text';input.id='netName';input.maxLength=64;input.placeholder=T('net.name');input.setAttribute('aria-label',T('net.name'));
 const name=()=>input.value.trim();
 const valid=()=>{const n=name();if(!n||n.length>64||/[\u0000-\u001f\u007f]/.test(n)){state('net.invalid',{},true);return null}return n};
 const act=(id,label,fn,disabled=false)=>button(T(label),fn,{id,disabled});
 const add=act('netCreate','net.create',()=>{const n=valid();if(!n)return;if(nets.includes(n)){state('net.duplicate',{},true);return}if(nets.length>=128){state('net.limit',{},true);return}activeNet=n;editInk('event.netCreate',items,l,[...nets,n])});
 const rename=act('netRename','net.rename',()=>{const n=valid();if(!n||!activeNet||n===activeNet)return;if(nets.includes(n)){state('net.duplicate',{},true);return}const old=activeNet;activeNet=n;routeStart=null;netSelection=[];editInk('event.netRename',items.map(i=>i.net===old?{...i,net:n}:i),l,nets.map(x=>x===old?n:x))},!activeNet);
 const remove=act('netDelete','net.delete',()=>{const old=activeNet;activeNet='';routeStart=null;netSelection=[];editInk('event.netDelete',items.map(i=>i.net===old?{...i,net:null}:i),l,nets.filter(n=>n!==old))},!activeNet);
 const pick=button(T(netPick?'net.picking':'net.pick'),()=>{routeStart=null;netPick=!netPick;netSelection=[];controls();draw()},{id:'netPick',pressed:netPick});
 const assign=act('netAssign','net.assign',()=>{if(!netSelection.length||!activeNet)return;const next=Ink.assignNetwork(items,netSelection,activeNet);netSelection=[];editInk('event.netAssign',next,l)},!activeNet||!netSelection.length);
 const unassign=act('netUnassign','net.unassign',()=>{if(!netSelection.length)return;const next=Ink.assignNetwork(items,netSelection,null);netSelection=[];editInk('event.netUnassign',next,l)},!netSelection.length);
 inner.append(row(input,add,rename,remove),row(pick,assign,unassign));
 const list=el('div','');list.className='net-list';list.setAttribute('role','group');list.setAttribute('aria-label',T('net.active'));
 for(const n of nets){
  const count=items.filter(i=>i.route&&i.net===n).length;
  const b=button('',()=>{activeNet=n;routeStart=null;controls();draw()},{pressed:activeNet===n,title:n});
  b.append(el('span',n),el('small',T('net.count',{n:count})));list.append(b)
 }
 if(!nets.length)list.append(el('small',T('net.empty')));
 inner.append(list);body.append(inner);panel.append(body,top);return panel
}
function beginInk(p){
 const l=inkTarget(),view=inkViews().find(v=>v.editable!==false&&p.x>=v.left&&p.x<v.right);if(!view)return false;
 let a;try{a=inkPoint(view,p)}catch{return false}
 if(!Number.isFinite(a.x)||!Number.isFinite(a.y))return false;
 if(inkTool==='text'){
  finishInkText(true,false);
  inkTextCandidate={session:s.id,layer:l.id,viewLeft:view.left,at:a,color:inkOptions.textColor,size:inkOptions.textSize};
  $('inkTextValue').value='';placeInkBubble();$('inkTextValue').focus({preventScroll:true});return true
 }
 if(routingTool()){routeClick(view,p,l);return true}
 if(inkTool==='brush')gesture={type:'inkStroke',p,view,layer:l.id,item:{kind:'stroke',color:inkOptions.brushColor,size:inkOptions.brushSize,points:[a]}};
 else{
  gesture={type:'inkErase',p,view,layer:l.id,last:a,radius:inkOptions.eraserSize/2,items:l.ink?.items||[],changed:false};
  eraseInk(gesture,a)
 }
 draw();return true
}
function updateInk(g,p){
 const a=inkPoint(g.view,p);
 if(g.type==='inkErase'){eraseInk(g,a);return}
 const points=g.item.points,last=points.at(-1);
 if(points.length<Ink.LIMITS.stroke&&Math.hypot(a.x-last.x,a.y-last.y)*inkScale(g.view.v)>.6)points.push(a)
}
function inkPalette(){
 const tool=inkTool, drawing=tool==='brush'||tool==='line',key=drawing?'brushSize':tool==='eraser'?'eraserSize':'textSize';
 const label=el('label',T('ink.size')),input=el('input',''),out=el('output',String(inkOptions[key]));
 label.className='ink-size';input.type='range';input.id='inkSize';
 const limits=drawing?[1,40]:tool==='eraser'?[4,100]:[10,96];
 Object.assign(input,{min:limits[0],max:limits[1],step:1,value:inkOptions[key]});
 input.setAttribute('aria-label',T('ink.size'));out.htmlFor=input.id;
 const persist=()=>{try{localStorage.setItem('rt-ink-options',JSON.stringify(inkOptions))}catch{}};
 input.oninput=()=>{inkOptions[key]=+input.value;out.textContent=input.value;persist();draw()};
 label.append(input,out);
 const group=editGroup('ink-actions',el('strong',T(INK_LABEL[tool])),label);
 if(drawing){
  const shapes=editGroup('ink-shapes');
  for(const shape of ['brush','line']){
   const b=localizedEditButton(shape,INK_LABEL[shape],()=>{if(inkTool!==shape){setInkTool(shape);$('inkShape-'+shape)?.focus({preventScroll:true})}},{id:'inkShape-'+shape,pressed:tool===shape});
   shapes.append(b)
  }
  group.prepend(shapes)
 }
 if(tool!=='eraser'){
  const colorKey=drawing?'brushColor':'textColor',color=el('input','');color.type='text';color.id='inkColor';color.maxLength=7;color.spellcheck=false;color.value=inkOptions[colorKey];
  color.setAttribute('aria-label',T('ink.color'));color.title=T('ink.color');
  const palette=el('div','');palette.className='ink-colors';palette.setAttribute('role','group');palette.setAttribute('aria-label',T('ink.color'));
  const swatches=[],custom=el('label','');custom.className='ink-custom';const sample=el('span','');sample.className='ink-color-sample';sample.style.backgroundColor=inkOptions[colorKey];custom.append(sample,color);
  const select=value=>{if(!/^#[0-9a-f]{6}$/i.test(value))return;value=value.toLowerCase();inkOptions[colorKey]=value;color.value=value;sample.style.backgroundColor=value;for(const b of swatches)b.setAttribute('aria-pressed',String(b.dataset.color===value));persist()};
  for(const value of INK_COLORS){
   const b=button('',()=>select(value),{title:value,pressed:inkOptions[colorKey].toLowerCase()===value});b.className='ink-swatch';b.dataset.color=value;b.style.setProperty('--swatch',value);b.setAttribute('aria-label',T('ink.color')+' '+value);swatches.push(b);palette.append(b)
  }
  color.oninput=()=>select(color.value);color.onchange=()=>{color.value=inkOptions[colorKey]};palette.append(custom);group.append(palette)
 }
 const wrapper=el('div','');wrapper.className='ink-palette';
 const history=el('div','');history.className='ink-history';history.dataset.expanded=String(inkHistoryOpen);
 const listwrap=el('div','');listwrap.className='ink-history-motion';listwrap.inert=!inkHistoryOpen;
 const list=el('div','');list.className='ink-history-list';list.id='inkHistoryList';list.setAttribute('role','group');list.setAttribute('aria-label',T('ink.history'));
 for(const [i,step] of [{key:'edit.original'},...timeline].entries()){
  const title=T(step.key,step.vars),layer=step.kind==='ink'&&inkOwner(step.id),caption=layer?title+' \u00b7 '+(layer===s.globalLayer?T('layer.globalInk'):layer.name):title;
  const b=button('',()=>{stepHistory(i);$('inkHistoryStep-'+i)?.focus({preventScroll:true})},{id:'inkHistoryStep-'+i,title:caption});
  b.append(...historyText(historyIcon(step.key),caption));
  if(i===head)b.setAttribute('aria-current','step');if(i>head)b.className='future';list.append(b)
 }
 const revealCurrent=()=>{const selected=list.querySelector('[aria-current=step]');if(selected){const r=selected.getBoundingClientRect(),box=list.getBoundingClientRect();if(r.top<box.top)list.scrollTop+=r.top-box.top;else if(r.bottom>box.bottom)list.scrollTop+=r.bottom-box.bottom}};
 listwrap.append(list);
 const actions=editGroup('ink-history-actions',
  localizedEditButton('undo','pen.undo',()=>undo(),{id:'inkUndo',disabled:head===0}),
  localizedEditButton('redo','pen.redo',()=>undo(true),{id:'inkRedo',disabled:head===timeline.length}));
 const toggle=button('',()=>{inkHistoryOpen=!inkHistoryOpen;history.dataset.expanded=String(inkHistoryOpen);listwrap.inert=!inkHistoryOpen;toggle.setAttribute('aria-expanded',String(inkHistoryOpen));if(inkHistoryOpen)requestAnimationFrame(revealCurrent)},{id:'inkHistoryToggle'});
 toggle.setAttribute('aria-expanded',String(inkHistoryOpen));toggle.setAttribute('aria-controls',list.id);toggle.append(svgIcon('note'),el('span',T('ink.history')),svgIcon('up'));actions.append(toggle);
 history.append(listwrap,actions);wrapper.append(history);if(routingTool())wrapper.append(networkPanel());wrapper.append(group);
 if(inkHistoryOpen)requestAnimationFrame(()=>{if(list.isConnected)revealCurrent()});
 return wrapper
}
function cropWipePeers(l=current()){return s.layers.filter(x=>x!==l&&x.visible)}
function cropWipeLayer(l=current()){
 if(!cropWipe.enabled)return null;
 const peers=cropWipePeers(l),index=s.layers.indexOf(l);
 return peers.find(x=>x.id===cropWipe.peer)||s.layers.slice(index+1).find(x=>x.visible)||peers[0]||null
}
function cropWipeControls(l){
 const peers=cropWipePeers(l),peer=cropWipeLayer(l);
 const toggle=localizedEditButton('wipe','cropWipe.toggle',()=>{
  cropWipe.enabled=!peer;cropWipe.peer=null;controls();draw();
 },{id:'cropWipeToggle',pressed:!!peer,disabled:!peers.length});
 const select=el('select','');select.id='cropWipePeer';select.disabled=!peer;
 select.setAttribute('aria-label',T('cropWipe.peer'));
 for(const x of peers){const opt=el('option',x.name);opt.value=x.id;select.append(opt)}
 if(peer)select.value=peer.id;
 select.onchange=()=>{cropWipe.peer=select.value;draw()};
 select.hidden=!peer;
 return {toggle,select,peer}
}
function rulerManager(expanded,scrollTop){
 const lines=s.ruler?.lines||[],details=el('details',''),summary=el('summary',''),list=el('div','');
 details.id='rulerManager';details.open=expanded;details.dataset.expanded=String(expanded);summary.textContent=T('ruler.manager',{n:lines.length});
 list.className='ruler-measurements';list.id='rulerMeasurements';
 list.setAttribute('role','list');list.setAttribute('aria-label',T('ruler.manager',{n:lines.length}));
 if(!lines.length)list.append(el('p',T('ruler.empty')));
 for(const [i,seg] of lines.entries()){
  const shown=seg.visible!==false,n=i+1,caption=T('ruler.line',{n});
  const item=el('div','');item.className='ruler-measurement';item.setAttribute('role','listitem');item.dataset.visible=String(shown);
  const name=el('span',caption);name.className='ruler-measurement-name';
  const length=el('strong',rulerText(seg));length.className='ruler-measurement-length';length.title=length.textContent;
  const makeAction=(kind,key,fn,id,pressed)=>{
   const title=T(key,{n}),b=button('',fn,{id,title,pressed});b.setAttribute('aria-label',title);b.append(svgIcon(kind));return b
  };
  const eyeId='ruler-eye-'+i,deleteId='ruler-delete-'+i;
  const eye=makeAction(shown?'eye':'eyeOff',shown?'ruler.hideLine':'ruler.showLine',()=>{
   editRuler(shown?'event.rulerHidden':'event.rulerShown',()=>{seg.visible=!shown});$(eyeId)?.focus({preventScroll:true})
  },eyeId,shown);
  const remove=makeAction('delete','ruler.deleteLine',()=>{
   editRuler('event.rulerDeleted',()=>s.ruler.lines.splice(i,1));
   ($(deleteId)||$('ruler-delete-'+(i-1))||$('rulerManager')?.querySelector('summary'))?.focus({preventScroll:true})
  },deleteId);
  item.append(name,length,eye,remove);list.append(item)
 }
 details.append(summary,list);
 // Anchor the controls at the canvas bottom and animate only the list's height.
 let motion=null,wanted=expanded;
 summary.onclick=e=>{
  e.preventDefault();wanted=!wanted;details.dataset.expanded=String(wanted);
  const style=getComputedStyle(list),start=details.open?list.getBoundingClientRect().height:0,
   opacity=details.open?style.opacity:'0',paddingTop=details.open?style.paddingTop:'0px',paddingBottom=details.open?style.paddingBottom:'0px';
  if(motion){motion.cancel();motion=null}
  if(matchMedia('(prefers-reduced-motion: reduce)').matches){details.open=wanted;list.style.overflowY='';return}
  details.open=true;list.style.overflowY='hidden';
  const end=list.getBoundingClientRect().height;
  const animation=list.animate([
   {height:start+'px',opacity,paddingTop,paddingBottom},
   {height:(wanted?end:0)+'px',opacity:wanted?1:0,paddingTop:wanted?'2px':'0px',paddingBottom:wanted?'8px':'0px'}
  ],{duration:340,easing:'cubic-bezier(.22,.75,.25,1)',fill:'both'});
  motion=animation;
  void animation.finished.then(()=>{
   if(motion!==animation)return;details.open=wanted;motion=null;animation.cancel();list.style.overflowY=''
  },()=>{})
 };
 return {details,list,scrollTop}
}
function foldToolPalette(toolbar){
 const body=el('div','');body.id='paletteBody';body.className='tool-palette-body';
 const content=el('div','');content.className='tool-palette-content';content.append(...toolbar.childNodes);body.append(content);
 let timer=null;
 const paintFold=()=>{
  toolbar.dataset.folded=String(paletteFolded);toolbar.style.setProperty('--fold-height',paletteFoldHeight+'px');
  body.inert=paletteFolded;const title=T(paletteFolded?'palette.expand':'palette.collapse');
  fold.title=title;fold.setAttribute('aria-label',title);fold.setAttribute('aria-expanded',String(!paletteFolded));
 };
 const fold=button('',()=>{
  fold.focus({preventScroll:true});if(timer)clearTimeout(timer);
  if(!paletteFolded){
   const rect=body.getBoundingClientRect();
   if(!toolbar.style.getPropertyValue('--palette-width'))toolbar.style.setProperty('--palette-width',rect.width+'px');
   paletteFoldHeight=Math.max(40,toolbar.clientHeight);
   toolbar.style.height=(paletteFoldHeight+2)+'px';
  }else{
   // Maintain the rail position and clip the original content instead of
   // wrapping its rows as the visible width changes.
   const available=Math.max(0,toolbar.parentElement.clientWidth-86);
   const width=Math.min(available,parseFloat(toolbar.style.getPropertyValue('--palette-width'))||content.scrollWidth||530);
   toolbar.style.setProperty('--palette-width',width+'px');
   toolbar.style.height=(paletteFoldHeight+2)+'px';
  }
  paletteFolded=!paletteFolded;paintFold();
  if(!paletteFolded)timer=setTimeout(()=>{
   if(!toolbar.isConnected||paletteFolded||!toolbar.contains(body))return;
   toolbar.style.removeProperty('--palette-width');toolbar.style.removeProperty('height');
  },340);
 },{id:'paletteFold'});
 fold.addEventListener('pointerdown',e=>{if(e.button===0)e.preventDefault()});
 fold.append(svgIcon('right'));fold.setAttribute('aria-controls',body.id);
 toolbar.style.removeProperty('--palette-width');toolbar.style.removeProperty('height');
 toolbar.replaceChildren(fold,body);
 if(paletteFolded){
  toolbar.style.setProperty('--palette-width',Math.min(530,Math.max(0,toolbar.parentElement.clientWidth-86))+'px');
  toolbar.style.height=(paletteFoldHeight+2)+'px';
 }
 paintFold();
}
function controls(){
 if(!selectedTrace())traceSelected=null;
 if(!routingTool())resetRouting();
 if(inkTextCandidate&&inkTool!=='text')finishInkText(true,false);
 const box=$('tools'),rail=$('toolRail'),l=current(),m=s.mode;box.replaceChildren();box.classList.toggle('edit-options',m==='edit');rail.replaceChildren();rail.hidden=!l;rail.setAttribute('aria-label',T('edit.tools'));rail.dataset.transform=String(!!transform);
 const rulerToolbar=$('rulerToolbar'),rulerOpen=!!l&&(m!=='stack'&&rulerMode||!!inkTool);
 if(!rulerOpen)paletteFolded=false;
 const rulerManagerExpanded=rulerMode&&rulerToolbar.dataset.open==='true'&&$('rulerManager')?.dataset.expanded==='true',rulerListScroll=$('rulerMeasurements')?.scrollTop||0;
 rulerToolbar.dataset.open=String(rulerOpen);rulerToolbar.inert=!rulerOpen;rulerToolbar.setAttribute('aria-hidden',String(!rulerOpen));rulerToolbar.setAttribute('aria-label',T(inkTool?INK_LABEL[inkTool]:'ruler.tool'));
 if(!l)return;
 if(m==='edit'){
  rail.append(...['move','pen','marquee','lasso'].map(tool=>toolIcon(tool,()=>setTool(tool),!transform&&!viaMode&&!rulerMode&&!inkTool&&editTool===tool)),toolIcon('transform',startTransform,!!transform));
  const transformActions=editGroup('transform-actions',
   localizedEditButton('close','edit.cancel',()=>finishTransform(false),{id:'cancelTransform'}),
   localizedEditButton('check','edit.apply',()=>finishTransform(true),{id:'applyTransform',emphasis:'primary'}));
  transformActions.hidden=!transform;
  const wipe=cropWipeControls(l);
  const actions=editGroup('edit-main-actions',
   editGroup('edit-history-actions',
    localizedEditButton('undo','pen.undo',()=>undo(),{id:'undo',disabled:!!transform||head===0}),
    localizedEditButton('redo','pen.redo',()=>undo(true),{id:'redo',disabled:!!transform||head===timeline.length})),
   editGroup('edit-mask-actions',
    localizedEditButton('mask','edit.mask',selectionMask,{id:'selectionMask',disabled:!!transform||!selection(l)}),
    localizedEditButton('marquee','edit.none',deselect,{id:'deselect',disabled:!!transform||!selection(l)}),
    editButton('mask',mask?T('pen.showAnchors'):T('pen.previewMask'),()=>{mask=!mask;if(!mask)editTool='pen';l.previewMask=mask;touched();draw();controls()},{id:'mask',copyKeys:['pen.showAnchors','pen.previewMask'],pressed:mask,disabled:!!transform||!l.closed}),
    localizedEditButton('delete','pen.clear',()=>{record(l,'event.cleared');l.nodes=[];l.closed=false;mask=false;l.previewMask=false;touched('event.cleared');paintUI()},{id:'clearCrop',disabled:!!transform||!l.nodes.length})),
   editGroup('edit-mirror-actions',
    localizedEditButton('mirrorHorizontal','edit.mirrorHorizontal',()=>mirrorLayer('horizontal'),{id:'mirrorHorizontal',disabled:!!transform||!l.visible}),
    localizedEditButton('mirrorVertical','edit.mirrorVertical',()=>mirrorLayer('vertical'),{id:'mirrorVertical',disabled:!!transform||!l.visible})),
   editGroup('edit-trailing',wipe.toggle,localizedEditButton('export','pen.export',crop,{id:'crop',disabled:!!transform||!l.closed,emphasis:'primary'}))
  );
  const maskActions=actions.querySelector('.edit-mask-actions');maskActions.dataset.transform=String(!!transform);
  const transformMenu=el('div','');transformMenu.id='transformMenu';transformMenu.hidden=!transform;transformMenu.setAttribute('role','group');transformMenu.setAttribute('aria-label',T('edit.transform'));transformMenu.append(transformActions);maskActions.append(transformMenu);
  if(transform)$('tool-transform')?.setAttribute('aria-controls','transformMenu');
  const wipeOptions=editGroup('crop-wipe-options',reserveLabel(el('label',T('cropWipe.peer')),'cropWipe.peer'),wipe.select);
  wipeOptions.querySelector('label').htmlFor=wipe.select.id;
  wipeOptions.hidden=!wipe.peer;
  const options=editGroup('edit-context-actions',wipeOptions);
  options.hidden=!wipe.peer;
  box.append(actions,options);
 }else if(m==='align'){
  const peer=ref(),isRef=l===peer;
  rail.append(toolIcon('move',()=>activateMove(),alignPan&&!viaMode&&!rulerMode&&!inkTool&&!transform,{labelKey:'align.panTool'}),
   toolIcon('align',activateAlignPoints,!alignPan&&!viaMode&&!rulerMode&&!inkTool&&!alignCrop&&!transform),
   ...['pen','marquee','lasso'].map(tool=>toolIcon(tool,()=>startAlignCrop(tool),alignCrop&&editTool===tool,{disabled:!l.visible})),
   toolIcon('transform',startTransform,!!transform,{disabled:!l.visible}));
  box.append(choices('layer.reference',s.reference,changeRef));
  box.append(editGroup('align-view-rotate',
   localizedEditButton('rotateLeft','align.rotateLeft',()=>rotateAlignView(-1),{id:'alignRotateLeft',disabled:!!transform||!l.visible}),
   localizedEditButton('rotateRight','align.rotateRight',()=>rotateAlignView(1),{id:'alignRotateRight',disabled:!!transform||!l.visible}),
   localizedEditButton('mirrorHorizontal','edit.mirrorHorizontal',()=>mirrorLayer('horizontal'),{id:'mirrorHorizontal',disabled:!!transform||alignCrop||!l.visible}),
   localizedEditButton('mirrorVertical','edit.mirrorVertical',()=>mirrorLayer('vertical'),{id:'mirrorVertical',disabled:!!transform||alignCrop||!l.visible})));
  if(transform)box.append(localizedEditButton('close','edit.cancel',()=>finishTransform(false),{id:'cancelAlignTransform'}),localizedEditButton('check','edit.apply',()=>finishTransform(true),{id:'applyAlignTransform',emphasis:'primary'}));
  else if(alignCrop){
   if(editTool==='pen')box.append(localizedEditButton('delete','pen.clear',clearAlignCrop,{id:'clearAlignCrop',disabled:!l.nodes.length}),localizedEditButton('check','align.finishCrop',()=>{if(!l.closed)closePath();else activateMove()},{id:'finishAlignCrop',disabled:l.nodes.length<3}));
   else box.append(localizedEditButton('mask','edit.mask',selectionMask,{id:'alignSelectionMask',disabled:!selection(l)}),localizedEditButton('marquee','edit.none',deselect,{id:'alignDeselect',disabled:!selection(l)}));
  }
  else{
   const label=el('div','');label.className='align-slot';
   const caption=el('label',T('align.pointNumber'));caption.htmlFor='alignSlot';
   const number=el('input','');number.id='alignSlot';number.type='number';
   Object.assign(number,{min:1,max:LANDMARK_LIMIT,step:1,value:String(alignSlot+1)});
   number.oninput=()=>{if(number.validity.valid&&number.value!=='')selectedSlot(number.valueAsNumber-1,slotLayer(),number)};
   number.onchange=()=>{if(Number.isFinite(number.valueAsNumber))selectedSlot(number.valueAsNumber-1);else number.value=String(alignSlot+1)};
   number.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();number.onchange();C.focus({preventScroll:true})}};
   const step=(d,id,icon,key)=>{
    const b=button('',()=>selectedSlot(alignSlot+d),{id,title:T(key),disabled:d<0?alignSlot===0:alignSlot===LANDMARK_LIMIT-1});
    b.setAttribute('aria-label',T(key));b.append(svgIcon(icon));return b
   };
   const arrows=el('div','');arrows.className='align-slot-arrows';
   arrows.append(step(1,'alignSlotUp','up','align.nextPoint'),step(-1,'alignSlotDown','down','align.prevPoint'));
   label.append(reserveLabel(caption,'align.pointNumber'),number,arrows);
   box.append(label,localizedEditButton('delete','align.removePoint',()=>removeLandmark(),{id:'removeAlignPoint',disabled:!landmarks(slotLayer())[alignSlot]}));
   if(!isRef)box.append(localizedEditButton('check','align.apply',alignApply,{id:'applyAlign',disabled:pairs.length<3,emphasis:'primary'}));
  }
  const shared=el('small',T(isRef?'align.refCount':'align.sharedCount',{count:landmarks(l).filter(Boolean).length,shared:pairs.length}));shared.className='align-shared';box.append(shared);
 }else if(m==='wipe'){
  const [a,b]=compareLayers();
  box.append(choices('wipe.left',a.id,id=>{s.compare[0]=id;touched();draw()}),choices('wipe.right',b.id,id=>{s.compare[1]=id;touched();draw()}),toolSlider('wipe.slider',0,1,.005,s.wipe,v=>{s.wipe=v;touched();draw()}));
 }else if(m==='stack'){
  box.append(toolSlider('stack.spacing',.15,1.1,.01,s.spacing,v=>{s.spacing=v;touched();draw()}),localizedEditButton('reset','stack.reset',()=>{s.orbit=[-.16,.33];resetView() }));
 }
 if(m==='wipe'){
  rail.append(toolIcon('move',()=>activateMove(true),s.tool==='move'&&!viaMode&&!rulerMode&&!inkTool));
 }
 if(m==='stack')rail.append(toolIcon('move',()=>activateMove(),!inkTool));
 if(globalInkActive){
  for(const b of rail.querySelectorAll('button'))if(b.id!=='tool-move')b.disabled=true;
  if(m==='edit'||m==='align')for(const b of box.querySelectorAll('button,input,select'))if(!['undo','redo','cropWipeToggle','cropWipePeer'].includes(b.id))b.disabled=true;
 }
 if(m!=='stack'&&!globalInkActive){
  rail.append(toolIcon('via',()=>{setViaTool(!viaMode);$('tool-via')?.focus({preventScroll:true})},viaMode));
  const rulerButton=toolIcon('ruler',()=>{setRulerTool(!rulerMode);$('tool-ruler')?.focus({preventScroll:true})},rulerMode);
  rulerButton.setAttribute('aria-controls','rulerToolbar');rail.append(rulerButton);
 }
 {
  for(const tool of ['brush','eraser','text']){
   const b=toolIcon(tool,()=>{setInkTool(tool==='brush'?(drawingTool()?inkTool:'line'):tool);$('tool-'+tool)?.focus({preventScroll:true})},inkTool===tool||tool==='brush'&&inkTool==='line');
   b.setAttribute('aria-controls','rulerToolbar');rail.append(b)
  }
  if(inkTool)rulerToolbar.replaceChildren(inkPalette());
  if(rulerMode){
   const calibrated=!!s.ruler, status=el('span',T(calibrated&&!rulerRecalibrate?'ruler.ready':'ruler.reference'));
   status.className='ruler-status';status.id='rulerStatus';status.setAttribute('role','status');
   if(calibrated&&!rulerRecalibrate&&s.ruler.lines.length)status.append(' · '+rulerText(s.ruler.lines.at(-1)));
   const manager=rulerManager(rulerManagerExpanded,rulerListScroll);
   rulerToolbar.replaceChildren(manager.details,editGroup('ruler-actions',status,
    localizedEditButton('ruler','ruler.recalibrate',()=>{rulerRecalibrate=true;controls();draw()},{id:'rulerRecalibrate',disabled:!calibrated||rulerRecalibrate}),
    localizedEditButton('delete','ruler.clear',()=>{if(!s.ruler?.lines.length)return;editRuler('event.rulerCleared',()=>{s.ruler.lines=[]})},{id:'rulerClear',disabled:!s.ruler?.lines.length})));
   manager.list.scrollTop=manager.scrollTop;
  }
  if(rulerOpen)foldToolPalette(rulerToolbar);
 }
}
function activateMove(toggle=false){
 const l=current(),m=s.mode;if(!l||gesture)return;
 const wasVia=viaMode;viaMode=false;rulerMode=false;rulerRecalibrate=false;inkTool=null;
 if(m==='align'){if(transform)finishTransform(true,false);alignCrop=false;alignPan=true}
 else if(m==='wipe'){
  const next=toggle&&!globalInkActive&&!wasVia&&s.tool==='move'?'':'move';
  if(s.tool!==next){s.tool=next;touched()}
 }
 controls();drawAlignmentFeedback();draw();
}
function activateAlignPoints(){
 if(globalInkActive||!current()||gesture||s.mode!=='align')return;
 if(transform)finishTransform(true,false);viaMode=false;rulerMode=false;rulerRecalibrate=false;inkTool=null;alignCrop=false;alignPan=false;controls();drawAlignmentFeedback();draw();
}
function startAlignCrop(tool='pen'){
 const l=current();if(!l?.visible||gesture||s.mode!=='align')return;
 if(transform)finishTransform(true,false);
 editTool=tool;alignCrop=true;alignPan=false;viaMode=false;rulerMode=false;rulerRecalibrate=false;inkTool=null;paintUI();
}
function clearAlignCrop(){
 const l=current();if(!alignCrop||!l?.nodes.length)return;
 record(l,'event.cleared');l.nodes=[];l.closed=false;l.previewMask=false;touched('event.cleared');paintUI();
}
function setViaTool(enabled=true){
 if(globalInkActive||!current()||s.mode==='stack'||gesture||viaMode===enabled)return;
 if(transform)finishTransform(true,false);
 if(enabled){alignCrop=false;rulerMode=false;rulerRecalibrate=false;inkTool=null}viaMode=enabled;paintUI();
}
function compareLayers(){return [s.layers.find(l=>l.id===s.compare[0])||ref(),s.layers.find(l=>l.id===s.compare[1])||s.layers.find(l=>l!==ref())||ref()]}
function toggleVia(v){if(picked.has(v.id))picked.delete(v.id);else picked.add(v.id);drawVias();draw()}
function openViaRename(v){
 if(!s?.vias.includes(v)||gesture)return;
 viaRenameTarget={session:s.id,id:v.id};
 $('viaRenameValue').value=v.label;$('viaRenameError').hidden=true;
 $('viaRenameDialog').showModal();$('viaRenameValue').focus();$('viaRenameValue').select()
}
function viaLabels(list){return list.slice(0,3).map(v=>v.label).join(', ')+(list.length>3?' (+'+(list.length-3)+')':'')}
function setViaVisibility(list,visible){
 const changed=list.filter(v=>(v.visible!==false)!==visible);if(!changed.length)return;
 editVias(visible?'event.viaShown':'event.viaHidden',{label:viaLabels(changed)},()=>{for(const v of changed)v.visible=visible});
}
function deleteVias(list){
 if(!list.length)return;
 const ids=new Set(list.map(v=>v.id));
 editVias('event.viaDeleted',{label:viaLabels(list)},()=>{
  s.vias=s.vias.filter(v=>!ids.has(v.id));for(const id of ids)picked.delete(id);
 });
}
function selectVias(all){
 picked.clear();if(all)for(const v of s.vias)picked.add(v.id);
 drawVias();draw()
}
function drawManagers(){
 const tabs=$('managerTabs'), focus=document.activeElement?.id;
 const set=(key,icon,mode)=>{
  const id='manager-'+mode;
  const b=localizedEditButton(icon,key,()=>{manager=mode;drawManagers();$(id)?.focus({preventScroll:true})},{id,pressed:manager===mode});
  b.setAttribute('aria-controls',mode==='vias'?'vias':'landmarkManager');return b
 };
 tabs.replaceChildren(set('align.managerVias','via','vias'),set('align.manager','align','landmarks'));
 $('vias').hidden=manager!=='vias';$('landmarkManager').hidden=manager!=='landmarks';
 if(manager==='vias')drawVias();else drawLandmarkManager();
 if(focus?.startsWith('manager-'))$(focus)?.focus({preventScroll:true});
}
function drawLandmarkManager(){
 const box=$('landmarkManager'), focused=document.activeElement?.id, prev=box.querySelector('.landmark-list'), scroll=prev?.scrollTop||0;
 const l=s.layers.find(x=>x.id===landmarkLayerId)||current();
 if(!l){box.replaceChildren(el('small',T('align.managerEmpty')));return}
 const pick=choices('align.managerLayer',l.id,id=>{landmarkLayerId=id;drawLandmarkManager()});
 pick.querySelector('select').id='landmarkLayer';
 const points=landmarks(l), list=el('div','');
 list.className='landmark-list';list.tabIndex=0;list.setAttribute('role','region');list.setAttribute('aria-label',T('align.manager'));
 points.forEach((p,i)=>{
  if(!p)return;
  const coords=I18n.number(Math.round(p.x))+' × '+I18n.number(Math.round(p.y));
  const show=button(String(i+1)+' · '+coords,()=>{
   if(s.mode!=='align')mode('align');
   if(l!==current()&&l!==ref())active(l.id);
   activateAlignPoints();selectedSlot(i,l);C.focus({preventScroll:true});
  },{id:'landmark-show-'+i,title:T('align.managerSelect',{n:i+1}),pressed:s.mode==='align'&&slotLayer()===l&&alignSlot===i});
  const del=localizedEditButton('delete','align.removePoint',()=>removeLandmark(l,i),{id:'landmark-delete-'+i,title:T('align.managerDelete',{n:i+1})});
  del.setAttribute('aria-label',T('align.managerDelete',{n:i+1}));
  const line=row(show,del);line.className='landmark-row';list.append(line)
 });
 box.replaceChildren(pick,el('small',T('align.managerCount',{n:list.childElementCount})),list.childElementCount?list:el('small',T('align.managerEmpty')));
 list.scrollTop=scroll;
 if(focused?.startsWith('landmark'))($(focused)||$('landmarkLayer'))?.focus({preventScroll:true});
}
function drawVias(){
 const box=$('vias'),focused=document.activeElement?.id,scroll=box.querySelector('.via-list')?.scrollTop||0;
 box.replaceChildren();
 const all=s.vias,selected=all.filter(v=>picked.has(v.id));
 box.append(el('small',T('via.count',{n:all.length,selected:selected.length})));
 if(!all.length){box.append(el('small',T('via.empty')));return}
 const list=el('div','');list.className='via-list';list.tabIndex=0;list.setAttribute('role','region');list.setAttribute('aria-label',T('via.heading'));
 for(const v of all){
  const line=row(
   button(v.label,()=>toggleVia(v),{id:'via-select-'+v.id,title:v.label,pressed:picked.has(v.id)}),
   editButton(v.visible===false?'eyeOff':'eye',T(v.visible===false?'via.show':'via.hide'),()=>setViaVisibility([v],v.visible===false),{id:'via-visible-'+v.id,pressed:v.visible!==false}),
   localizedEditButton('note','via.rename',()=>openViaRename(v),{id:'via-rename-'+v.id,title:T('via.rename')}),
   localizedEditButton('delete','via.delete',()=>deleteVias([v]),{id:'via-delete-'+v.id})
  );line.classList.add('via-row');list.append(line);
 }
 const actions=row(
  editButton(selected.length===all.length?'close':'check',T(selected.length===all.length?'via.deselectAll':'via.selectAll'),()=>selectVias(selected.length!==all.length),{id:'via-select-all',copyKeys:['via.selectAll','via.deselectAll']}),
  localizedEditButton('eye','via.show',()=>setViaVisibility(selected,true),{id:'via-show-selected',title:T('via.showSelected'),disabled:!selected.some(v=>v.visible===false)}),
  localizedEditButton('eyeOff','via.hide',()=>setViaVisibility(selected,false),{id:'via-hide-selected',title:T('via.hideSelected'),disabled:!selected.some(v=>v.visible!==false)}),
  localizedEditButton('delete','via.delete',()=>deleteVias(selected),{id:'via-delete-selected',title:T('via.deleteSelected'),disabled:!selected.length})
 );
 actions.className='via-bulk-actions';
 box.append(actions,list,el('small',T('via.shortcuts')));
 $('via-select-all').setAttribute('aria-keyshortcuts','Control+A Control+D');
 $('via-delete-selected').setAttribute('aria-keyshortcuts','Delete');
 $('via-show-selected').setAttribute('aria-keyshortcuts','H');
 $('via-hide-selected').setAttribute('aria-keyshortcuts','H');
 list.scrollTop=scroll;
 if(focused?.startsWith('via-')){const target=$(focused);(target&&!target.disabled?target:$('via-select-all'))?.focus({preventScroll:true})}
}
function paintUI(){sidebar();$('workspace').hidden=!s;$('welcome').hidden=!!s;$('save').disabled=!s;$('export').disabled=!s;$('title').textContent=s?displayName(s):T('session.choose');if(!s)return;
 if(document.activeElement!==$('name'))$('name').value=displayName(s);
 $('drop').hidden=!!s.layers.length;$('count').textContent=s.layers.length||'';
 for(const b of $('tabs').querySelectorAll('button')){b.setAttribute('aria-pressed',b.dataset.mode===s.mode);b.disabled=!s.layers.length}
 drawLayers();controls();drawManagers();drawAlignmentFeedback();drawHistory();$('collapseHistory').setAttribute('aria-label',T('edit.historyToggle'));$('events').replaceChildren(...s.events.slice(-25).reverse().map(e=>{const item=el('li',''),label=I18n.date(e.at,{hour:'2-digit',minute:'2-digit'})+' · '+I18n.eventLabel(e);item.append(...historyText(historyIcon(e.i18n?.key),label));return item}));draw();
}
let W=0,H=0,D=1;
function viewport(l,x=0,y=0,w=W,h=H){
 const z=Math.max(.005,Math.min((w-48)/l.width,(h-48)/l.height))*s.zoom;
 return [z,0,0,z,x+(w-l.width*z)/2+s.pan[0],y+(h-l.height*z)/2+s.pan[1]];
}
function alignTransformBase(l=current()){return viewport(l,0,0,l===ref()?W:W/2,H)}
function alignLeft(l){
 return transform?.id===l.id&&transform.scope==='align'?trans(alignTransformBase(l),transform.matrix):alignDisplayView(l,0,0,W/2,H);
}
function delta(m,x,y){return {dx:m[0]*x+m[2]*y,dy:m[1]*x+m[3]*y}}
function editView(l){const m=transform?.id===l.id?transform.matrix:l.matrix;return Math.abs(m[0]*m[3]-m[1]*m[2])>=1e-8?trans(viewport(ref()),m):viewport(l)}
function validSelection(points,v){
 if(points.length<3)return false;
 let sum=0;
 for(let i=0;i<points.length;i++){const a=Geo.map(v,points[i]),b=Geo.map(v,points[(i+1)%points.length]);sum+=a.x*b.y-a.y*b.x}
 return Math.abs(sum)>24
}
function drawSelection(points,v){
 const a=points.map(p=>Geo.map(v,p));
 ctx.save();ctx.beginPath();ctx.moveTo(a[0].x,a[0].y);for(const p of a.slice(1))ctx.lineTo(p.x,p.y);
 if(a.length>2)ctx.closePath();
 ctx.lineWidth=1.5;ctx.strokeStyle='#151515';ctx.stroke();ctx.strokeStyle='#fff';ctx.setLineDash([4,4]);ctx.stroke();ctx.restore();
}
function handles(l,v){
 const pos=[[0,0],[.5,0],[1,0],[1,.5],[1,1],[.5,1],[0,1],[0,.5]];
 const h=pos.map(([x,y])=>({...Geo.map(v,{x:x*l.width,y:y*l.height}),u:x,v:y,type:'scale'}));
 const top=h[1],c=Geo.map(v,{x:l.width/2,y:l.height/2}),d=Math.hypot(top.x-c.x,top.y-c.y)||1;
 return {h,rot:{x:top.x+(top.x-c.x)*24/d,y:top.y+(top.y-c.y)*24/d,type:'rotate'}}
}
function cursorSector(dx,dy){return (Math.round(Math.atan2(dy,dx)/(Math.PI/4))+8)%8}
function scaleSector(handle,v){
 const lx=Math.hypot(v[0],v[1])||1,ly=Math.hypot(v[2],v[3])||1;
 const x=handle.u-.5,y=handle.v-.5;
 return cursorSector(x*v[0]/lx+y*v[2]/ly,x*v[1]/lx+y*v[3]/ly)
}
function transformHit(p,l,v){
 if(!p)return null;const {h,rot}=handles(l,v);
 if(near(p,rot,11))return {...rot,sector:cursorSector(rot.x-h[1].x,rot.y-h[1].y)};
 // The handle itself resizes. Outside, edges and corners rotate.
 const k=h.map(x=>({x,d:Math.hypot(p.x-x.x,p.y-x.y)})).sort((a,b)=>a.d-b.d)[0];
 if(k.d<=7)return {...k.x,sector:scaleSector(k.x,v)};
 if(onPhoto(v,p,l))return {type:'translate'};
 const corners=[h[0],h[2],h[4],h[6]];
 let best=null;
 for(let i=0;i<corners.length;i++){
  const a=corners[i],b=corners[(i+1)%4],dx=b.x-a.x,dy=b.y-a.y;
  const t=clamp(((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy||1),0,1);
  const x=p.x-a.x-t*dx,y=p.y-a.y-t*dy,d=Math.hypot(x,y);
  if(!best||d<best.d)best={x,y,d};
 }
 return best.d<=27?{type:'rotate',sector:cursorSector(best.x,best.y)}:null
}
const rotationCursors=new Map();
function rotatePointer(sector){
 if(!rotationCursors.has(sector)){
  rotationCursors.set(sector,'crosshair');
  const icon=document.createElement('canvas');icon.width=32;icon.height=32;
  const g=icon.getContext('2d');g.translate(16,16);g.rotate((sector-2)*Math.PI/4);g.translate(-16,-16);
  g.lineCap='round';g.lineJoin='round';
  g.beginPath();
  g.moveTo(6,14);g.quadraticCurveTo(7,23,16,23);g.quadraticCurveTo(25,23,26,14);
  g.moveTo(3,18);g.lineTo(6,13);g.lineTo(11,16);
  g.moveTo(21,16);g.lineTo(26,13);g.lineTo(29,18);
  g.strokeStyle='#171717';g.lineWidth=4;g.stroke();g.strokeStyle='#fff';g.lineWidth=2;g.stroke();
  icon.toBlob(blob=>{
   if(!blob)return;
   rotationCursors.set(sector,'url("'+URL.createObjectURL(blob)+'") 16 16, crosshair');
   if(transform)draw();
  },'image/png');
 }
 return rotationCursors.get(sector)
}
function transformCursor(p,l){
 const a=gesture?.type==='transform'?gesture.hit:transformHit(p,l,s.mode==='align'?alignLeft(l):editView(l));
 if(!a)return 'default';
 if(a.type==='rotate')return rotatePointer(a.sector);
 if(a.type==='translate')return 'move';
 return ['ew-resize','nwse-resize','ns-resize','nesw-resize'][a.sector%4]
}
function hitsCropDivider(p,l){
 return !!p&&Math.abs(p.x-W*cropWipe.split)<9&&(!transform||transformHit(p,l,editView(l))?.type!=='scale')
}
function drawTransform(l,v){
 const {h,rot}=handles(l,v);ctx.save();ctx.strokeStyle='#a7ceff';ctx.lineWidth=1;
 ctx.beginPath();ctx.moveTo(h[0].x,h[0].y);for(const i of [2,4,6])ctx.lineTo(h[i].x,h[i].y);ctx.closePath();ctx.stroke();line(h[1],rot);
 for(const p of h){ctx.fillStyle='#fff';ctx.fillRect(p.x-3.5,p.y-3.5,7,7);ctx.strokeStyle='#456c9d';ctx.strokeRect(p.x-3.5,p.y-3.5,7,7)}
 dot(rot,'#8ab9f5',4);
 if(transform.pivot){
  const p=Geo.map(v,transform.pivot);
  ctx.strokeStyle='#171717';ctx.lineWidth=3;ctx.beginPath();ctx.arc(p.x,p.y,7,0,Math.PI*2);ctx.stroke();
  ctx.strokeStyle='#ffd36f';ctx.lineWidth=1.5;ctx.stroke();
  line({x:p.x-11,y:p.y},{x:p.x+11,y:p.y});line({x:p.x,y:p.y-11},{x:p.x,y:p.y+11});
  dot(p,'#ffd36f',2);
 }
 ctx.restore();
}
const draftKey=(id,scope)=>s.id+':'+scope+':'+id;
const transformMatrixFor=(l,scope)=>scope==='align'?alignLocalMatrix(l):l.matrix;
function parkTransform(){
 if(!transform||!s)return;
 if(gesture)end(null,gesture.type!=='transform');
 const l=current();
 const base=l&&transformMatrixFor(l,transform.scope);
 if(l?.id===transform.id && (transform.pivot||transform.matrix.some((v,i)=>v!==base[i]))){
  const key=draftKey(l.id,transform.scope);
  transformDrafts.delete(key);
  transformDrafts.set(key,{...transform,base:base.slice()});
  if(transformDrafts.size>64)transformDrafts.delete(transformDrafts.keys().next().value);
 }
 transform=null;
}
function resumeTransform(){
 const l=current();
 if(globalInkActive||!l?.visible||!['edit','align'].includes(s.mode))return;
 const scope=s.mode==='align'?'align':'edit',key=draftKey(l.id,scope),draft=transformDrafts.get(key);if(!draft)return;
 transformDrafts.delete(key);
 // Separate view-only alignment drafts from actual layer transforms.
 if(draft.base.every((v,i)=>v===transformMatrixFor(l,scope)[i])){viaMode=false;transform={id:draft.id,scope,matrix:draft.matrix,pivot:draft.pivot}}
}
function mirrorLayer(axis){
 const l=current();if(!l?.visible||gesture||transform||!['edit','align'].includes(s.mode))return;
 const point={x:l.width/2,y:l.height/2},horizontal=axis==='horizontal',center=Geo.map(l.matrix,point);
 const reflection=c=>horizontal?[-1,0,0,1,2*c.x,0]:[1,0,0,-1,0,2*c.y];
 let m=trans(reflection(center),l.matrix),desired=null;
 if(s.mode==='align'){
  // Reflect about the *displayed* axes, not the unrotated source axes.
  const view=alignLocalMatrix(l);desired=trans(reflection(Geo.map(view,point)),view);
  try{m=trans(l.matrix,trans(Geo.inverse(view),desired))}catch{return}
 }
 if(!m.every(x=>Number.isFinite(x)&&Math.abs(x)<=1e8)||desired?.some(x=>!Number.isFinite(x)||Math.abs(x)>1e8))return;
 const key=horizontal?'event.mirrorHorizontal':'event.mirrorVertical',vars={name:l.name};
 record(l,key,vars);l.matrix=m;l.registered=false;l.alignMirror=[...(l.alignMirror||[false,false])];l.alignMirror[horizontal?0:1]=!l.alignMirror[horizontal?0:1];
 if(desired)l.alignViewMatrix=trans(desired,alignFlipMatrix(l));
 if(s.mode==='edit')editTool='move';touched(key,vars);paintUI();
}
function startTransform(){
 const l=current();if(globalInkActive||!l||!l.visible||!images.has(l.id)||gesture||transform)return;
 try{Geo.inverse(l.matrix)}catch{return fail(localizedError('reference.badTransform'))}
 if(s.mode==='align'){alignCrop=false;alignPan=false}
 else if(s.mode!=='edit'){mode('edit');if(transform)return}
 viaMode=false;rulerMode=false;rulerRecalibrate=false;inkTool=null;const scope=s.mode==='align'?'align':'edit';transform={id:l.id,scope,matrix:transformMatrixFor(l,scope).slice(),pivot:null};paintUI();
}
function finishTransform(apply,repaint=true){
 if(!transform)return;
 if(gesture)end(null,!apply||gesture.type!=='transform');
 const l=current(),{matrix:m,scope}=transform;transform=null;
 if(apply){editTool='move';if(scope==='align')alignPan=true}
 if(apply&&l&&m.some((v,i)=>Math.abs(v-transformMatrixFor(l,scope)[i])>1e-7)){
  const key=scope==='align'?'event.alignViewTransform':'event.freeTransform';record(l,key,{name:l.name});
  if(scope==='align')l.alignViewMatrix=trans(m,alignFlipMatrix(l));else l.matrix=m;
  touched(key,{name:l.name})
 }
 if(repaint)paintUI();
}
function updateTransform(g,p){
 if(!transform||g.l.id!==transform.id)return;
 const a=g.initial, l=g.l, kind=g.hit.type;
 let m;
 if(kind==='translate'){
  m=a.slice();const d=delta(Geo.inverse(g.base),p.x-g.p.x,p.y-g.p.y);m[4]+=d.dx;m[5]+=d.dy;
 }else if(kind==='rotate'){
  const c=Geo.map(a,transform.pivot||{x:l.width/2,y:l.height/2}),iv=Geo.inverse(g.base),from=Geo.map(iv,g.p),to=Geo.map(iv,p);
  const angle=Math.atan2(to.y-c.y,to.x-c.x)-Math.atan2(from.y-c.y,from.x-c.x),co=Math.cos(angle),si=Math.sin(angle);
  m=trans([co,si,-si,co,c.x-co*c.x+si*c.y,c.y-si*c.x-co*c.y],a);
 }else{
  const iv=Geo.inverse(trans(g.base,a)),old=Geo.map(iv,g.p),now=Geo.map(iv,p);
  const anchor=transform.pivot||{x:(1-g.hit.u)*l.width,y:(1-g.hit.v)*l.height};
  const ax=anchor.x,ay=anchor.y;
  const spanX=g.hit.u===.5?0:g.hit.u*l.width-ax,spanY=g.hit.v===.5?0:g.hit.v*l.height-ay;
  const dx=Math.abs(spanX)>.01?spanX:0,dy=Math.abs(spanY)>.01?spanY:0;
  const length2=dx*dx+dy*dy;
  if(!length2)return;
  // Both side and corner handles apply one uniform multiplier, with
  // Shift or a custom pivot making no change to the aspect lock.
  const factor=clamp(1+((now.x-old.x)*dx+(now.y-old.y)*dy)/length2,.06,20);
  m=trans(a,[factor,0,0,factor,ax*(1-factor),ay*(1-factor)]);
 }
 if(m.every(x=>Number.isFinite(x)&&Math.abs(x)<1e7)&&Math.abs(m[0]*m[3]-m[1]*m[2])>1e-7)transform.matrix=m;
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
 if((!l.nodes.length&&!pending)||(mask&&!alignCrop))return;
 const list=pending?[...l.nodes,pending]:l.nodes, points=list.map(a=>({...Geo.map(m,a),...delta(m,a.dx,a.dy)}));
 ctx.strokeStyle='#67ffcb';ctx.lineWidth=1.6;Geo.trace(ctx,points,l.closed);ctx.stroke();
 if(!l.closed&&cursor&&!pending&&points.length){ctx.setLineDash([3,4]);line(points.at(-1),cursor);ctx.setLineDash([])}
 for(let i=0;i<points.length;i++){
  const p=points[i];if(Math.hypot(p.dx,p.dy)>2){const a={x:p.x-p.dx,y:p.y-p.dy},b={x:p.x+p.dx,y:p.y+p.dy};ctx.strokeStyle='#b398fa';ctx.lineWidth=1;line(a,b);dot(a,'#d3bbff',3.6);dot(b,'#d3bbff',3.6)}
  ctx.fillStyle=i===0?'#ffe19b':'#58f3bd';ctx.fillRect(p.x-4,p.y-4,8,8);ctx.strokeStyle='#173628';ctx.strokeRect(p.x-4,p.y-4,8,8)
 }
}
function panelLabel(text,x){ctx.font='13px system-ui';ctx.fillStyle='#101f2eee';ctx.fillRect(x+10,9,Math.min(W/2-20,ctx.measureText(text).width+18),25);ctx.fillStyle='#def4ed';ctx.save();ctx.beginPath();ctx.rect(x+10,9,Math.max(20,W/2-20),25);ctx.clip();ctx.fillText(text,x+19,26);ctx.restore()}
function grid(){
 const light=document.documentElement.dataset.theme==='light';
 ctx.fillStyle=light?'#f2f2f2':'#242424';ctx.fillRect(0,0,W,H);
 ctx.strokeStyle=light?'#e3e5e8':'#2c2c2c';ctx.lineWidth=1;ctx.beginPath();
 for(let x=.5;x<W;x+=24){ctx.moveTo(x,0);ctx.lineTo(x,H)}
 for(let y=.5;y<H;y+=24){ctx.moveTo(0,y);ctx.lineTo(W,y)}ctx.stroke();
}
function viaMark(v,p,anchor=false){
 const yes=picked.has(v.id);
 ctx.strokeStyle=anchor?(v.visible===false?'#aeb9c8':'#a4f3e4'):yes?'#ffd175':'#69dfd0';
 if(anchor&&yes&&v.visible!==false)ctx.strokeStyle='#ffd175';
 ctx.lineWidth=anchor||yes?1.8:1.2;ctx.beginPath();ctx.arc(p.x,p.y,anchor?4.5:yes?5:3,0,2*Math.PI);ctx.stroke();
 if(anchor&&v.visible===false)dot(p,'#aeb9c8',1.4);
}
function viaProjections(l,R){
 if(s.mode==='align'){
  const peer=alignPeer()||R;
  try{return [trans(alignFrame(l,true),Geo.inverse(l.matrix)),trans(alignFrame(peer,false),Geo.inverse(peer.matrix))]}
  catch{return [null,null]}
 }
 return [viewport(R)]
}
function stackFrames(R){
 // The first frame is the uppermost visible board in the current projection.
 return s.layers.map((l,i)=>({l,base:stackBase(R,s.layers.length,i)})).filter(a=>a.l.visible).sort((a,b)=>a.base[5]-b.base[5]);
}
function viaCanvasHit(p,l,R,frames=null){
 if(!p||!l||!R||!s.vias.length)return null;
 let best=null;
 const offer=(via,q,anchor,radius)=>{
  const d=Math.hypot(p.x-q.x,p.y-q.y);
  if(d<=radius&&(!best||d<best.d))best={via,p:q,anchor,d};
 };
 if(s.mode==='stack'){
  frames??=stackFrames(R);
  if(!frames.length)return null;
  const upper=frames[0].base,bottom=frames.at(-1).base;
  for(const v of s.vias)offer(v,Geo.map(upper,v),true,8);
  if(best)return best;
  for(const v of s.vias)if(v.visible!==false){
   const a=Geo.map(upper,v),b=Geo.map(bottom,v);
   const dx=b.x-a.x,dy=b.y-a.y,len=dx*dx+dy*dy,t=len?clamp(((p.x-a.x)*dx+(p.y-a.y)*dy)/len,0,1):0;
   offer(v,{x:a.x+t*dx,y:a.y+t*dy},false,6);
  }
 }else{
  const i=s.mode==='align'&&l!==ref()&&p.x>=W/2?1:0, view=viaProjections(l,R)[i];
  if(view)for(const v of s.vias)if(v.visible!==false){
   const q=Geo.map(view,v);
   if(s.mode!=='align'||(q.x>=i*W/2&&q.x<(i+1)*W/2&&q.y>=28))offer(v,q,false,8);
  }
 }
 return best;
}
function drawFlatVias(v){if(v)for(const k of s.vias)if(k.visible!==false)viaMark(k,Geo.map(v,k))}
function flatViaClick(p,l,R){
 const m=s.mode, left=p.x<W/2, view=viaProjections(l,R)[m==='align'&&l!==ref()&&!left?1:0];
 if(!view)return;
 const hit=s.vias.find(k=>k.visible!==false&&near(Geo.map(view,k),p,8));
 if(hit){toggleVia(hit);return}
 if(s.vias.length>=500)return;
 let inside=false;
 try{
  if(m==='align'){const single=l===ref(),image=left||single?l:ref();inside=!!onPhoto(alignFrame(image,left||single),p,image)}
  else {
   const peer=m==='edit'?cropWipeLayer(l):null;
   const [a,b]=m==='wipe'?compareLayers():[];
   const layers=m==='wipe'?[p.x<W*s.wipe?a:b]:peer?[p.x<W*cropWipe.split?l:peer]:s.layers;
   inside=layers.some(img=>{if(!img?.visible)return false;try{return !!onPhoto(trans(view,img.matrix),p,img)}catch{return false}});
  }
 }catch{return}
 if(!inside)return;
 const q=Geo.map(Geo.inverse(view),p);
 if(![q.x,q.y].every(x=>Number.isFinite(x)&&Math.abs(x)<=1e8))return;
 let label;
 do{s.lastVia=(s.lastVia||0)+1;label='V'+String(s.lastVia).padStart(3,'0')}while(s.vias.some(v=>v.label===label));
 const k={id:uid(),label,...q,visible:true};
 editVias('event.viaAdded',{label:k.label},()=>{s.vias.push(k);picked.add(k.id)});
}
function stackBase(R,N,i){
 return Geo.stackProjection({width:R.width,height:R.height,count:N,index:i,yaw:s.orbit[0],pitch:s.orbit[1],
  spacing:s.spacing,viewWidth:W,viewHeight:H,zoom:s.zoom,pan:s.pan})
}
function paintPivotBubble(m){
 const tip=$('pivotBubble'),show=(m==='edit'||m==='align')&&!!transform,active=show&&!!transform.pivot;
 tip.hidden=!show;$('hint').hidden=show;
 if(!show)return;
 const message=active?T('pivotBubble.set'):T('pivotBubble.choose'), text=$('pivotBubbleText');
 if(text.textContent!==message)text.textContent=message;
 if(tip.dataset.set!==String(active))tip.dataset.set=String(active);
 const help=T(active?'hint.transformPivotSet':'hint.transform');
 if(tip.title!==help)tip.title=help;
}
function draw(){
 $('traceProperties').hidden=!s||!selectedTrace()||!!gesture;
 if(!s)return;
 const r=C.getBoundingClientRect();W=r.width;H=r.height;if(!W||!H)return;D=Math.min(2,devicePixelRatio||1);
 const w=Math.ceil(W*D),h=Math.ceil(H*D);if(C.width!==w||C.height!==h){C.width=w;C.height=h}
 ctx.setTransform(D,0,0,D,0,0);grid();$('scaleLabel').textContent=I18n.number(s.zoom,{style:'percent',maximumFractionDigits:0});
 const l=current(),R=ref(),m=s.mode;paintPivotBubble(m);if(!l||!R){$('hint').textContent=T('hint.import');return}
 const cropPeer=m==='edit'?cropWipeLayer(l):null, cropSplit=W*cropWipe.split;
 const overCropDivider=cropPeer&&(gesture?gesture.type==='cropWipe':hitsCropDivider(cursor,l));
 const frames=m==='stack'?stackFrames(R):null;
 const hover=!gesture&&!overCropDivider?viaCanvasHit(cursor,l,R,frames):null;
 C.style.cursor=overCropDivider?'ew-resize':m==='stack'&&!inkTool&&hover?'pointer':transform&&(m==='edit'||m==='align')?transformCursor(cursor,l):inkTool==='text'?'text':inkTool||rulerMode||viaMode?'crosshair':m==='edit'&&l.visible&&editTool==='move'?'move':m==='edit'&&l.visible&&(editTool!=='pen'||!mask)||m==='align'&&!alignPan?'crosshair':m==='align'?'grab':m==='stack'?'grab':s.tool==='move'?'move':'default';
 if(m==='edit'){
  const base=viewport(R),v=editView(l);
  if(cropPeer){
   ctx.save();rect(cropSplit,0,W-cropSplit,H);
   paintInkLayer(cropPeer,trans(base,cropPeer.matrix),true,cropPeer.opacity,cropSplit,W);
   ctx.restore();
  }else{
   // Keep the ordinary crop composite when the compare tool is closed.
   for(let i=s.layers.length-1;i>=0;i--){
    const layer=s.layers[i];
    if(layer!==l&&layer.visible)paintInkLayer(layer,trans(base,layer.matrix),true,layer.opacity);
   }
  }
  if(l.visible){
   ctx.save();if(cropPeer)rect(0,0,cropSplit,H);
   paintInkLayer(l,v,mask,l.opacity,0,cropPeer?cropSplit:W);
   if(!transform){
    if(editTool==='pen')pathDraw(l,v);
    const points=gesture?.type==='select'?gesture.shape:selection(l);if(points?.length)drawSelection(points,v);
   }
   ctx.restore();
  }
  if(cropPeer){
   ctx.strokeStyle='#80b9ff';ctx.lineWidth=1.5;line({x:cropSplit,y:0},{x:cropSplit,y:H});dot({x:cropSplit,y:H/2},'#80b9ff',6);
  }
  drawFlatVias(base);
  // Clip only the photo and crop tools, never the transform overlay.
  if(l.visible&&transform)drawTransform(l,v);
  const editHint=T(viaMode?'hint.vias':!l.visible?'hint.cropHidden':
   editTool==='move'?(selection(l)?'hint.selectionDone':'hint.cropMove'):
   editTool==='lasso'?'hint.lasso':editTool==='marquee'?'hint.marquee':
   l.closed?(mask?'hint.penMask':'hint.penClosed'):l.nodes.length>=3?'hint.penClose':'hint.pen');
  $('hint').textContent=cropPeer?T('cropWipe.hint',{name:cropPeer.name})+' '+editHint:editHint;
 }else if(m==='align'){
  const root=ref(),single=l===root,a=alignFrame(l,true),b=single?null:alignFrame(root,false),left=single?W:W/2;
  ctx.save();rect(0,0,left,H);paintInkLayer(l,a,!alignCrop,l.opacity,0,left);
  if(alignCrop){
   if(editTool==='pen')pathDraw(l,a);
   else{const points=gesture?.type==='select'?gesture.shape:selection(l);if(points?.length)drawSelection(points,a)}
  }
  if(transform)drawTransform(l,a);
  ctx.restore();
  if(!single){ctx.save();rect(W/2,0,W/2,H);paintInkLayer(root,b,true,root.opacity,W/2,W);ctx.restore();ctx.strokeStyle='#80a4b2';ctx.lineWidth=1;line({x:W/2,y:0},{x:W/2,y:H})}
  if(!alignCrop&&!transform){
   const paintPoints=(layer,v,x,w)=>{
    ctx.save();rect(x,28,w,H-28);
    landmarks(layer).forEach((p,i)=>{if(!p)return;const q=Geo.map(v,p),selected=layer.id===alignSlotLayerId&&i===alignSlot;dot(q,selected?'#ffe19b':'#67ffcb',selected?5:3);annotate(String(i+1),q)});
    ctx.restore();
   };
   paintPoints(l,a,0,left);if(!single)paintPoints(root,b,W/2,W/2);
   const projections=viaProjections(l,R);
   for(let i=0;i<(single?1:2);i++){ctx.save();rect(i*W/2,28,left,H-28);drawFlatVias(projections[i]);ctx.restore()}
  }
  panelLabel(T(single?'align.referencePane':'align.currentPane',{name:l.name}),0);
  if(!single)panelLabel(T('align.referencePane',{name:root.name}),W/2);
  $('hint').textContent=T(viaMode?'hint.vias':alignCrop?(editTool==='pen'?'align.cropHint':selection(l)?'hint.selectionDone':editTool==='lasso'?'hint.lasso':'hint.marquee'):alignPan?'hint.alignPan':single?'align.markReference':'align.markLayer');
 }else if(m==='stack'){
  // Preserve the established back-to-front layer paint order.
  const paintOrder=frames.slice().sort((a,b)=>s.layers.indexOf(a.l)-s.layers.indexOf(b.l));
  for(const a of Geo.stackOrder(paintOrder,s.orbit[1])){
   paintInkLayer(a.l,trans(a.base,a.l.matrix),true,a.l.opacity*.85,0,W,Math.abs(Math.sin(s.orbit[1]))>=.06);
  }
  if(frames.length){
   for(const k of s.vias)if(k.visible!==false){
    const points=frames.map(a=>Geo.map(a.base,k)),yes=picked.has(k.id);
    if(points.length>1){
     ctx.strokeStyle=yes?'#ffd175':'#7dcfc695';ctx.lineWidth=yes?2:1;ctx.setLineDash([4,5]);
     line(points[0],points.at(-1));ctx.setLineDash([]);
     points.slice(1).forEach(p=>viaMark(k,p));
    }
   }
   for(const k of s.vias)viaMark(k,Geo.map(frames[0].base,k),true);
  }
  $('hint').textContent=T('hint.stack');
 }else if(m==='wipe'){
  const v=viewport(R);
  const [a,b]=compareLayers(),x=W*s.wipe;ctx.save();rect(0,0,x,H);paintInkLayer(a,trans(v,a.matrix),true,a.opacity,0,x);ctx.restore();ctx.save();rect(x,0,W-x,H);paintInkLayer(b,trans(v,b.matrix),true,b.opacity,x,W);ctx.restore();
  ctx.strokeStyle='#72f1cb';ctx.lineWidth=1.5;line({x,y:0},{x,y:H});dot({x,y:H/2},'#72f1cb',7);
  panelLabel(a.name,0);panelLabel(b.name,W/2);
  drawFlatVias(v);
  $('hint').textContent=viaMode?T('hint.vias'):s.tool==='move'&&l!==R?T('hint.move'):T('hint.wipe');
 }
 drawInk(s.globalLayer,globalInkViews(frames,true));placeInkBubble();
 if(selectedTrace())$('hint').textContent=T(selectedTrace().single?'trace.selected':'trace.networkSelected',{n:selectedTrace().indices.length});
 else if(inkTool)$('hint').textContent=T(m==='stack'&&Math.abs(Math.sin(s.orbit[1]))<.06?'ink.hint.stackEdge':!inkViews(frames).length?'ink.hint.activeLayer':INK_HINT[inkTool]);
 else if(rulerMode&&m!=='stack'){
  drawRulers();$('hint').textContent=T(!s.ruler||rulerRecalibrate?'ruler.hintReference':'ruler.hintMeasure');
 }else if(hover)annotate(hover.via.label,hover.p);
}
function point(e){const r=C.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top}}
const near=(a,b,d=10)=>Math.hypot(a.x-b.x,a.y-b.y)<=d;
function onPhoto(m,p,l){const q=Geo.map(Geo.inverse(m),p);return q.x>=0&&q.y>=0&&q.x<=l.width&&q.y<=l.height?q:null}
function clipped(p,l){return {x:clamp(p.x,0,l.width),y:clamp(p.y,0,l.height)}}
C.addEventListener('pointerdown',e=>{
 if((e.button!==0&&e.button!==1)||!current()||gesture)return;const l=current(),R=ref(),p=point(e),m=s.mode;
 if((e.shiftKey&&!transform)||e.button===1){gesture={type:'pan',p,data:[...s.pan]}}
 else if(inkTool){
  if(!beginInk(p))return;
  if(!gesture){e.preventDefault();if(routingTool())C.focus({preventScroll:true});return}
 }
 else if(m==='edit'&&cropWipeLayer(l)&&hitsCropDivider(p,l))gesture={type:'cropWipe',p,data:cropWipe.split};
 else if(m==='wipe'&&Math.abs(p.x-W*s.wipe)<12)gesture={type:'wipe',p,data:s.wipe};
 else if(rulerMode&&m!=='stack'){
  const view=rulerViews().find(v=>p.x>=v.left&&p.x<v.right);if(!view)return;
  let a;try{a=Geo.map(Geo.inverse(view.v),p)}catch{return}
  if(!Number.isFinite(a.x)||!Number.isFinite(a.y))return;
  gesture={type:'ruler',p,view,a,b:{...a}};
 }
 else if(viaMode&&m!=='stack'){e.preventDefault();C.focus({preventScroll:true});flatViaClick(p,l,R);return}
 else if(traceMoveMode()&&beginTraceMove(p,inkTarget(),e.detail)){}
 else if(globalInkActive&&m!=='stack'){gesture={type:'pan',p,data:[...s.pan]}}
 else if(m==='edit'&&(!l.visible||!transform&&cropWipeLayer(l)&&p.x>W*cropWipe.split))return;
 else if((m==='edit'||m==='align')&&transform){
  if(m==='align'&&l!==R&&p.x>=W/2)return;
  const v=m==='align'?alignLeft(l):editView(l);
  if(e.ctrlKey||e.metaKey){
   e.preventDefault();C.focus({preventScroll:true});
   transform.pivot=Geo.map(Geo.inverse(v),p);
   draw();return;
  }
  const hit=transformHit(p,l,v);if(!hit)return;
  gesture={type:'transform',p,l,hit,base:m==='align'?alignTransformBase():viewport(ref()),initial:transform.matrix.slice()};
 }else if(m==='edit'&&editTool==='move'){
  if(!onPhoto(editView(l),p,l))return;
  gesture={type:'move',p,l,data:l.matrix.slice(),z:viewport(R)[0]};
 }else if((m==='edit'||m==='align'&&alignCrop)&&editTool!=='pen'){
  if(m==='align'&&l!==R&&p.x>=W/2)return;
  const v=m==='align'?alignFrame(l,true):editView(l),q=onPhoto(v,p,l);if(!q)return;
  gesture={type:'select',p,v,l,tool:editTool,start:q,shape:[q]};
 }else if(m==='edit'&&!mask||m==='align'&&alignCrop){
  if(m==='align'&&l!==ref()&&p.x>=W/2)return;
  const v=m==='align'?alignFrame(l,true):editView(l),q=onPhoto(v,p,l);
  let h=null,i=l.nodes.findIndex(n=>near(Geo.map(v,n),p));
  if(i<0)for(let k=0;k<l.nodes.length;k++){const n=l.nodes[k];if(Math.hypot(n.dx,n.dy)*Math.hypot(v[0],v[1])<3)continue;for(const sign of [1,-1])if(near(Geo.map(v,{x:n.x+n.dx*sign,y:n.y+n.dy*sign}),p,8))h={i:k,sign}}
  if(e.altKey&&i>=0){record(l,'event.anchorRemoved');l.nodes.splice(i,1);if(l.nodes.length<3)l.closed=false;touched('event.anchorRemoved');paintUI();return}
  if(i===0&&!l.closed&&l.nodes.length>=3){closePath();return}
  if(i>=0||h){gesture={type:h?'handle':'anchor',l,i:h?h.i:i,sign:h?.sign||1, p,v,snap:snapshot(l),moved:false}}
  else if(q&&!l.closed&&l.nodes.length<512){pending={...q,dx:0,dy:0};gesture={type:'pen',p,v,l}}
  else return;
 }else if(m==='align'&&alignPan){
  gesture={type:'pan',p,data:[...s.pan]};
 }else if(m==='align'){
  e.preventDefault();C.focus({preventScroll:true});markLandmark(p);return;
 }else if(m==='stack'){
  const hit=viaCanvasHit(p,l,R);
  if(hit){
   e.preventDefault();C.focus({preventScroll:true});
   if(hit.anchor)setViaVisibility([hit.via],hit.via.visible===false);
   else toggleVia(hit.via);
   return
  }
  gesture={type:'orbit',p,last:p,data:[...s.orbit]};
 }else if(m==='wipe'){
  const v=viewport(R);
  const hit=s.vias.find(k=>k.visible!==false&&near(Geo.map(v,k),p,8));if(hit){toggleVia(hit);return}
  if(s.tool==='move'&&l!==R)gesture={type:'move',p,l,data:[...l.matrix],z:v[0]};else gesture={type:'wipe',p,data:s.wipe}
 }else return;
 e.preventDefault();if(inkTool||gesture.type==='traceMove')C.focus({preventScroll:true});C.setPointerCapture(e.pointerId);gesture.pointer=e.pointerId
});
document.addEventListener('pointermove',e=>{
 if(!gesture&&e.target!==C)return;
 const p=point(e),previous=cursor;cursor=p;const g=gesture;
 if(!g){
  if(s&&(inkTool==='eraser'||inkTool==='line'||s.mode==='edit'&&(!mask||transform||cropWipe.enabled)||s.vias.length&&
    (viaCanvasHit(p,current(),ref())||viaCanvasHit(previous,current(),ref()))))draw();
  return
 }
 if(g.pointer!==e.pointerId)return;
 const dx=p.x-g.p.x,dy=p.y-g.p.y;
 if(g.type==='traceMove')updateTraceMove(g,p);
 else if(g.type==='inkStroke'||g.type==='inkErase')updateInk(g,p);
 else if(g.type==='ruler'){
  const q={x:clamp(p.x,g.view.left,g.view.right),y:clamp(p.y,0,H)};
  g.b=Geo.map(Geo.inverse(g.view.v),q);
 }
 else if(g.type==='transform'){updateTransform(g,p)}
 else if(g.type==='select'){
  const q=clipped(Geo.map(Geo.inverse(g.v),p),g.l);
  if(g.tool==='marquee')g.shape=[g.start,{x:q.x,y:g.start.y},q,{x:g.start.x,y:q.y}];
  else if(g.shape.length<511&&!near(Geo.map(g.v,g.shape.at(-1)),p,2))g.shape.push(q);
 }
 else if(g.type==='pen'){if(Math.hypot(dx,dy)>2){const d=delta(Geo.inverse(g.v),dx,dy);pending.dx=clamp(d.dx,-g.l.width,g.l.width);pending.dy=clamp(d.dy,-g.l.height,g.l.height)}}
 else if(g.type==='anchor'||g.type==='handle'){
  if(Math.hypot(dx,dy)>1)g.moved=true;if(!g.moved)return;
  const n=g.l.nodes[g.i],old=g.snap.nodes[g.i];
  if(g.type==='anchor'){const d=delta(Geo.inverse(g.v),dx,dy);Object.assign(n,clipped({x:old.x+d.dx,y:old.y+d.dy},g.l))}
  else{const q=Geo.map(Geo.inverse(g.v),p);n.dx=g.sign*clamp(q.x-n.x,-g.l.width,g.l.width);n.dy=g.sign*clamp(q.y-n.y,-g.l.height,g.l.height)}
 }else if(g.type==='pan')s.pan=[g.data[0]+dx,g.data[1]+dy];
 else if(g.type==='wipe')s.wipe=clamp(p.x/W,0,1);
 else if(g.type==='cropWipe')cropWipe.split=clamp(p.x/W,.03,.97);
 else if(g.type==='move'){g.l.matrix[4]=clamp(g.data[4]+dx/g.z,-1e6,1e6);g.l.matrix[5]=clamp(g.data[5]+dy/g.z,-1e6,1e6)}
 else if(g.type==='orbit'){s.orbit=Geo.stackOrbitDrag(s.orbit,p.x-g.last.x,p.y-g.last.y);g.last=p}
 draw()
});
function end(e,cancel=false){
 const g=gesture;if(!g||e&&g.pointer!==e.pointerId)return;gesture=null;
 if(g.type==='traceMove'){finishTraceMove(g,e,cancel);return}
 if(g.type==='inkStroke'||g.type==='inkErase'){
  if(!cancel){
   if(e)updateInk(g,point(e));
   const layer=inkOwner(g.layer);
   if(layer&&g.type==='inkStroke')editInk('event.inkStroke',[...(layer.ink?.items||[]),g.item],layer);
   else if(layer&&g.changed)editInk('event.inkErased',g.items,layer)
  }
  draw();return
 }
 if(g.type==='ruler'){if(!cancel)addRulerLine(g);draw();return}
 if(g.type==='cropWipe'){if(cancel)cropWipe.split=g.data;draw();return}
 if(g.type==='transform'){if(cancel&&transform)transform.matrix=g.initial}
 else if(g.type==='select'){
  if(!cancel&&validSelection(g.shape,g.v)){
   const key=g.tool==='lasso'?'event.lasso':'event.marquee';
   record(g.l,key);selections.set(g.l.id,g.shape);if(!alignCrop)editTool='move';touched(key);
  }
 }
 else if(g.type==='pen'){if(!cancel&&pending){record(g.l,'event.anchorAdded');g.l.nodes.push(pending);touched('event.anchorAdded')}pending=null}
 else if(g.type==='anchor'||g.type==='handle'){if(cancel)Object.assign(g.l,g.snap);else if(g.moved){const newShape=snapshot(g.l);Object.assign(g.l,g.snap);record(g.l,'event.anchorMoved');Object.assign(g.l,newShape);touched('event.anchorMoved')}}
 else if(g.type==='move'&&!cancel){
  const after=g.l.matrix.slice();
  if(after.some((v,i)=>v!==g.data[i])){g.l.matrix=g.data;record(g.l,'event.moveLayer',{name:g.l.name});g.l.matrix=after;touched('event.moveLayer',{name:g.l.name})}
 }
 else if(cancel){if(g.type==='pan')s.pan=g.data;if(g.type==='wipe')s.wipe=g.data;if(g.type==='orbit')s.orbit=g.data;if(g.type==='move')g.l.matrix=g.data}
 else touched();
 paintUI()
}
document.addEventListener('pointerup',e=>end(e));document.addEventListener('pointercancel',e=>end(e,gesture?.type!=='transform'));
// The document tracks the active pointer through capture changes. Keep
// the latest transform preview if the gesture is interrupted by focus loss.
window.addEventListener('blur',()=>end(null,gesture?.type!=='transform'));
C.addEventListener('dblclick',e=>{if(!traceMoveMode()||gesture)return;const l=inkTarget(),p=point(e),view=inkViews().find(v=>p.x>=v.left&&p.x<v.right),hit=view&&Ink.nearestRoute(l.ink?.items||[],inkPoint(view,p),7/inkScale(view.v),true);if(hit){e.preventDefault();selectTrace(l,hit.index,true);draw()}});
C.addEventListener('pointerleave',()=>{cursor=null;if(!gesture)draw()});
function zoom(f,p={x:W/2,y:H/2}){if(!current())return;const prev=s.zoom,next=clamp(prev*f,.25,12),k=next/prev;
 const cx=s.mode==='align'&&current()!==ref()?(p.x<W/2?W/4:W*3/4):W/2;
 s.pan=[p.x-cx-(p.x-cx-s.pan[0])*k,p.y-H/2-(p.y-H/2-s.pan[1])*k];s.zoom=next;touched();draw()
}
C.addEventListener('wheel',e=>{if(!current())return;e.preventDefault();zoom(Math.exp(-e.deltaY*.0018),point(e))},{passive:false});new ResizeObserver(draw).observe($('stage'));
$('new').onclick=$('start').onclick=()=>act(create);$('save').onclick=()=>{finishInkText(true,false);act(()=>save())};
$('add').onclick=()=>$('photos').click();$('photos').onchange=e=>{const list=[...e.target.files];e.target.value='';act(()=>importPhotos(list))};
$('name').oninput=e=>{if(!s)return;s.autoName=!e.target.value.trim();s.name=e.target.value.trim()||T('session.untitled',{},'zh-CN');$('title').textContent=displayName(s);touched()};
$('name').onchange=e=>{e.target.value=displayName(s);touched('event.renamed');paintUI()};
$('fit').onclick=()=>resetView();$('in').onclick=()=>zoom(1.28);$('out').onclick=()=>zoom(1/1.28);
$('tabs').onclick=e=>{const tab=e.target.closest('button[data-mode]');if(tab&&!tab.disabled)mode(tab.dataset.mode)};
$('export').onclick=()=>act(async()=>{if(!s)return;finishInkText(true,false);const data=structuredClone(s);await save();download(await Store.pack(data),basename(displayName(data))+'.rtproject')});
$('restore').onclick=()=>$('projectFile').click();
const inkTextBubble=$('inkTextBubble'),textInput=$('inkTextValue');
$('cancelInkText').onclick=()=>finishInkText(false);
inkTextBubble.addEventListener('submit',e=>{e.preventDefault();finishInkText(true)});
textInput.addEventListener('keydown',e=>{
 if(e.isComposing)return;
 if(e.key==='Escape'||e.key==='Enter'&&!e.shiftKey){e.preventDefault();e.stopPropagation();finishInkText(e.key==='Enter')}
});
const viaRenameDialog=$('viaRenameDialog'),tracePropertiesDialog=$('tracePropertiesDialog');
$('traceProperties').onclick=openTraceProperties;
$('cancelViaRename').onclick=()=>viaRenameDialog.close();
viaRenameDialog.addEventListener('close',()=>{const id=viaRenameTarget?.id;viaRenameTarget=null;if(id)$('via-rename-'+id)?.focus({preventScroll:true})});
viaRenameDialog.querySelector('form').addEventListener('submit',e=>{
 e.preventDefault();const name=$('viaRenameValue').value.trim(),err=$('viaRenameError'),v=s?.id===viaRenameTarget?.session?s.vias.find(v=>v.id===viaRenameTarget.id):null;
 if(!v){viaRenameDialog.close();return}
 if(!name||name.length>64||/[\u0000-\u001f\u007f]/.test(name)){err.textContent=T('via.invalidName');err.hidden=false;return}
 if(s.vias.some(x=>x!==v&&x.label===name)){err.textContent=T('via.duplicateName');err.hidden=false;return}
 if(name!==v.label)editVias('event.viaRenamed',{from:v.label,to:name},()=>{v.label=name});
 viaRenameDialog.close()
});
$('cancelTraceProperties').onclick=()=>tracePropertiesDialog.close();
tracePropertiesDialog.addEventListener('close',()=>{tracePropertyTarget=null;C.focus({preventScroll:true});draw()});
function paintTraceColor(){
 const color=$('traceColor').value.toLowerCase();
 $('traceColorPreview').style.backgroundColor=/^#[0-9a-f]{6}$/i.test(color)?color:'transparent';
 $('traceColorSwatches').replaceChildren(...INK_COLORS.map(value=>{
  const b=button('',()=>{$('traceColor').value=value;paintTraceColor()},{title:value,pressed:value===color});
  b.className='ink-swatch';b.dataset.color=value;b.style.setProperty('--swatch',value);b.setAttribute('aria-label',T('ink.color')+' '+value);return b
 }))
}
$('traceColor').oninput=paintTraceColor;
tracePropertiesDialog.querySelector('form').addEventListener('submit',e=>{
 e.preventDefault();const target=tracePropertyTarget,err=$('tracePropertiesError'),l=target&&s?.id===target.session?inkOwner(target.layer):null;
 if(!l||!target.indices.every((i,k)=>l.ink?.items[i]===target.originals[k])){tracePropertiesDialog.close();return}
 const raw=$('traceWidth').value,color=$('traceColor').value.trim(),size=Number(raw),net=$('traceNet').value.trim(),route=target.originals.every(i=>i.route);
 const fail=(key,vars={})=>{err.textContent=T(key,vars);err.hidden=false};
 if(raw&&(!Number.isFinite(size)||size<.1||size>100)||color&&!/^#[0-9a-f]{6}$/i.test(color)){fail('trace.invalidProperties');return}
 let nets=l.ink.nets||[];
 if(route&&(net.length>64||/[\u0000-\u001f\u007f]/.test(net))){fail('net.invalid');return}
 if(route&&net&&!nets.includes(net)){if(nets.length>=128){fail('net.limit');return}nets=[...nets,net]}
 const ids=new Set(target.indices);
 let items=l.ink.items.map((i,k)=>ids.has(k)?{...i,...(raw?{size}:{}),...(color?{color:color.toLowerCase()}:{}),...(i.route?{net:net||null}:{})}:i);
 // Width and net changes respect the same connectivity and conflict rules as drawing.
 if(route){
  for(const index of target.indices){const result=Ink.reconcileRoute(items,index);if(result.conflict){fail('net.conflict',{names:result.conflict.join(' / ')});return}items=result.items}
  if(target.originals.some(i=>(i.net||'')!==net)&&target.indices.some(i=>(items[i].net||'')!==net)){fail('trace.connectedNet');return}
 }
 if(JSON.stringify(items)!==JSON.stringify(l.ink.items)){
  if(!editInk('event.traceProperties',items,l,nets)){fail('trace.invalidProperties');return}
  selectTrace(l,target.index,target.single)
 }
 tracePropertiesDialog.close()
});
const netAssignDialog=$('netAssignDialog');
netAssignDialog.addEventListener('close',()=>{netPrompt=null;C.focus({preventScroll:true});draw()});
$('netPromptCancel').onclick=()=>netAssignDialog.close();
netAssignDialog.querySelector('form').addEventListener('submit',e=>{
 e.preventDefault();const prompt=netPrompt,name=$('netPromptName').value.trim(),err=$('netPromptError');
 const l=prompt&&s?.id===prompt.session?inkOwner(prompt.layer):null;
 if(!l){netAssignDialog.close();return}
 const nets=l.ink?.nets||[];
 if(!name||name.length>64||/[\u0000-\u001f\u007f]/.test(name)||!nets.includes(name)&&nets.length>=128){err.textContent=T(nets.length>=128?'net.limit':'net.invalid');err.hidden=false;return}
 const items=l.ink?.items||[],indices=prompt.indices.filter(i=>items[i]?.route&&!items[i].net);
 if(indices.length&&editInk('event.netAssign',Ink.assignNetwork(items,indices,name),l,nets.includes(name)?nets:[...nets,name]))netAssignDialog.close();
});
const rulerDialog=$('rulerDialog');
rulerDialog.addEventListener('close',()=>{rulerCandidate=null;draw()});
$('cancelRuler').onclick=()=>rulerDialog.close();
rulerDialog.querySelector('form').addEventListener('submit',e=>{
 e.preventDefault();
 const g=rulerCandidate,value=Number($('rulerValue').value),scale=value/g?.pixels;
 if(!g||s?.id!==g.session||!Number.isFinite(scale)||scale<=0||
  (s.ruler?.lines||[]).some(seg=>!Number.isFinite(rulerLength(seg.a,seg.b)*scale))){
  $('rulerError').hidden=false;return
 }
 editRuler('event.rulerCalibrated',()=>{
  s.ruler={frame:s.ruler?.frame||I.slice(),scale,lines:[...(s.ruler?.lines||[]),g.seg]};
  rulerRecalibrate=false
 });
 rulerCandidate=null;rulerDialog.close();C.focus({preventScroll:true});draw()
});
const deletionDialog=$('deleteSessionDialog');
let deletionTarget=null;
$('deleteSession').onclick=()=>{
 if(!s||busy||deletionDialog.open)return;
 deletionTarget=s.id;$('deleteSessionName').textContent=displayName(s);deletionDialog.showModal();
};
deletionDialog.querySelector('form').addEventListener('submit',e=>{
 e.preventDefault();
 const id=deletionTarget;deletionTarget=null;deletionDialog.close();
 if(e.submitter?.value!=='delete'||!id||s?.id!==id)return;
 act(async()=>{
  await save();await Store.remove(id);persisted.delete(id);localStorage.removeItem('rt-open');
  await mount(null);await list();if(entries.length)await open(entries[0].id);else state('session.removed');
 });
});

$('projectFile').onchange=e=>{const f=e.target.files[0];e.target.value='';if(!f)return;act(async()=>{
 const candidate=await Store.unpack(f);for(const l of candidate.layers){const bm=await createImageBitmap(l.blob);const ok=bm.width===l.width&&bm.height===l.height;bm.close();if(!ok)throw localizedError('project.sizeMismatch',{name:l.name})}
 await save();await mount(candidate);touched('event.restored');paintUI();await save()
})};
const drop=$('stage');
for(const type of ['dragenter','dragover'])drop.addEventListener(type,e=>{if(e.dataTransfer.types.includes('Files')){e.preventDefault();drop.classList.add('dropping')}});
drop.addEventListener('dragleave',e=>{if(!drop.contains(e.relatedTarget))drop.classList.remove('dropping')});
drop.addEventListener('drop',e=>{e.preventDefault();drop.classList.remove('dropping');const files=[...e.dataTransfer.files];if(files.length)act(()=>importPhotos(files))});
document.addEventListener('keydown',e=>{
 if(!s||e.defaultPrevented||deletionDialog.open||rulerDialog.open||netAssignDialog.open||viaRenameDialog.open||tracePropertiesDialog.open)return;
 const key=e.key.toLowerCase(),mod=e.ctrlKey||e.metaKey;
 if(mod&&key==='s'){e.preventDefault();act(()=>save());return}
 if(e.target.closest?.('input,select,textarea,[contenteditable=true]'))return;
 if(mod&&(key==='z'||key==='y')){e.preventDefault();undo(key==='y'||e.shiftKey);return}
 if(selectedTrace()&&!gesture&&!mod&&!e.altKey&&key==='enter'&&!e.target.closest?.('button')){e.preventDefault();openTraceProperties();return}
 if(selectedTrace()&&!mod&&!e.altKey&&(key==='delete'||key==='escape')){e.preventDefault();if(gesture)end(null,true);if(key==='escape'){traceSelected=null;draw()}else if(!e.repeat)deleteTrace();return}
 const inkKey=['brush','eraser','text'].find(tool=>TOOL_KEYS[tool].toLowerCase()===key);
 if(!mod&&!e.altKey&&inkKey&&current()){e.preventDefault();setInkTool(inkKey==='brush'?(drawingTool()?inkTool:'line'):inkKey);return}
 if(routingTool()&&key==='tab'&&!mod&&!e.altKey&&!e.shiftKey){e.preventDefault();$(paletteFolded?'paletteFold':'netToggle')?.click();return}
 if(inkTool&&key==='escape'){e.preventDefault();if(inkTextCandidate)finishInkText(false);else if(gesture)end(null,true);else if(routingTool())finishRouting();else setInkTool(inkTool);return}
 if(inkTool&&!mod&&key==='enter'&&!e.target.closest?.('button')){e.preventDefault();return}
 if(!mod&&!e.altKey&&key===TOOL_KEYS.ruler.toLowerCase()&&current()&&s.mode!=='stack'){e.preventDefault();setRulerTool(!rulerMode);return}
 if(rulerMode&&key==='escape'){e.preventDefault();if(gesture)end(null,true);else setRulerTool(false);return}
 if(rulerMode&&!mod&&key==='enter'&&!e.target.closest?.('button')){e.preventDefault();return}
 if(!globalInkActive&&!mod&&!e.altKey&&key==='t'&&current()){e.preventDefault();startTransform();return}
 const viaScope=!globalInkActive&&(viaMode||(manager==='vias'&&!!e.target.closest?.('#vias')));
 if(viaScope&&!transform&&!gesture&&!e.altKey){
  if(mod&&(key==='a'||key==='d')){e.preventDefault();selectVias(key==='a');return}
  if(!mod&&(key==='delete'||key==='h')){
   e.preventDefault();if(e.repeat)return;
   const selected=s.vias.filter(v=>picked.has(v.id));
   if(key==='delete')deleteVias(selected);
   else setViaVisibility(selected,!selected.some(v=>v.visible!==false));
   return
  }
 }
 if(key==='escape'&&viaMode&&!gesture){e.preventDefault();setViaTool(false);return}
 if(!mod&&!e.altKey&&key===TOOL_KEYS.via.toLowerCase()&&current()&&s.mode!=='stack'){e.preventDefault();setViaTool();return}
 if(!mod&&!e.altKey&&key===TOOL_KEYS.move.toLowerCase()&&current()&&['align','wipe','stack'].includes(s.mode)){
  e.preventDefault();activateMove();return
 }
 if(!mod&&!e.altKey&&s.mode==='align'&&((key===TOOL_KEYS.align.toLowerCase()&&current())||(key==='escape'&&!transform&&(alignPan||alignCrop)))){
  e.preventDefault();activateAlignPoints();return
 }
 if(globalInkActive){if(!mod&&!e.altKey&&key===TOOL_KEYS.move.toLowerCase()){e.preventDefault();setInkTool(inkTool);return}return}
 if(s.mode==='align'&&!transform){
  const cropTool={p:'pen',r:'marquee',l:'lasso'}[key];
  if(!mod&&!e.altKey&&cropTool){e.preventDefault();startAlignCrop(cropTool);return}
  if(alignCrop&&mod&&key==='d'){e.preventDefault();deselect();return}
  if(key==='enter'&&alignCrop&&!e.target.closest?.('button')){e.preventDefault();if(editTool==='pen')closePath();else selectionMask();return}
  if(!mod&&!e.altKey&&!alignCrop&&!viaMode&&!alignPan){
   if(key==='n'){e.preventDefault();if(!e.repeat)markLandmark(cursor);return}
   if(/^[1-9]$/.test(key)||key==='['||key===']'){e.preventDefault();selectedSlot(key==='['?alignSlot-1:key===']'?alignSlot+1:Number(key)-1);return}
   if(key==='delete'){e.preventDefault();if(!e.repeat)removeLandmark();return}
   if(key==='enter'&&!e.target.closest?.('button')){e.preventDefault();alignApply();return}
  }
  return;
 }
 if(s.mode!=='edit'&&s.mode!=='align')return;
 if(transform&&!mod&&!e.altKey&&['arrowleft','arrowright','arrowup','arrowdown'].includes(key)){
  e.preventDefault();
  if(gesture)return;
  const step=e.shiftKey?10:1;
  const i=key==='arrowleft'||key==='arrowright'?4:5;
  const sign=key==='arrowleft'||key==='arrowup'?-1:1;
  transform.matrix[i]=clamp(transform.matrix[i]+sign*step,-1e6,1e6);
  draw();return
 }
 if(key==='escape'){if(transform)finishTransform(false);else if(gesture)end(null,true);else deselect();return}
 if(key==='enter'&&e.target.closest?.('button')&&!transform)return;
 if(key==='enter'){e.preventDefault();if(transform)finishTransform(true);else if(selection())selectionMask();else closePath();return}
 if(mod&&key==='d'&&selection()){e.preventDefault();deselect();return}
 if(!mod&&!e.altKey){const tool=['move','pen','marquee','lasso'].find(name=>TOOL_KEYS[name].toLowerCase()===key);if(tool){e.preventDefault();setTool(tool)}}
});
const hp=$('historyPanel'), hb=$('historyBar'), bodyHistory=$('historyBody'), fold=$('collapseHistory');
fold.onclick=()=>{bodyHistory.hidden=!bodyHistory.hidden;fold.setAttribute('aria-expanded',!bodyHistory.hidden);fold.querySelector('path').setAttribute('d',bodyHistory.hidden?'m6 10 6 6 6-6':'m6 14 6-6 6 6')};
let historyDrag=null;
hb.addEventListener('pointerdown',e=>{
 if(e.button!==0||e.target.closest('button'))return;const a=hp.getBoundingClientRect(),b=drop.getBoundingClientRect();
 historyDrag={id:e.pointerId,x:e.clientX,y:e.clientY,l:a.left-b.left,t:a.top-b.top};
 e.preventDefault();
});
document.addEventListener('pointermove',e=>{
 if(historyDrag?.id!==e.pointerId)return;const g=historyDrag;
 hp.style.right='auto';hp.style.left=clamp(g.l+e.clientX-g.x,0,Math.max(0,drop.clientWidth-hp.offsetWidth))+'px';
 hp.style.top=clamp(g.t+e.clientY-g.y,0,Math.max(0,drop.clientHeight-hb.offsetHeight))+'px';
});
for(const t of ['pointerup','pointercancel'])document.addEventListener(t,e=>{if(historyDrag?.id===e.pointerId)historyDrag=null});
window.addEventListener('blur',()=>{historyDrag=null});
const themeStorage='rt-theme',themeToggle=$('themeToggle');
const reduceMotion=matchMedia('(prefers-reduced-motion: reduce)');
let themeTransition=null;
function themeText(){
 const light=document.documentElement.dataset.theme==='light';
 themeToggle.replaceChildren(svgIcon(light?'moon':'sun'));
 const label=T(light?'workbench.themeDark':'workbench.themeLight');
 themeToggle.title=label;themeToggle.setAttribute('aria-label',label);
}
function setTheme(theme,remember=false){
 document.documentElement.dataset.theme=theme==='light'?'light':'dark';
 if(remember){try{localStorage.setItem(themeStorage,document.documentElement.dataset.theme)}catch{}}
 themeText();draw();
}
let savedTheme;try{savedTheme=localStorage.getItem(themeStorage)}catch{}
setTheme(savedTheme);
themeToggle.onclick=()=>{
 const next=document.documentElement.dataset.theme==='light'?'dark':'light';
 if(reduceMotion.matches||!document.startViewTransition){setTheme(next,true);return}
 if(themeTransition){themeTransition.skipTransition();return}
 // Swap matching colors in one paint, then dissolve the two complete views.
 const transition=document.startViewTransition(()=>setTheme(next,true));
 themeTransition=transition;
 transition.ready.catch(()=>{});
 transition.finished.catch(()=>{}).finally(()=>{if(themeTransition===transition)themeTransition=null});
};

const sidebarStorage='rt-sidebar-collapsed',sidebarSizeStorage='rt-sidebar-width';
const sidebarPane=$('sidebar'),sidebarGrip=$('sidebarDivider'),sidebarToggle=$('sidebarToggle');
const sidebarCompact=matchMedia('(max-width:760px)'),sidebarSmall=matchMedia('(max-width:1020px)');
const minSidebar=160,maxSidebar=420;
let sidebarWidth=0,sidebarDrag=null,sidebarMotion=null;
const defaultSidebar=()=>sidebarSmall.matches?170:245;
const sidebarLimit=()=>Math.max(minSidebar,Math.min(maxSidebar,Math.floor(document.body.clientWidth*.42)));
function sidebarText(){
 const collapsed=sidebarPane.hidden,compact=sidebarCompact.matches;
 const label=T(collapsed?'workbench.sidebarExpand':'workbench.sidebarCollapse');
 sidebarToggle.setAttribute('aria-expanded',String(!collapsed));
 sidebarToggle.setAttribute('aria-label',label);sidebarToggle.title=label;
 sidebarGrip.setAttribute('aria-label',T('workbench.sidebarDivider'));
 sidebarGrip.title=T(compact?'workbench.sidebarDragVertical':'workbench.sidebarDrag');
 sidebarGrip.setAttribute('aria-orientation',compact?'horizontal':'vertical');
 sidebarGrip.setAttribute('aria-valuemin','0');
 sidebarGrip.setAttribute('aria-valuemax',String(compact?100:sidebarLimit()));
 sidebarGrip.setAttribute('aria-valuenow',String(collapsed?0:compact?100:Math.round(sidebarPane.getBoundingClientRect().width)));
}
function stopSidebarMotion(){
 if(!sidebarMotion)return;
 const motion=sidebarMotion;sidebarMotion=null;
 motion.grid.cancel();motion.pane.cancel();document.body.classList.remove('sidebar-slide-out');
}
function setSidebar(collapsed,width=sidebarWidth,remember=false){
 const body=document.body,compact=sidebarCompact.matches;
 const animate=remember&&collapsed!==sidebarPane.hidden&&!reduceMotion.matches;
 const dimension=compact?'gridTemplateRows':'gridTemplateColumns';
 const from=animate?getComputedStyle(body)[dimension]:null;
 const opacity=animate?Number(getComputedStyle(sidebarPane).opacity):0;
 const wasHidden=sidebarPane.hidden;
 stopSidebarMotion();
 sidebarWidth=Number.isFinite(width)&&width>0?clamp(width,minSidebar,maxSidebar):0;
 sidebarPane.hidden=collapsed;sidebarPane.inert=collapsed;
 body.classList.toggle('sidebar-collapsed',collapsed);
 if(sidebarWidth)body.style.setProperty('--sidebar-px',sidebarWidth+'px');
 else body.style.removeProperty('--sidebar-px');
 sidebarText();
 if(animate){
  const to=getComputedStyle(body)[dimension],timing={duration:190,easing:'cubic-bezier(.22,.72,.26,1)'};
  if(from!==to){
   if(collapsed)body.classList.add('sidebar-slide-out');
   const grid=body.animate([{[dimension]:from},{[dimension]:to}],timing);
   const pane=sidebarPane.animate([{opacity:wasHidden?0:opacity},{opacity:collapsed?0:1}],timing);
   const motion={grid,pane};sidebarMotion=motion;
   grid.onfinish=()=>{if(sidebarMotion===motion){stopSidebarMotion();sidebarText()}};
  }
 }
 if(remember){try{localStorage.setItem(sidebarStorage,collapsed?'1':'0');localStorage.setItem(sidebarSizeStorage,String(sidebarWidth))}catch{}}
}
let sidebarCollapsed=false;
try{sidebarCollapsed=localStorage.getItem(sidebarStorage)==='1';sidebarWidth=Number(localStorage.getItem(sidebarSizeStorage))||0}catch{}
setSidebar(sidebarCollapsed);
sidebarToggle.onclick=()=>setSidebar(!sidebarPane.hidden,sidebarWidth,true);
sidebarGrip.addEventListener('pointerdown',e=>{
 if(e.button!==0||sidebarDrag)return;
 stopSidebarMotion();
 sidebarDrag={id:e.pointerId,x:e.clientX,y:e.clientY,compact:sidebarCompact.matches,
  start:sidebarPane.hidden?0:sidebarPane.getBoundingClientRect().width,hidden:sidebarPane.hidden,width:sidebarWidth,moved:false};
 sidebarGrip.focus({preventScroll:true});document.body.classList.add('resizing-sidebar');e.preventDefault();
});
function moveSidebar(e){
 const g=sidebarDrag;if(!g||g.id!==e.pointerId)return;
 const delta=g.compact?e.clientY-g.y:e.clientX-g.x;
 if(!g.moved&&Math.abs(delta)<(g.compact?18:g.hidden?22:4))return;
 g.moved=true;
 if(g.compact){setSidebar(delta<=0,g.width);return}
 const next=g.start+delta;
 const collapsed=g.hidden?next<22:next<105;
 setSidebar(collapsed,collapsed?g.width:clamp(next,minSidebar,sidebarLimit()));
}
function endSidebar(e,cancel=false){
 const g=sidebarDrag;if(!g||(e&&e.pointerId!==g.id))return;
 if(e&&!cancel)moveSidebar(e);
 sidebarDrag=null;document.body.classList.remove('resizing-sidebar');
 if(cancel)setSidebar(g.hidden,g.width);
 else if(g.moved)setSidebar(sidebarPane.hidden,sidebarWidth,true);
}
document.addEventListener('pointermove',moveSidebar);
document.addEventListener('pointerup',e=>endSidebar(e));
document.addEventListener('pointercancel',e=>endSidebar(e,true));
window.addEventListener('blur',()=>endSidebar(null,true));
sidebarGrip.addEventListener('keydown',e=>{
 const compact=sidebarCompact.matches,open=compact?'ArrowDown':'ArrowRight',close=compact?'ArrowUp':'ArrowLeft';
 if(!['Home','End','Enter',open,close].includes(e.key))return;
 e.preventDefault();
 const hidden=sidebarPane.hidden,width=sidebarPane.getBoundingClientRect().width;
 if(e.key==='Enter')setSidebar(!hidden,sidebarWidth,true);
 else if(e.key==='Home'||(compact&&e.key===close))setSidebar(true,sidebarWidth,true);
 else if(e.key==='End')setSidebar(false,compact?sidebarWidth:sidebarLimit(),true);
 else if(e.key===open)setSidebar(false,hidden||compact?sidebarWidth:Math.min(sidebarLimit(),width+24),true);
 else if(!hidden)setSidebar(width<=minSidebar+1,width<=minSidebar+1?sidebarWidth:Math.max(minSidebar,width-24),true);
});
window.addEventListener('resize',()=>{stopSidebarMotion();sidebarText()});

const inspectorStorage='rt-inspector-collapsed', inspectorSizeStorage='rt-inspector-width';
const inspector=$('inspector'),divider=$('inspectorDivider'),workspace=$('workspace');
const compactInspector=matchMedia('(max-width:760px)'),smallInspector=matchMedia('(max-width:1020px)');
const minInspector=168,maxInspector=520;
const defaultInspector=()=>smallInspector.matches?225:284;
let inspectorWidth=0,inspectorDrag=null;
function maxPanelWidth(){return clamp(workspace.clientWidth-270,minInspector,maxInspector)}
function panelText(){
 const hidden=inspector.hidden, compact=compactInspector.matches;
 divider.setAttribute('aria-label',T('workbench.inspectorDivider'));
 divider.title=T(compact?'workbench.inspectorDragVertical':'workbench.inspectorDrag');
 divider.setAttribute('aria-orientation',compact?'horizontal':'vertical');
 divider.setAttribute('aria-valuemin','0');divider.setAttribute('aria-valuemax',compact?'100':String(maxPanelWidth()));
 const value=hidden?0:compact?100:Math.round(clamp(inspectorWidth||defaultInspector(),minInspector,maxPanelWidth()));
 divider.setAttribute('aria-valuenow',String(value));
 divider.setAttribute('aria-valuetext',T(hidden?'workbench.inspectorClosed':'workbench.inspectorOpen'));
}
function setInspector(collapsed,width=inspectorWidth,remember=false){
 inspectorWidth=Number.isFinite(width)&&width>0?clamp(width,minInspector,maxInspector):0;
 inspector.hidden=collapsed;
 workspace.classList.toggle('inspector-collapsed',collapsed);
 if(inspectorWidth)workspace.style.setProperty('--inspector-px',inspectorWidth+'px');
 else workspace.style.removeProperty('--inspector-px');
 panelText();
 if(remember){
  try{localStorage.setItem(inspectorStorage,collapsed?'1':'0');localStorage.setItem(inspectorSizeStorage,String(inspectorWidth))}catch{}
 }
}
let inspectorCollapsed=false;
try{inspectorCollapsed=localStorage.getItem(inspectorStorage)==='1';inspectorWidth=Number(localStorage.getItem(inspectorSizeStorage))||0}catch{}
setInspector(inspectorCollapsed);
divider.addEventListener('pointerdown',e=>{
 if(e.button!==0||inspectorDrag)return;
 inspectorDrag={id:e.pointerId,x:e.clientX,y:e.clientY,compact:compactInspector.matches,
  start:inspector.hidden?0:inspector.getBoundingClientRect().width,
  previous:inspectorWidth||defaultInspector(),hidden:inspector.hidden,moved:false};
 divider.focus({preventScroll:true});workspace.classList.add('resizing-inspector');e.preventDefault();
});
function moveInspector(e){
 const g=inspectorDrag;if(!g||g.id!==e.pointerId)return;
 if(g.compact){
  const dy=e.clientY-g.y;if(Math.abs(dy)<18)return;
  g.moved=true;setInspector(dy>0,g.previous);
 }else{
  const dx=e.clientX-g.x;if(!g.moved&&Math.abs(dx)<4)return;
  g.moved=true;const next=g.start-dx;
  setInspector(next<118,next<118?g.previous:clamp(next,minInspector,maxPanelWidth()));
 }
}
document.addEventListener('pointermove',moveInspector);
function endInspector(e,cancel=false){
 const g=inspectorDrag;if(!g||(e&&e.pointerId!==g.id))return;
 if(e&&!cancel)moveInspector(e);
 inspectorDrag=null;workspace.classList.remove('resizing-inspector');
 if(cancel)setInspector(g.hidden,g.previous);
 else if(g.moved)setInspector(inspector.hidden,inspectorWidth,true);
}
document.addEventListener('pointerup',e=>endInspector(e));
document.addEventListener('pointercancel',e=>endInspector(e,true));
window.addEventListener('blur',()=>endInspector(null,true));
divider.addEventListener('keydown',e=>{
 const compact=compactInspector.matches,open=compact?'ArrowUp':'ArrowLeft',close=compact?'ArrowDown':'ArrowRight';
 if(!['Home','End','Enter',open,close].includes(e.key))return;
 e.preventDefault();
 const w=inspector.hidden?0:inspector.getBoundingClientRect().width;
 if(e.key==='Enter')setInspector(!inspector.hidden,inspectorWidth,true);
 else if(e.key==='Home'||(compact&&e.key===close))setInspector(true,inspectorWidth,true);
 else if(e.key==='End'||(compact&&e.key===open))setInspector(false,compact?inspectorWidth:maxPanelWidth(),true);
 else if(e.key===open)setInspector(false,w?clamp(w+24,minInspector,maxPanelWidth()):inspectorWidth,true);
 else if(w<=minInspector+1)setInspector(true,inspectorWidth,true);
 else setInspector(false,Math.max(minInspector,w-24),true);
});
new ResizeObserver(panelText).observe(workspace);
I18n.onChange(()=>{sidebarText();themeText();panelText();paintStatus();paintUI()});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&pendingSave)save()});
(async()=>{await list();const id=localStorage.getItem('rt-open');if(entries.some(x=>x.id===id))await open(id);else paintUI()})().catch(fail);
