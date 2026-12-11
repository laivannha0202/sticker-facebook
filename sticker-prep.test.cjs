const test=require('node:test'),assert=require('node:assert/strict');
const prep=require('./sticker-prep.js');
test('animated WebP within limits is kept byte-for-byte, never rasterized',()=>{
  assert.deepEqual(prep.decide({mime:'image/webp',info:{animated:true,width:512,height:512,frames:12},bytes:600000}),{action:'keep'});
});
test('animated WebP over 1 MB or over 512px is rejected with a reason, not silently altered',()=>{
  assert.equal(prep.decide({mime:'image/webp',info:{animated:true,width:512,height:512},bytes:1_200_000}).action,'reject');
  assert.equal(prep.decide({mime:'image/webp',info:{animated:true,width:600,height:512},bytes:1000}).action,'reject');
});
test('static 512x512 WebP kept; other static images are rasterized; GIF goes through the encoder',()=>{
  assert.equal(prep.decide({mime:'image/webp',info:{animated:false,width:512,height:512},bytes:62644}).action,'keep');
  assert.equal(prep.decide({mime:'image/webp',info:{animated:false,width:300,height:200},bytes:5000}).action,'raster');
  assert.equal(prep.decide({mime:'image/png',info:null,bytes:5000}).action,'raster');
  assert.equal(prep.decide({mime:'image/gif',info:null,bytes:5000}).action,'gif');
});
test('support() never hides stickers and explains unsupported ones',()=>{
  assert.equal(prep.support({mime:'image/webp',animated:true,bytes:600000}).ok,true);
  const big=prep.support({mime:'image/webp',animated:true,bytes:1_500_000});assert.equal(big.ok,false);assert.match(big.reason,/1 MB/);
  assert.equal(prep.support({mime:'image/gif',animated:true,bytes:1000}).ok,true);
});
