import {readFileSync,writeFileSync} from 'node:fs';
import {removeWithU2net,stopU2net} from './u2net.mjs';
import assert from 'node:assert/strict';
const source='data:image/png;base64,'+readFileSync(new URL('./test-artifacts/u2net-input.png',import.meta.url)).toString('base64');
try{
  for(let i=0;i<2;i++){
    const begin=performance.now();
    const result=await removeWithU2net(source);
    const bytes=Buffer.from(result.png,'base64');
    assert.equal(bytes.toString('ascii',1,4),'PNG');
    writeFileSync(new URL('./test-artifacts/u2net-output.png',import.meta.url),bytes);
    console.log(JSON.stringify({run:i+1,elapsedMs:Math.round(performance.now()-begin),inferenceMs:result.elapsedMs,bytes:bytes.length}));
  }
  await assert.rejects(removeWithU2net('invalid'),/PNG/);
}finally{stopU2net();}
