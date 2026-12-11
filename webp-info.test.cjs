const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('path');
const sharp=require(path.join(__dirname,'bridge','node_modules','sharp'));
const info=require('./webp-info.js');

test('parse static webp from sharp',async()=>{
  const buf=await sharp({create:{width:64,height:48,channels:4,background:{r:0,g:0,b:0,alpha:0}}}).webp().toBuffer();
  const ab=buf.buffer.slice(buf.byteOffset,buf.byteOffset+buf.byteLength);
  const meta=info.parseWebp(ab);
  assert.equal(meta.width,64);
  assert.equal(meta.height,48);
  assert.equal(meta.animated,false);
  assert.equal(meta.alpha,true);
});
