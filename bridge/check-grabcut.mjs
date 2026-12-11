import {readFileSync,writeFileSync} from 'node:fs';
import {removeWithGrabcut,stopU2net} from './u2net.mjs';
import assert from 'node:assert/strict';
import sharp from 'sharp';
const image='data:image/png;base64,'+readFileSync(new URL('./test-artifacts/u2net-input.png',import.meta.url)).toString('base64');
const alphaAt=async(buffer,x,y)=>{
  const {data,info}=await sharp(buffer).ensureAlpha().raw().toBuffer({resolveWithObject:true});
  return data[(y*info.width+x)*4+3];
};
try{
 const start=performance.now();
 const result=await removeWithGrabcut(image,[35,0,410,342]);
 const output=Buffer.from(result.png,'base64');assert.equal(output.toString('ascii',1,4),'PNG');
 writeFileSync(new URL('./test-artifacts/grabcut-output.png',import.meta.url),output);
 console.log(JSON.stringify({method:'grabcut',elapsedMs:Math.round(performance.now()-start),processingMs:result.elapsedMs,bytes:output.length}));
 await assert.rejects(removeWithGrabcut(image,[0,0,512,342]),/Khung/);
 await assert.rejects(removeWithGrabcut(image,[35,0,410,342],[{x:250,y:160,keep:true,r:61}]),/không hợp lệ/);
 await assert.rejects(removeWithGrabcut(image,[35,0,410,342],Array.from({length:2501},()=>({x:1,y:1,keep:true}))),/2500/);
 const corrected=await removeWithGrabcut(image,[35,0,410,342],[{x:250,y:160,keep:true},{x:480,y:300,keep:false}]);
 assert.ok(corrected.png.length>100);
 // Brush strokes with radius: points 200px apart are joined by a thick segment, so the midpoint is forced.
 const thick=await removeWithGrabcut(image,[35,0,410,342],[
   {x:150,y:120,keep:true,r:6,new:true},{x:350,y:120,keep:true,r:6},
   {x:60,y:250,keep:false,r:6,new:true},{x:460,y:250,keep:false,r:6},
 ]);
 const thickPng=Buffer.from(thick.png,'base64');
 assert.equal(await alphaAt(thickPng,250,120),255,'keep segment midpoint');
 assert.equal(await alphaAt(thickPng,260,250),0,'erase segment midpoint');
 console.log('PASS: rectangle segmentation, radius keep/erase strokes joined into segments, invalid rectangle/radius/point count rejected.');
}finally{stopU2net();}
