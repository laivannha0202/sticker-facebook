import {test,after,before} from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {readFileSync} from 'node:fs';
import {server,validWebP} from './server.mjs';
const key=readFileSync(new URL('./private/pairing-key',import.meta.url),'utf8').trim();
let port;
before(async()=>{await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));port=server.address().port;});
after(()=>new Promise(resolve=>server.close(resolve)));
function request(path,{token=key,method='GET',host='127.0.0.1:17839',body}={}){
 return new Promise((resolve,reject)=>{
  const req=http.request({hostname:'127.0.0.1',port,path,method,headers:{Host:host,Authorization:'Bearer '+token,'Content-Type':'application/json'}},res=>{
   let text='';res.on('data',chunk=>text+=chunk);res.on('end',()=>resolve({status:res.statusCode,data:JSON.parse(text)}));
  });req.on('error',reject);req.end(body===undefined?undefined:JSON.stringify(body));
 });
}
test('unpaired requests and foreign host are rejected',async()=>{
 assert.equal((await request('/status',{token:'wrong'})).status,401);
 assert.equal((await request('/status',{host:'example.com'})).status,403);
});
test('starts disconnected and cannot send without an E2EE session',async()=>{
 const status=await request('/status');assert.equal(status.data.ready,false);assert.equal(status.data.phase,'disconnected');
 assert.equal((await request('/sticker',{method:'POST',body:{threadId:'123',webp:''}})).status,409);
});
test('missing session rejected before native connection',async()=>{
 assert.equal((await request('/connect',{method:'POST',body:{cookies:{}}})).status,400);
 assert.equal((await request('/status')).data.phase,'disconnected');
});
test('rejects PNG, truncated and forged WebP payloads',()=>{
 assert.equal(validWebP(Buffer.from('not a webp')),false);
 const data=Buffer.alloc(20);data.write('RIFF');data.write('WEBP',8);data.writeUInt32LE(12,4);
 assert.equal(validWebP(data),true);data.writeUInt32LE(100,4);assert.equal(validWebP(data),false);
});
test('diagnostics retain only cookie presence, never cookie values',async()=>{
 const response=await request('/diagnostic',{method:'POST',body:{phase:'login-required',cookies:{xs:'DO-NOT-RETAIN'},sources:[{platform:'messenger',permission:true,hasUser:true,hasSession:false,xs:'DO-NOT-RETAIN'}]}});
 assert.equal(response.status,200);
 const status=await request('/status');assert.equal(status.data.diagnostic.sources[0].hasSession,false);
 assert.equal(JSON.stringify(status.data).includes('DO-NOT-RETAIN'),false);
});
test('encode builds a valid animated WebP and rejects non-PNG frames',async()=>{
 const sharp=(await import('sharp')).default;
 const png=async r=>'data:image/png;base64,'+(await sharp({create:{width:32,height:32,channels:4,background:{r,g:0,b:0,alpha:0.4}}}).png().toBuffer()).toString('base64');
 const ok=await request('/encode',{method:'POST',body:{frames:[await png(255),await png(100)],delays:[60,60]}});
 assert.equal(ok.status,200);assert.equal(ok.data.animated,true);assert.equal(ok.data.frames,2);assert.equal(ok.data.alpha,true);
 assert.equal((await request('/encode',{method:'POST',body:{frames:['data:image/jpeg;base64,AAAA']}})).status,422);
});
test('live test cannot send without a prepared one-time confirmation',async()=>{
 assert.equal((await request('/live-test/send',{method:'POST',body:{token:'x'}})).status,409);
 assert.equal((await request('/live-test/prepare',{method:'POST',body:{recipientId:'1',webp:''}})).status,409);
});
test('send status for an unknown requestId is 404 and resolve validates input',async()=>{
 assert.equal((await request('/send-status?id=nope-nope-nope')).status,404);
 assert.equal((await request('/send-resolve',{method:'POST',body:{requestId:'nope-nope-nope',outcome:'seen'}})).status,404);
});
test('status reports per-layer connectivity and blocks sending while disconnected',async()=>{
 const {data}=await request('/status');
 assert.equal(data.connectivity.sendAllowed,false);
 assert.equal(data.connectivity.blockedBy,'NOT_CONNECTED');
 assert.equal(data.connectivity.layers.bridge.code,'BRIDGE_READY');
 assert.equal(data.connectivity.layers.lightspeed.state,'idle');
 assert.equal(data.connectivity.layers.send.state,'blocked');
});
