'use strict';
const {test}=require('node:test'), A=require('node:assert/strict'), fs=require('node:fs'), vm=require('node:vm'), path=require('node:path');
const read=f=>fs.readFileSync(path.join(__dirname,'../..',f),'utf8');
vm.runInThisContext(read('web/js/i18n-static.js'),{filename:'i18n-static.js'});
const I=require('../../web/js/i18n.js');

test('all static, dynamic and accessible labels have complete parallel catalogs',()=>{
  const zh=Object.keys(I.catalog['zh-CN']).sort(),en=Object.keys(I.catalog.en).sort();
  A.deepEqual(zh,en);
  for(const file of ['index.html','agent-guide.html'])for(const [,key] of read(file).matchAll(/data-i18n(?:-[\w-]+)?="([^"]+)"/g)){
    A.ok(I.has(key,'en'),file+': '+key);
  }
  const dynamic=read('web/js/app.js');
  A.doesNotMatch(dynamic,/\p{Script=Han}/u);
  for(const [,key] of dynamic.matchAll(/\b(?:T|state|localizedError|touched)\('([\w.]+)'/g))A.ok(I.has(key,'en'),key);
  for(const key of zh){
    const placeholders=s=>[...s.matchAll(/\{([a-zA-Z][\w]*)\}/g)].map(m=>m[1]).sort();
    A.deepEqual(placeholders(I.catalog['zh-CN'][key]),placeholders(I.catalog.en[key]),key);
  }
  for(const file of ['web/js/geometry.js','web/js/storage.js'])for(const [,msg] of read(file).matchAll(/["']([^"']*\p{Script=Han}[^"']*)["']/gu)){
    if(/[\r\n]/.test(msg))continue;
    A.ok(Object.values(I.catalog['zh-CN']).includes(msg),file+': '+msg);
  }
});

test('locale selection, counts and text-only parameters',()=>{
  I.setLocale('zh-CN');
  const seen=[],off=I.onChange(l=>seen.push(l));
  I.setLocale('en');
  A.equal(I.count('photos',1),'1 photo');
  A.equal(I.count('photos',2),'2 photos');
  A.equal(I.text('layer.removeConfirm',{name:'<untrusted.png>'}), 'Remove “<untrusted.png>” from this session only? The original photo will not be deleted.');
  A.equal(I.error('变换不可逆'),'The transformation is not invertible.');
  I.setLocale('zh-CN');
  A.equal(I.count('photos',2),'2 张照片');
  A.deepEqual(seen,['en','zh-CN']);
  off();
  A.equal(I.normalize('en-US'),'en');A.equal(I.normalize('xx'),'en');
});

test('initial language uses a saved choice or only the browser primary language',()=>{
  const load=(navigator,saved,denied=false)=>{const context={navigator,localStorage:{getItem(){if(denied)throw new Error('blocked');return saved}}};vm.runInNewContext(read('web/js/i18n.js'),context);return context.I18n.locale};
  for(const tag of ['zh-CN','zh-TW','zh-Hant-HK','cmn','yue'])A.equal(load({languages:[tag,'en-US']}),'zh-CN');
  A.equal(load({languages:['ja-JP','zh-CN'],language:'zh-CN'}),'en');
  A.equal(load({languages:[],language:'zh-SG'},null,true),'zh-CN');
  A.equal(load(undefined),'en');
  A.equal(load({language:'zh-CN'},'en'),'en');
  A.equal(load({language:'en-US'},'zh-CN'),'zh-CN');
  A.equal(load({language:'de-DE'},'invalid'),'en');
});

test('portable history has a Chinese fallback and translates known legacy records',()=>{
  I.setLocale('en');
  const e=I.projectEvent('event.penClosed',{name:'原照片.png'});
  A.equal(e.label,'闭合钢笔路径：原照片.png');
  A.equal(I.eventLabel(e),'Closed pen path: 原照片.png');
  A.equal(I.eventLabel({label:'导入 1 张照片'}),'Imported 1 photo');
  A.equal(I.eventLabel({label:'Agent 自动裁剪与配准 · 1 层待复核'}),'Agent crop and alignment · 1 layer to review');
  A.equal(I.eventLabel({label:'保留原备注'}),'保留原备注');
  I.setLocale('zh-CN');
  A.equal(I.eventLabel(e),e.label);
});
