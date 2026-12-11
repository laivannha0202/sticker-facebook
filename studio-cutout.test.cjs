const test=require('node:test');
const assert=require('node:assert/strict');
const C=require('./studio-cutout.js');

test('client point maps to image pixels for non-square image with offset and CSS scaling',()=>{
  // Ảnh 512×342 hiển thị ở 256×171 CSS px, lệch (10,20): điểm giữa màn hình ↔ (256,171).
  const box={left:10,top:20,width:256,height:171};
  const p=C.clientToImage(138,105.5,box,512,342);
  assert.equal(p.x,256);
  assert.equal(p.y,171);
  const q=C.clientToImage(-50,9999,box,512,342);
  assert.deepEqual(q,{x:0,y:342});
});

test('rect from drag is normalized, clamped and rejected when too small',()=>{
  assert.deepEqual(C.rectFromPoints({x:100.4,y:50.2},{x:20,y:10},512,342),{x:20,y:10,w:81,h:41});
  assert.deepEqual(C.rectFromPoints({x:-30,y:-5},{x:600,y:400},512,342),{x:0,y:0,w:512,h:342});
  assert.equal(C.rectFromPoints({x:5,y:5},{x:5.5,y:20},512,342),null);
});

test('rect validity mirrors worker rules (inside image, leaves background, non-square)',()=>{
  assert.equal(C.isValidRect({x:35,y:0,w:410,h:342},512,342),true);
  assert.equal(C.isValidRect({x:0,y:0,w:512,h:342},512,342),false);
  assert.equal(C.isValidRect({x:500,y:0,w:20,h:10},512,342),false);
  assert.equal(C.isValidRect(null,512,342),false);
});

test('stroke ignores repeated pixel and flattens with new flag on first point of each stroke',()=>{
  const a={keep:true,r:6,points:[]};
  assert.equal(C.appendPoint(a,{x:3,y:3}),true);
  assert.equal(C.appendPoint(a,{x:3,y:3}),false);
  C.appendPoint(a,{x:9,y:3});
  const b={keep:false,r:2,points:[{x:1,y:1}]};
  const flat=C.toBridgeStrokes([a,b]);
  assert.equal(C.countPoints([a,b]),3);
  assert.deepEqual(flat,[
    {x:3,y:3,keep:true,r:6,new:true},
    {x:9,y:3,keep:true,r:6},
    {x:1,y:1,keep:false,r:2,new:true},
  ]);
});

test('brush radius clamps to 1..60 with default 4',()=>{
  assert.equal(C.clampBrush(undefined),4);
  assert.equal(C.clampBrush(0),1);
  assert.equal(C.clampBrush(999),60);
  assert.equal(C.clampBrush('12'),12);
});

test('history undo/redo keeps states and push clears redo branch',()=>{
  const h=C.createHistory({rect:null,strokes:[]});
  h.push({rect:{x:1,y:1,w:5,h:5},strokes:[]});
  h.push({rect:{x:1,y:1,w:5,h:5},strokes:[{keep:true}]});
  assert.equal(h.undo(),true);
  assert.equal(h.current().strokes.length,0);
  assert.equal(h.canRedo(),true);
  assert.equal(h.redo(),true);
  assert.equal(h.current().strokes.length,1);
  h.undo();
  h.push({rect:null,strokes:[]});
  assert.equal(h.canRedo(),false);
  assert.equal(h.undo(),true);
  assert.equal(h.undo(),true);
  assert.equal(h.undo(),false);
});

test('history respects the limit by dropping oldest states',()=>{
  const h=C.createHistory(0,3);
  for(let i=1;i<=5;i++)h.push(i);
  let steps=0;
  while(h.undo())steps++;
  assert.equal(steps,3);
  assert.equal(h.current(),2);
});

test('undo/redo shortcuts map Ctrl/Cmd combinations only',()=>{
  assert.equal(C.historyShortcut({ctrlKey:true,key:'z'}),'undo');
  assert.equal(C.historyShortcut({metaKey:true,shiftKey:true,key:'Z'}),'redo');
  assert.equal(C.historyShortcut({ctrlKey:true,key:'y'}),'redo');
  assert.equal(C.historyShortcut({key:'z'}),null);
  assert.equal(C.historyShortcut({ctrlKey:true,key:'s'}),null);
});

test('brush cursor radius scales with display size',()=>{
  assert.equal(C.brushScreenRadius(8,{width:256},512),4);
});
