import {readFileSync,writeFileSync} from 'node:fs';
import {removeWithGrabcut,stopU2net} from './u2net.mjs';
import assert from 'node:assert/strict';
const image='data:image/png;base64,'+readFileSync(new URL('./test-artifacts/u2net-input.png',import.meta.url)).toString('base64');
try{
 const start=performance.now();
 const result=await removeWithGrabcut(image,[35,0,410,342]);
 const output=Buffer.from(result.png,'base64');assert.equal(output.toString('ascii',1,4),'PNG');
 writeFileSync(new URL('./test-artifacts/grabcut-output.png',import.meta.url),output);
 console.log(JSON.stringify({method:'grabcut',elapsedMs:Math.round(performance.now()-start),processingMs:result.elapsedMs,bytes:output.length}));
 await assert.rejects(removeWithGrabcut(image,[0,0,512,342]),/Rectangle/);
 const corrected=await removeWithGrabcut(image,[35,0,410,342],[{x:250,y:160,keep:true},{x:480,y:300,keep:false}]);
 assert.ok(corrected.png.length>100);
 console.log('PASS: rectangle segmentation, keep/erase corrections, invalid full-image rectangle rejected.');
}finally{stopU2net();}
