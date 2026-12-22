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
