const {test}=require('node:test');
const assert=require('node:assert/strict');
const {removeEdgeBackground}=require('./image.js');
test('removes connected background, preserves subject and enclosed matching region',()=>{
 const w=7,h=7,data=new Uint8ClampedArray(w*h*4).fill(255);
 for(let y=1;y<6;y++)for(let x=1;x<6;x++){const i=(y*w+x)*4;data[i]=200;data[i+1]=0;data[i+2]=0;}
 const center=(3*w+3)*4;data[center]=255;data[center+1]=255;data[center+2]=255;
 const out=removeEdgeBackground(data,w,h,20);
 assert.equal(out[3],0);assert.equal(out[(1*w+1)*4+3],255);assert.equal(out[center+3],255);
 assert.equal(data[3],255);
});
test('transparent corners do not remove opaque dark subject',()=>{
 const data=new Uint8ClampedArray(3*3*4);data[4*4+3]=255;
 const out=removeEdgeBackground(data,3,3,50);assert.equal(out[4*4+3],255);
});
test('tolerance controls removal of near-background pixels',()=>{
 const data=new Uint8ClampedArray([255,255,255,255,240,240,240,255,255,255,255,255,255,255,255,255,240,240,240,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255]);
 assert.equal(removeEdgeBackground(data,3,3,10)[4*4+3],255);
 assert.equal(removeEdgeBackground(data,3,3,30)[4*4+3],0);
});
test('subject in one corner is preserved instead of becoming another background color',()=>{
 const w=7,h=7,data=new Uint8ClampedArray(w*h*4).fill(255);
 for(const i of [0,1,8,9,16,17,24]){data[i*4]=180;data[i*4+1]=20;data[i*4+2]=20;}
 const out=removeEdgeBackground(data,w,h,30);
 assert.equal(out[3],255);assert.equal(out[24*4+3],255);assert.equal(out[(w*h-1)*4+3],0);
});
test('soft edges receive partial alpha without altering the opaque subject',()=>{
 const w=5,h=5,data=new Uint8ClampedArray(w*h*4).fill(255);
 data[7*4]=230;data[7*4+1]=230;data[7*4+2]=230;
 data[12*4]=0;data[12*4+1]=0;data[12*4+2]=0;
 const out=removeEdgeBackground(data,w,h,20,{softness:40});
 assert.ok(out[7*4+3]>0&&out[7*4+3]<255);assert.equal(out[12*4+3],255);assert.equal(data[7*4+3],255);
});
test('already transparent image with subject touching border is preserved',()=>{
 const data=new Uint8ClampedArray(7*7*4);data[3*7*4+3]=255;data[(3*7+1)*4+3]=255;
 assert.deepEqual(removeEdgeBackground(data,7,7,45,{softness:12}),data);
});
