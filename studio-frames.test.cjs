const test=require('node:test');
const assert=require('node:assert/strict');
const F=require('./studio-frames.js');

test('trim/speed/reverse/pingpong/fps resample delays',()=>{
  const frames=[{delayMs:100},{delayMs:100},{delayMs:100},{delayMs:100}];
  const t1=F.buildTimeline(frames,{trimStart:1,trimEnd:3});
  assert.equal(t1.frames.length,2);
  const t2=F.buildTimeline(frames,{speed:2});
  assert.deepEqual(t2.delays,[50,50,50,50]);
  const t3=F.buildTimeline(frames,{reverse:true});
  assert.equal(t3.frames[0].delayMs,100);
  const t4=F.buildTimeline(frames,{pingpong:true});
  assert.equal(t4.frames.length,6); // 0,1,2,3,2
  const t5=F.buildTimeline(frames,{fps:8,srcFps:30});
  assert.ok(t5.frames.length<=4);
});

test('crop math',()=>{
  const c=F.cropRect(100,80,{x:10,y:10,w:50,h:40});
  assert.deepEqual(c,{x:10,y:10,w:50,h:40});
  const c2=F.cropRect(100,80,{x:-5,y:-5,w:200,h:200});
  assert.equal(c2.x,0);assert.equal(c2.y,0);
});

test('outline dilation keeps alpha and interior',()=>{
  const F=require('./studio-frames.js');
  // 4x4: solid center square
  const w=4,h=4,rgba=new Uint8ClampedArray(w*h*4);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=(y*w+x)*4;const solid=(x>=1&&x<=2&&y>=1&&y<=2);
    rgba[i]=10;rgba[i+1]=20;rgba[i+2]=30;rgba[i+3]=solid?255:0;
  }
  const out=F.outlineAlpha(rgba,w,h,1,{r:200,g:0,b:0,a:255});
  // interior unchanged
  const ci=(1*4+1)*4;assert.equal(out[ci+3],255);assert.equal(out[ci],10);
  // a corner that was transparent becomes outline (adjacent to solid)
  const corner=(0*4+0)*4;assert.ok(out[corner+3]>0);assert.equal(out[corner],200);
});

test('rounded corners cut corner alpha only, keep center and non-square edges',()=>{
  const w=40,h=20,rgba=new Uint8ClampedArray(w*h*4).fill(255);
  const out=F.roundCornerAlpha(rgba,w,h,8);
  const at=(x,y)=>out[(y*w+x)*4+3];
  assert.equal(at(0,0),0);           // corner pixel fully cut
  assert.equal(at(w-1,h-1),0);
  assert.equal(at(20,10),255);       // interior untouched
  assert.equal(at(20,0),255);        // top edge between corners untouched
  assert.equal(at(0,10),255);        // left edge between corners untouched
  assert.equal(F.roundCornerAlpha(rgba,w,h,0)[0*4+3],255);
  // radius clamped to half the short side: 99 on 40×20 must not leave a solid row/column gap
  const big=F.roundCornerAlpha(rgba,w,h,99);
  assert.equal(big[(10*w+20)*4+3],255);
});
