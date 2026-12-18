/* ReverseTrace interface internationalization. Catalog strings are rendered as text only. */
(function(root){
  'use strict';
  const DEFAULT='zh-CN', KEY='rt-locale';
  const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
  const normalize=value=>typeof value==='string'&&/^en(?:-|$)/i.test(value)?'en':DEFAULT;
  const local={
    "zh-CN":{
  "saving": "正在保存…",
  "saved": "已保存",
  "saved.manual": "已手动保存",
  "saved.auto": "已自动保存",
  "restored": "已恢复会话",
  "session.missing": "没有找到这个会话",
  "session.untitled": "未命名电路板",
  "session.choose": "选择一个会话",
  "session.removeConfirm": "删除这个本机会话？不会删除磁盘原图；应用内状态需靠已导出的工程恢复。",
  "session.removed": "已删除本机会话",
  "photos.one": "{n} 张照片",
  "photos.many": "{n} 张照片",
  "photo.sizeMismatch": "照片尺寸不一致：{name}",
  "photo.decodeFailed": "无法解码：{name}",
  "photo.layerLimit": "会话最多 {n} 层",
  "photo.notImported": "未导入：{items}",
  "project.sizeMismatch": "工程照片尺寸与记录不一致：{name}",
  "reference.badTransform": "该参考图的变换无效",
  "crop.pngFailed": "无法生成 PNG",
  "crop.fileSuffix": "-裁图.png",
  "alignment.done": "对齐已应用，请用卷帘复核",
  "layer.removeConfirm": "仅从本会话移除「{name}」？不会删除原照片。",
  "layer.hide": "隐藏图层",
  "layer.show": "显示图层",
  "layer.refShort": "基",
  "layer.up": "上移",
  "layer.down": "下移",
  "layer.reorder": "拖动排序，也可用右侧箭头",
  "layer.agentCropReview": "Agent 裁图待复核",
  "layer.agentAlignReview": "Agent 配准待复核",
  "layer.withMask": "有钢笔遮罩",
  "layer.original": "原图",
  "layer.reference": "参考图",
  "layer.aligned": "已配准",
  "layer.unaligned": "未配准",
  "layer.setReference": "设为参考图",
  "layer.remove": "移除",
  "layer.opacity": "图层透明度",
  "layer.offsetX": "X 偏移",
  "layer.offsetY": "Y 偏移",
  "layer.move": "移动图层",
  "contour.wait": "请等图层加载完毕",
  "contour.unknown": "背景或轮廓不够明确，未覆盖任何钢笔编辑。请手动描边。",
  "contour.preview": "黄色虚线是建议轮廓；接受之前不会修改原路径。",
  "contour.suggest": "建议轮廓",
  "contour.accept": "接受建议",
  "contour.ignore": "忽略建议",
  "pen.tool": "钢笔",
  "pen.close": "闭合路径",
  "pen.showAnchors": "显示锚点",
  "pen.previewMask": "预览遮罩",
  "pen.undo": "撤销",
  "pen.redo": "重做",
  "pen.clear": "清空路径",
  "pen.export": "导出裁图 PNG",
  "align.pairs.one": "{n} 组控制点",
  "align.pairs.many": "{n} 组控制点",
  "align.undoPoint": "撤销一点",
  "align.loadPoints": "读取已保存点",
  "align.apply": "应用对齐",
  "align.pending": "待配对",
  "align.currentPane": "待对齐 · {name}",
  "align.referencePane": "参考 · {name}",
  "wipe.left": "左",
  "wipe.right": "右",
  "wipe.slider": "卷帘",
  "stack.spacing": "层间距",
  "stack.reset": "重置视角",
  "via.add": "添加过孔",
  "via.heading": "过孔标注",
  "via.show": "显示",
  "via.hide": "隐藏",
  "via.delete": "删除",
  "hint.import": "导入照片后开始。",
  "hint.mask": "已预览透明裁图。原图不会被覆盖。",
  "hint.pen": "单击落锚点；拖动拉手柄；首点闭合。闭合后仍可拖动锚点和手柄；Alt 单击删除锚点。",
  "hint.alignChoose": "请在图层列表选择另一张照片。",
  "hint.alignMatch": "在右侧点击同一个孔位或焊盘。",
  "hint.alignPoints": "先点左图，再点右图的同一位置。建议在全板分散选 4–6 组点。",
  "hint.stack": "拖动画布旋转；图层复用同一组过孔坐标。此视图不添加过孔。",
  "hint.vias": "点击画布连续添加过孔，无需确认。",
  "hint.move": "拖动当前图层；Shift 拖动平移画布。",
  "hint.wipe": "拖动竖线比较任意两图。",
  "hint.overlay": "选择图层调整透明度、偏移或添加过孔。",
  "event.created": "新建会话",
  "event.photos": "导入 {n} 张照片",
  "event.photosSingle": "导入 {n} 张照片",
  "event.reference": "更换对齐参考图",
  "event.penRedo": "重做钢笔编辑",
  "event.penUndo": "撤销钢笔编辑",
  "event.penClosed": "闭合钢笔路径：{name}",
  "event.align": "应用 {n} 组对齐点，拟合中位偏差 {error} px",
  "event.layerOrder": "调整图层顺序",
  "event.layerRemoved": "移除会话图层：{name}",
  "event.suggestion": "采用自动轮廓建议：{name}",
  "event.cleared": "清空钢笔路径",
  "event.viaDeleted": "删除过孔 {label}",
  "event.anchorRemoved": "移除钢笔锚点",
  "event.viaAdded": "添加过孔 {label}",
  "event.renamed": "更新会话名称",
  "event.restored": "从备份恢复（独立会话）",
  "event.agentReview": "Agent 自动裁剪与配准 · {n} 层待复核",
  "event.agentReviewSingle": "Agent 自动裁剪与配准 · {n} 层待复核",
  "err.point": "坐标无效",
  "err.transform": "变换矩阵无效",
  "err.inverse": "变换不可逆",
  "err.precision": "变换超出精度范围",
  "err.overlap": "定位点重合或超出精度范围",
  "err.collinear": "定位点接近共线，请选择分散在板上的点",
  "err.pairCount": "至少需要两组对应点",
  "err.complex": "会话数据过于复杂",
  "err.textLength": "会话文本太长",
  "err.serialize": "会话字段必须是可序列化的数据",
  "err.field": "会话字段无效",
  "err.sessionInfo": "会话名称、编号或日期无效",
  "err.layerCount": "图层数量超限",
  "err.eventsLength": "会话记录过长",
  "err.event": "会话记录无效",
  "err.layerId": "图层编号或名称无效",
  "err.dimensions": "图层尺寸超限",
  "err.outline": "钢笔轮廓无效",
  "err.alignment": "图层定位无效",
  "err.visibility": "图层显示设置无效",
  "err.mirror": "图层镜像设置无效",
  "err.noLayer": "所引用图层不存在",
  "err.sessionLayers": "会话或图层数量无效",
  "err.layer": "图层无效",
  "err.image": "图片格式不支持或单张超过 32 MB",
  "err.totalBytes": "会话原图合计超过 384 MB",
  "err.manifestLimit": "会话索引超过 4 MB",
  "err.archiveSize": "会话文件大小无效",
  "err.archiveType": "不是支持的 ReverseTrace 会话文件",
  "err.archiveIndex": "会话文件索引损坏",
  "err.archiveVersion": "不支持的会话版本",
  "err.archivePhotos": "会话文件缺少图片",
  "err.photoIndex": "图片文件索引损坏",
  "err.truncatedPhotos": "会话图片已截断或超过限制",
  "err.extraArchiveData": "会话文件有多余数据",
  "err.closeOlder": "请关闭旧版 ReverseTrace 标签页后重试",
  "err.dbAbort": "本地数据库事务取消",
  "err.sessionId": "无效的会话编号"
},
    en:{
  "saving": "Saving…",
  "saved": "Saved",
  "saved.manual": "Saved manually",
  "saved.auto": "Autosaved",
  "restored": "Session restored",
  "session.missing": "This session could not be found.",
  "session.untitled": "Untitled board",
  "session.choose": "Select a session",
  "session.removeConfirm": "Delete this local session? Original files on disk are kept. Restoring your work requires a previously exported project.",
  "session.removed": "Local session deleted",
  "photos.one": "{n} photo",
  "photos.many": "{n} photos",
  "photo.sizeMismatch": "Photo dimensions do not match: {name}",
  "photo.decodeFailed": "Could not decode: {name}",
  "photo.layerLimit": "Sessions support at most {n} layers",
  "photo.notImported": "Not imported: {items}",
  "project.sizeMismatch": "Photo dimensions do not match the project record: {name}",
  "reference.badTransform": "The reference image has an invalid transform.",
  "crop.pngFailed": "Could not generate the PNG.",
  "crop.fileSuffix": "-crop.png",
  "alignment.done": "Alignment applied. Check the result in Wipe comparison.",
  "layer.removeConfirm": "Remove “{name}” from this session only? The original photo will not be deleted.",
  "layer.hide": "Hide layer",
  "layer.show": "Show layer",
  "layer.refShort": "Ref",
  "layer.up": "Move up",
  "layer.down": "Move down",
  "layer.reorder": "Drag to reorder, or use the arrow buttons",
  "layer.agentCropReview": "Review Agent crop",
  "layer.agentAlignReview": "Review Agent alignment",
  "layer.withMask": "Pen mask",
  "layer.original": "Original",
  "layer.reference": "Reference",
  "layer.aligned": "Aligned",
  "layer.unaligned": "Not aligned",
  "layer.setReference": "Set as reference",
  "layer.remove": "Remove",
  "layer.opacity": "Layer opacity",
  "layer.offsetX": "X offset",
  "layer.offsetY": "Y offset",
  "layer.move": "Move layer",
  "contour.wait": "Wait for the layer to finish loading.",
  "contour.unknown": "The outline is uncertain. Your pen edits are unchanged; trace the edge manually.",
  "contour.preview": "The yellow dashed line is a suggestion. Your path stays unchanged unless you accept it.",
  "contour.suggest": "Suggest outline",
  "contour.accept": "Accept suggestion",
  "contour.ignore": "Dismiss suggestion",
  "pen.tool": "Pen",
  "pen.close": "Close path",
  "pen.showAnchors": "Show anchors",
  "pen.previewMask": "Preview mask",
  "pen.undo": "Undo",
  "pen.redo": "Redo",
  "pen.clear": "Clear path",
  "pen.export": "Export cropped PNG",
  "align.pairs.one": "{n} point pair",
  "align.pairs.many": "{n} point pairs",
  "align.undoPoint": "Undo last point",
  "align.loadPoints": "Load saved points",
  "align.apply": "Apply alignment",
  "align.pending": "Match this point",
  "align.currentPane": "Moving image · {name}",
  "align.referencePane": "Reference · {name}",
  "wipe.left": "Left",
  "wipe.right": "Right",
  "wipe.slider": "Wipe",
  "stack.spacing": "Layer spacing",
  "stack.reset": "Reset view",
  "via.add": "Add via",
  "via.heading": "Via markers",
  "via.show": "Show",
  "via.hide": "Hide",
  "via.delete": "Delete",
  "hint.import": "Import photos to get started.",
  "hint.mask": "Previewing the transparent crop. The original is unchanged.",
  "hint.pen": "Click to add an anchor. Drag to pull Bézier handles. Click the first anchor to close the path. Drag anchors or handles to edit; Alt-click an anchor to remove it.",
  "hint.alignChoose": "Select another photo from the layer list.",
  "hint.alignMatch": "Click the matching hole or pad on the right.",
  "hint.alignPoints": "Click a feature on the left, then the matching feature on the right. Choose 4–6 pairs spread across the board.",
  "hint.stack": "Drag to rotate. Layers share the same via coordinates; add vias in another view.",
  "hint.vias": "Click the canvas to add vias without a confirmation step.",
  "hint.move": "Drag to move the active layer; Shift-drag to pan the canvas.",
  "hint.wipe": "Drag the divider to compare the selected photos.",
  "hint.overlay": "Select a layer to adjust opacity or position, or to add vias.",
  "event.created": "Created session",
  "event.photos": "Imported {n} photos",
  "event.photosSingle": "Imported {n} photo",
  "event.reference": "Changed alignment reference",
  "event.penRedo": "Redid pen edit",
  "event.penUndo": "Undid pen edit",
  "event.penClosed": "Closed pen path: {name}",
  "event.align": "Applied {n} point pairs; median fit error {error} px",
  "event.layerOrder": "Reordered layers",
  "event.layerRemoved": "Removed layer from session: {name}",
  "event.suggestion": "Accepted suggested outline: {name}",
  "event.cleared": "Cleared pen path",
  "event.viaDeleted": "Deleted via {label}",
  "event.anchorRemoved": "Removed pen anchor",
  "event.viaAdded": "Added via {label}",
  "event.renamed": "Renamed session",
  "event.restored": "Restored backup as a separate session",
  "event.agentReview": "Agent crop and alignment · {n} layers to review",
  "event.agentReviewSingle": "Agent crop and alignment · {n} layer to review",
  "err.point": "Invalid coordinates.",
  "err.transform": "Invalid transformation matrix.",
  "err.inverse": "The transformation is not invertible.",
  "err.precision": "The transformation exceeds the supported precision.",
  "err.overlap": "Control points overlap or exceed the supported precision.",
  "err.collinear": "Control points are nearly collinear. Select points spread across the board.",
  "err.pairCount": "At least two matching point pairs are required.",
  "err.complex": "The session data is too complex.",
  "err.textLength": "Session text is too long.",
  "err.serialize": "Session fields must be serializable.",
  "err.field": "Invalid session field.",
  "err.sessionInfo": "Invalid session name, ID, or date.",
  "err.layerCount": "Too many layers.",
  "err.eventsLength": "The session history is too long.",
  "err.event": "Invalid session history entry.",
  "err.layerId": "Invalid layer ID or name.",
  "err.dimensions": "Layer dimensions exceed the limit.",
  "err.outline": "Invalid pen outline.",
  "err.alignment": "Invalid layer alignment.",
  "err.visibility": "Invalid layer display settings.",
  "err.mirror": "Invalid layer mirroring setting.",
  "err.noLayer": "A referenced layer is missing.",
  "err.sessionLayers": "Invalid session or layer count.",
  "err.layer": "Invalid layer.",
  "err.image": "Unsupported image type or image exceeds 32 MiB.",
  "err.totalBytes": "The original photos exceed 384 MiB combined.",
  "err.manifestLimit": "The session index exceeds 4 MiB.",
  "err.archiveSize": "Invalid project file size.",
  "err.archiveType": "Not a supported ReverseTrace project file.",
  "err.archiveIndex": "The project file index is corrupt.",
  "err.archiveVersion": "Unsupported project file version.",
  "err.archivePhotos": "Photos are missing from the project file.",
  "err.photoIndex": "The photo file index is corrupt.",
  "err.truncatedPhotos": "Photos in the project file are truncated or over the limit.",
  "err.extraArchiveData": "The project file contains unexpected trailing data.",
  "err.closeOlder": "Close older ReverseTrace tabs and try again.",
  "err.dbAbort": "The local save was canceled.",
  "err.sessionId": "Invalid session ID."
}
  };
  const ext=root.RT_STATIC_MESSAGES||{};
  const catalog=Object.freeze(Object.fromEntries(Object.keys(local).map(lang=>[lang,Object.freeze({...ext[lang],...local[lang]})])));
  const get=()=>{try{return root.localStorage?.getItem(KEY)}catch{return null}};
  let language=normalize(get());
  const has=(key,lang=language)=>own(catalog[normalize(lang)],key);
  function text(key,vars={},lang=language){
    const primary=catalog[normalize(lang)],base=catalog[DEFAULT];
    const phrase=own(primary,key)?primary[key]:own(base,key)?base[key]:String(key);
    return phrase.replace(/\{([a-zA-Z][\w]*)\}/g,(_,k)=>Object.hasOwn(vars,k)?String(vars[k]):'{'+k+'}');
  }
  const dependErrors=new Map(Object.entries(local[DEFAULT]).filter(([k])=>k.startsWith('err.')).map(([k,v])=>[v,k]));
  const error=message=>dependErrors.has(message)?text(dependErrors.get(message)):String(message??'');
  const count=(base,n)=>text(base+(n===1?'.one':'.many'),{n:number(n)});
  function number(value,options){
    return new Intl.NumberFormat(language,options).format(value);
  }
  function date(value,options){
    return new Intl.DateTimeFormat(language,options).format(new Date(value));
  }
  function projectEvent(key,vars={}){
    return {at:Date.now(),label:text(key,vars,DEFAULT),i18n:{key,vars}};
  }
  const simpleEvents=new Map(Object.entries(local[DEFAULT]).filter(([key,value])=>key.startsWith('event.')&&!value.includes('{')).map(([key,value])=>[value,key]));
  const historical=[
    [/^导入 (\d+) 张照片$/,(x)=>text(+x===1?'event.photosSingle':'event.photos',{n:number(+x)})],
    [/^应用 (\d+) 组对齐点，拟合中位偏差 ([\d.]+) px$/,(n,e)=>text('event.align',{n:number(+n),error:number(+e,{minimumFractionDigits:2,maximumFractionDigits:2})})],
    [/^闭合钢笔路径：(.+)$/,(name)=>text('event.penClosed',{name})],
    [/^移除会话图层：(.+)$/,(name)=>text('event.layerRemoved',{name})],
    [/^采用自动轮廓建议：(.+)$/,(name)=>text('event.suggestion',{name})],
    [/^添加过孔 (.+)$/,(label)=>text('event.viaAdded',{label})],
    [/^删除过孔 (.+)$/,(label)=>text('event.viaDeleted',{label})],
    [/^Agent 自动裁剪与配准 · (\d+) 层待复核$/,(x)=>text(+x===1?'event.agentReviewSingle':'event.agentReview',{n:number(+x)})]
  ];
  function eventLabel(entry){
    if(!entry)return '';
    if(typeof entry.i18n?.key==='string'&&entry.i18n.key.startsWith('event.')&&has(entry.i18n.key)){
      const vars=Object.fromEntries(Object.entries(entry.i18n.vars||{}).filter(([,v])=>typeof v==='string'||Number.isFinite(v)).map(([k,v])=>[k,typeof v==='number'?number(v,k==='error'?{minimumFractionDigits:2,maximumFractionDigits:2}:undefined):v]));
      return text(entry.i18n.key,vars);
    }
    if(simpleEvents.has(entry.label))return text(simpleEvents.get(entry.label));
    for(const [re,fn] of historical){const m=re.exec(entry.label);if(m)return fn(...m.slice(1));}
    return entry.label||'';
  }
  function apply(doc=root.document){
    if(!doc)return;
    const html=doc.documentElement;
    html.lang=language;
    if(html.dataset.i18nDocumentTitle)doc.title=text(html.dataset.i18nDocumentTitle);
    for(const item of doc.querySelectorAll('[data-i18n]'))item.textContent=text(item.dataset.i18n);
    for(const [attr,target] of [['title','title'],['aria-label','aria-label'],['placeholder','placeholder']]){
      for(const item of doc.querySelectorAll('[data-i18n-'+attr+']'))item.setAttribute(target,text(item.getAttribute('data-i18n-'+attr)));
    }
    for(const item of doc.querySelectorAll('[data-i18n-value]'))item.value=text(item.dataset.i18nValue);
    for(const control of doc.querySelectorAll('[data-i18n-locale]'))control.value=language;
  }
  const listeners=new Set();
  function setLocale(value,persist=true){
    const next=normalize(value);
    if(persist){try{root.localStorage?.setItem(KEY,next)}catch{}}
    const changed=next!==language;
    language=next;apply();
    if(changed)for(const fn of listeners)fn(language);
    return language;
  }
  const api=Object.freeze({text,has,error,count,number,date,projectEvent,eventLabel,apply,setLocale,normalize,
    get locale(){return language},catalog, onChange(fn){listeners.add(fn);return ()=>listeners.delete(fn)}});
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.I18n=api;
  if(root.document){
    apply();
    root.document.addEventListener('change',e=>{if(e.target.matches?.('[data-i18n-locale]'))setLocale(e.target.value)});
    root.addEventListener('storage',e=>{if(e.key===KEY||e.key===null)setLocale(get(),false)});
  }
})(globalThis);
