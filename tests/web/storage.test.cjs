'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const Store = require('../../web/js/storage.js');
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jP1sAAAAASUVORK5CYII=', 'base64');
const board = () => ({
  id:'my-board_01', name:'测试 PCB', updated:1700000000000, active:'photo', reference:'photo', mode:'crop',
  viewport:{x:43.25,y:-21}, events:[{at:1700000000000,label:'裁图'}], layers:[{
    id:'photo',name:'top.png',blob:new Blob([png],{type:'image/png'}),width:1,height:1,
    nodes:[{x:0,y:0,dx:0.1,dy:0},{x:1,y:0,dx:0,dy:0},{x:1,y:1,dx:0,dy:0}],closed:true,
    matrix:[1,0,0,1,-4,2],visible:false,opacity:0.25,flip:true
  }]
});
test('archive round-trip preserves original bytes, paths, transforms and UI state with fresh identity',async()=>{
  const source = board();
  const packed = await Store.pack(source);
  const result = await Store.unpack(packed);
  assert.notEqual(result.id,source.id);
  assert.equal(result.name,source.name);
  assert.deepEqual(result.viewport,source.viewport);
  assert.deepEqual(result.events,source.events);
  assert.deepEqual({...result.layers[0],blob:undefined},{...source.layers[0],blob:undefined});
  assert.deepEqual(Buffer.from(await result.layers[0].blob.arrayBuffer()),png);
});
test('rejects non-raster/SVG and invalid project references',async()=>{
  const s = board(); s.layers[0].blob = new Blob(['svg'],{type:'image/svg+xml'});
  await assert.rejects(Store.pack(s),/图片格式/);
  const r = board(); r.active = 'wrong';
  await assert.rejects(Store.pack(r),/图层不存在/);
});
test('rejects truncated, extended and foreign archives',async()=>{
  const p = await Store.pack(board());
  await assert.rejects(Store.unpack(p.slice(0,p.size-1)),/截断/);
  await assert.rejects(Store.unpack(new Blob([p,'X'])),/多余/);
  await assert.rejects(Store.unpack(new Blob(['FAKE_ARCHIVE'])),/不是支持/);
});
test('rejects metadata with embedded unsafe field names and invalid curves',async()=>{
  const p = board(); p.viewport = JSON.parse('{"x":43,"__proto__":{}}');
  await assert.rejects(Store.pack(p),/字段无效/);
  const b = board(); b.layers[0].nodes.pop();
  await assert.rejects(Store.pack(b),/轮廓无效/);
});
test('an empty session round-trips without fixed sample layers',async()=>{
  const s = {...board(),layers:[],active:null,reference:''};
  const r = await Store.unpack(await Store.pack(s));
  assert.deepEqual(r.layers,[]);
});

test('calibrated ruler and measurement lines round-trip; invalid scale is rejected',async()=>{
  const s=board();
  s.ruler={scale:.125,frame:[1,0,0,1,0,0],lines:[{a:{x:0,y:0},b:{x:40,y:0},visible:false}]};
  const r=await Store.unpack(await Store.pack(s));
  assert.deepEqual(r.ruler,s.ruler);
  s.ruler.lines[0].visible='false';
  await assert.rejects(Store.pack(s),/测量数据无效/);
  s.ruler.lines[0].visible=false;
  s.ruler.scale=0;
  await assert.rejects(Store.pack(s),/测量数据无效/);
  s.ruler.scale=1;s.ruler.frame=[0,0,0,0,0,0];
  await assert.rejects(Store.pack(s),/测量数据无效/);
});

test('vector annotations round-trip without altering original bytes and reject invalid data',async()=>{
  const s=board();
  s.ink={frame:[1,0,0,1,0,0],items:[{kind:'stroke',color:'#ff0000',size:4,points:[{x:1,y:2},{x:12,y:2}]},{kind:'text',color:'#00ff00',size:16,text:'test',at:{x:4,y:6}}]};
  const r=await Store.unpack(await Store.pack(s));
  assert.deepEqual(r.ink,s.ink);assert.deepEqual(Buffer.from(await r.layers[0].blob.arrayBuffer()),png);
  s.layers[0].ink=s.ink;delete s.ink;
  const layerArchive=await Store.unpack(await Store.pack(s));
  assert.deepEqual(layerArchive.layers[0].ink,s.layers[0].ink);
  assert.equal(layerArchive.ink,undefined);
  s.layers[0].ink.items[0].size=-1;await assert.rejects(Store.pack(s),/注释数据无效/);
});

test('route names and geometry round-trip, reject invalid references',async()=>{
 const s=board();s.layers[0].ink={frame:[1,0,0,1,0,0],nets:['GND','VCC'],items:[{kind:'stroke',route:true,net:'GND',color:'#ff0000',size:3,points:[{x:1,y:2},{x:12,y:2}]}]};
 const r=await Store.unpack(await Store.pack(s));assert.deepEqual(r.layers[0].ink,s.layers[0].ink);
 s.layers[0].ink.items[0].net='UNKNOWN';await assert.rejects(Store.pack(s));
 s.layers[0].ink.items[0].net='GND';s.layers[0].ink.nets=['GND','GND'];await assert.rejects(Store.pack(s));
});

test('manual alignment mirror axes preserve state in a project archive',async()=>{
 const s=board();s.layers[0].alignMirror=[true,false];
 const r=await Store.unpack(await Store.pack(s));assert.deepEqual(r.layers[0].alignMirror,[true,false]);
 s.layers[0].alignMirror=[true,'false'];await assert.rejects(Store.pack(s));
});

test('alignment view-only matrix round-trips separately from board placement',async()=>{
 const s=board();s.layers[0].alignViewMatrix=[0,1,-1,0,42,-12];
 const r=await Store.unpack(await Store.pack(s));assert.deepEqual(r.layers[0].alignViewMatrix,s.layers[0].alignViewMatrix);
 assert.deepEqual(r.layers[0].matrix,s.layers[0].matrix);
 s.layers[0].alignViewMatrix=[0,0,0,0,0,0];await assert.rejects(Store.pack(s));
});

test('global transparent layer persists independently of photo data',async()=>{
 const s=board();s.globalLayer={id:'global-test',visible:false,opacity:.4,ink:{frame:[1,0,0,1,3,4],nets:['GND'],items:[{kind:'stroke',route:true,net:'GND',color:'#abcdef',size:4,points:[{x:1,y:2},{x:4,y:5}]}]}};
 const restored=await Store.unpack(await Store.pack(s));assert.deepEqual(restored.globalLayer,s.globalLayer);assert.equal(restored.layers.length,1);
 s.globalLayer.opacity=1.5;await assert.rejects(Store.pack(s));s.globalLayer.opacity=.4;s.globalLayer.id=s.layers[0].id;await assert.rejects(Store.pack(s));
});
