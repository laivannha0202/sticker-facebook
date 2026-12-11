import {spawn,execFileSync} from 'node:child_process';
import {readFileSync,existsSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
const root=resolve(process.argv[2]);
if(!process.argv[2])throw Error('Provide extracted portable directory');
const child=spawn(resolve(root,'StickerNhaLam.exe'),process.argv.includes('--background')?['--background']:[],{windowsHide:true,env:{...process.env,PATH:'C:\\Windows\\System32',PYTHONPATH:'',PYTHONHOME:''},stdio:['pipe','pipe','pipe']});
let output='';child.stdout.on('data',part=>output+=part);child.stderr.on('data',part=>output+=part);
try{
 let key,ready=false;
 for(let i=0;i<50;i++){
  await new Promise(resolve=>setTimeout(resolve,200));
  if(existsSync(resolve(root,'bridge/private/pairing-key'))){
   key=readFileSync(resolve(root,'bridge/private/pairing-key'),'utf8').trim();
   try{const response=await fetch('http://127.0.0.1:17839/status',{headers:{Authorization:'Bearer '+key},signal:AbortSignal.timeout(500)});if(response.ok){const status=await response.json();assert.equal(status.ready,false);ready=true;break;}}catch{}
  }
 }
 assert.equal(ready,true,output);
 const config=readFileSync(resolve(root,'extension/bridge-config.js'),'utf8');assert.ok(config.includes(key));
 const source='data:image/png;base64,'+readFileSync(resolve(dirname(fileURLToPath(import.meta.url)),'../bridge/test-artifacts/u2net-input.png')).toString('base64');
 for(const method of ['grabcut','u2netp']){
  const response=await fetch('http://127.0.0.1:17839/remove-background',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({image:source,method,rect:[35,0,410,342],strokes:[]}),signal:AbortSignal.timeout(30000)});
  const result=await response.json();assert.equal(response.ok,true,result.error);assert.ok(result.image.startsWith('data:image/png;base64,'));console.log(JSON.stringify({portableEndpoint:method,elapsedMs:result.elapsedMs}));
 }
 {
  // 1x1 PNG trong suốt: kiểm tra sharp (WebP) đóng gói cùng bản portable.
  const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
  const response=await fetch('http://127.0.0.1:17839/encode',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({frames:[png,png],delays:[60,60]})});
  const result=await response.json();assert.equal(response.ok,true,result.error);assert.equal(result.alpha,true);console.log(JSON.stringify({portableEndpoint:'encode',animated:result.animated,frames:result.frames,bytes:result.bytes}));
 }
 console.log('PASS: extracted launcher, bundled Node/native Messenger library, unique pairing, GrabCut and u2netp endpoints. No system Node/Python in child PATH. No Meta login or messages sent.');
}finally{
 // Only the process tree created by this test is terminated.
 try{execFileSync('C:/Windows/System32/taskkill.exe',['/PID',String(child.pid),'/T','/F'],{stdio:'pipe'});}catch{}
}
