'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),Ink=require('../../web/js/ink.js');
const p=(x,y=0)=>({x,y});
test('round eraser can cut the middle of a long sparse stroke without erasing either end',()=>{
 const parts=Ink.cutStroke([p(0),p(100)],p(50),p(50),10);
 assert.equal(parts.length,2);assert.deepEqual(parts[0],[p(0),p(40)]);assert.deepEqual(parts[1],[p(60),p(100)])
});
test('a swept eraser clips between pointer events and handles dots',()=>{
 const parts=Ink.cutStroke([p(0),p(100)],p(30,-10),p(70,10),5);
 assert.equal(parts.length,2);assert.ok(parts[0].at(-1).x<50&&parts[1][0].x>50);
 assert.deepEqual(Ink.cutStroke([p(50)],p(0),p(100),2),[]);
 const untouched=[p(0,20),p(100,20)];assert.equal(Ink.cutStroke(untouched,p(0),p(100),2)[0],untouched)
});
test('eraser hit test recognizes a text bounding box and excludes remote strokes',()=>{
 assert.equal(Ink.segmentHitsBox(p(0,5),p(50,5),{x:20,y:0,w:10,h:10}),true);
 assert.equal(Ink.segmentHitsBox(p(0,20),p(50,20),{x:20,y:0,w:10,h:10},2),false)
});

const route=(a,b,net=null)=>({kind:'stroke',route:true,net,color:'#ff0000',size:2,points:[a,b]});
test('same-layer route components propagate a named net transitively and reject shorts',()=>{
 const a=route(p(0),p(10),'GND'), b=route(p(20),p(30)),c=route(p(30),p(40));
 const merged=Ink.joinRoute([a,b,c],route(p(10),p(20)));
 assert.deepEqual(merged.items.map(x=>x.net),['GND','GND','GND','GND']);
 assert.deepEqual(new Set(Ink.joinRoute([a,route(p(20),p(30),'VCC')],route(p(10),p(20))).conflict),new Set(['GND','VCC']));
 assert.equal(Ink.routesTouch(a,route(p(5,-10),p(5,10))),true);
 assert.equal(Ink.routesTouch(a,route(p(0,3),p(10,3))),false);
 assert.equal(Ink.component([a,{...b,route:undefined}],1).length,0);
 assert.deepEqual(Ink.nearestRoute([a],p(4,1),3).point,p(4));
});

test('ordinary brush strokes cannot snap, merge, bridge or acquire route networks',()=>{
 const a=route(p(0),p(10),'GND'), b=route(p(20),p(30),'VCC');
 const brush={kind:'stroke',color:'#ff0000',size:4,points:[p(5),p(25)]};
 const items=[a,b,brush];
 assert.equal(Ink.routesTouch(a,brush),false);
 assert.equal(Ink.nearestRoute([brush],p(15),2),null);
 assert.deepEqual(Ink.component(items,0),[0]);
 assert.deepEqual(Ink.selectionIndices(items,2),[2]);
 assert.deepEqual(Ink.reconcileRoute(items,2).items,items);
 assert.equal(Ink.joinRoute([a,b],brush).conflict,undefined);
});

test('moving a trace keeps its index and reconciles connectivity without changing the originals',()=>{
 const a=route(p(0),p(10),'GND'), b=route(p(20),p(30)), c=route(p(40),p(50),'VCC');
 const moved={...b,points:[p(10),p(20)]};
 const result=Ink.reconcileRoute([a,moved,c],1);
 assert.deepEqual(result.items.map(i=>i.net),['GND','GND','VCC']);
 assert.equal(b.net,null);
 assert.deepEqual(new Set(Ink.reconcileRoute([a,{...moved,points:[p(10),p(40)]},c],1).conflict),new Set(['GND','VCC']));
 const legacy={...a,route:undefined,net:undefined};
 assert.equal(Ink.nearestRoute([legacy],p(4),2),null);
 assert.equal(Ink.nearestRoute([legacy],p(4),2,true).index,0);
});

test('network selection traverses only touching routes of the same name, not isolated names or other nets',()=>{
 const items=[route(p(0),p(10),'GND'),route(p(10),p(20),'GND'),route(p(40),p(50),'GND'),route(p(20),p(40),'VCC'),route(p(80),p(90)),route(p(90),p(100))];
 assert.deepEqual(Ink.selectionIndices(items,0),[0,1]);assert.deepEqual(Ink.selectionIndices(items,0,true),[0]);
 assert.deepEqual(Ink.selectionIndices(items,2),[2]);assert.deepEqual(Ink.selectionIndices(items,3),[3]);assert.deepEqual(Ink.selectionIndices(items,4),[4,5]);
});
