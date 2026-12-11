const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
function harness({staleBridge=false,permission=true,messengerOnly=false,loggedOut=false,ready=false,nativeProblem=null,currentUrl='https://www.messenger.com/e2ee/t/123'}={}){
 let listener,connects=0,sends=0,selectedPlatform=null,state={phase:ready?'ready':'disconnected',ready,bridge:staleBridge?undefined:{version:'0.9.5',pid:1,nativeProblem}};
 const context={importScripts(){},STICKER_BRIDGE_KEY:'test-only',AbortSignal,URL,Date,
  chrome:{tabs:{get:async()=>({url:currentUrl}),create:async(opts)=>{if(!context.__opens)context.__opens=[];context.__opens.push(opts);return {id:99};}},permissions:{contains:async()=>permission},cookies:{getAll:async({url,domain})=>loggedOut||(messengerOnly&&(url||domain).includes('facebook.com'))?[]:[{name:'c_user',value:'test-user'},{name:'xs',value:'test-session'}]},
   runtime:{id:'test',getManifest:()=>({version:'0.9.5'}),getURL:p=>'chrome-extension://test/'+p,onStartup:{addListener(){}},onInstalled:{addListener(){}},onMessage:{addListener(fn){listener=fn;}}}},
  fetch:async(url,options)=>{if(url.endsWith('/sticker')){sends++;if(!state.ready)return {ok:false,json:async()=>({error:'E2EE is not ready. Connect first.'})};return {ok:true,json:async()=>({requestId:'req-00000001',stage:'submitted',messageId:'m'})};}if(url.endsWith('/connect')){connects++;selectedPlatform=JSON.parse(options.body).platform;state={phase:'connecting',ready:false};}return {ok:true,json:async()=>({...state})};}
 };
 vm.runInNewContext(fs.readFileSync(__dirname+'/worker.js','utf8'),context);
 return {send:(type,sender={id:'test',url:'chrome-extension://test/options.html',tab:{id:1}},payload={})=>new Promise(resolve=>listener({type,...payload},sender,resolve)),count:()=>connects,sends:()=>sends,platform:()=>selectedPlatform,opens:()=>context.__opens||[]};
}
test('connect button works from options opened in a browser tab',async()=>{
 const h=harness();const result=await h.send('bridge-connect');assert.equal(result.ok,true);assert.equal(result.data.phase,'connecting');assert.equal(h.count(),1);
});
test('concurrent auto-connect requests create one session and subsequent polls do not duplicate',async()=>{
 const h=harness();await Promise.all([h.send('bridge-auto-connect'),h.send('bridge-auto-connect')]);await h.send('bridge-auto-connect');assert.equal(h.count(),1);
});
test('automatic connection waits for optional permission without reading session',async()=>{
 const h=harness({permission:false});const result=await h.send('bridge-auto-connect');assert.equal(result.data.phase,'permission-required');assert.equal(h.count(),0);
});
test('web content cannot use manual connect action',async()=>{
 const h=harness();const result=await h.send('bridge-connect',{id:'test',url:'https://www.messenger.com/',tab:{id:1}});assert.equal(result.ok,false);assert.equal(h.count(),0);
});
test('uses Messenger platform when only Messenger has a session',async()=>{
 const h=harness({messengerOnly:true});const result=await h.send('bridge-auto-connect');assert.equal(result.ok,true);assert.equal(h.platform(),'messenger');assert.equal(h.count(),1);
});
test('missing login reason persists during cooldown instead of changing to disconnected',async()=>{
 const h=harness({loggedOut:true});const first=await h.send('bridge-auto-connect');const second=await h.send('bridge-auto-connect');assert.equal(first.data.phase,'login-required');assert.equal(second.data.phase,'login-required');assert.equal(second.data.error,first.data.error);assert.equal(h.count(),0);
});
test('bridge rejection without login reports login cause without retrying send',async()=>{
 const h=harness({loggedOut:true});
 const result=await h.send('bridge-sticker',{id:'test',tab:{id:1,url:'https://www.messenger.com/e2ee/t/123'}},{threadId:'123',webp:'unused'});
 assert.equal(result.ok,false);assert.match(result.error,/phiên đăng nhập/);assert.equal(h.count(),0);assert.equal(h.sends(),1);
});
test('switching the actual tab after click blocks a stale recipient send',async()=>{
 const h=harness({ready:true,currentUrl:'https://www.messenger.com/e2ee/t/456'});
 const result=await h.send('bridge-sticker',{id:'test',tab:{id:1,url:'https://www.messenger.com/e2ee/t/123'}},{threadId:'123',recipientId:'10001',webp:'unused'});
 assert.equal(result.ok,false);assert.equal(h.sends(),0);
});
test('unchanged active chat can submit the explicitly selected recipient',async()=>{
 const h=harness({ready:true});
 const result=await h.send('bridge-sticker',{id:'test',tab:{id:1,url:'https://www.messenger.com/e2ee/t/123'}},{threadId:'123',recipientId:'10001',webp:'unused'});
 assert.equal(result.ok,true);assert.equal(h.sends(),1);
});
test('facebook.com/messages thread is accepted like messenger.com',async()=>{
 const h=harness({ready:true,currentUrl:'https://www.facebook.com/messages/e2ee/t/123'});
 const result=await h.send('bridge-sticker',{id:'test',tab:{id:1,url:'https://www.facebook.com/messages/e2ee/t/123'}},{threadId:'123',recipientId:'10001',webp:'unused'});
 assert.equal(result.ok,true);assert.equal(h.sends(),1);
});
test('floating Facebook chat needs a verified recipient and is refused elsewhere',async()=>{
 const popup={id:'test',tab:{id:1,url:'https://www.facebook.com/'}};
 const ok=harness({ready:true,currentUrl:'https://www.facebook.com/'});
 assert.equal((await ok.send('bridge-sticker',popup,{threadId:null,surface:'facebook-popup',recipientId:'10001',webp:'x'})).ok,true);
 const missing=harness({ready:true,currentUrl:'https://www.facebook.com/'});
 assert.equal((await missing.send('bridge-sticker',popup,{threadId:null,surface:'facebook-popup',webp:'x'})).ok,false);
 assert.equal(missing.sends(),0);
 const wrongSurface=harness({ready:true,currentUrl:'https://www.facebook.com/'});
 assert.equal((await wrongSurface.send('bridge-sticker',popup,{threadId:null,surface:'messenger-web',recipientId:'10001',webp:'x'})).ok,false);
 const messenger=harness({ready:true,currentUrl:'https://www.messenger.com/'});
 assert.equal((await messenger.send('bridge-sticker',{id:'test',tab:{id:1,url:'https://www.messenger.com/'}},{threadId:null,surface:'facebook-popup',recipientId:'10001',webp:'x'})).ok,false);
});
test('bridge-call is reserved for extension pages and an allowlist of paths',async()=>{
 const h=harness({ready:true});
 assert.equal((await h.send('bridge-call',{id:'test',url:'https://www.facebook.com/',tab:{id:1}},{path:'/encode',method:'POST',body:{}})).ok,false);
 assert.equal((await h.send('bridge-call',undefined,{path:'/connect',method:'POST',body:{}})).ok,false);
 assert.equal((await h.send('bridge-call',undefined,{path:'/encode',method:'POST',body:{}})).ok,true);
});
test('open-studio creates a new tab to studio.html',async()=>{
 const h=harness();
 const result=await h.send('open-studio',{id:'test',url:'chrome-extension://test/options.html'});
 assert.equal(result.ok,true);
 assert.equal(result.data.opened,true);
 assert.equal(h.opens().length,1);
 assert.match(h.opens()[0].url,/studio.html$/);
});
function sendHarness(handler){
 let listener,calls=[];
 const context={importScripts(){},STICKER_BRIDGE_KEY:'k',AbortSignal,URL,Date,setTimeout:(fn)=>setTimeout(fn,0),
  chrome:{tabs:{get:async()=>({url:'https://www.messenger.com/e2ee/t/123'})},permissions:{contains:async()=>true},runtime:{id:'test',getManifest:()=>({version:'0.9.5'}),getURL:p=>'chrome-extension://test/'+p,onStartup:{addListener(){}},onInstalled:{addListener(){}},onMessage:{addListener(fn){listener=fn;}}}},
  fetch:async(url)=>{calls.push(url);if(url.endsWith('/status'))return {ok:true,status:200,json:async()=>({bridge:{version:'0.9.5',pid:1}})};const r=handler(url,calls.length);if(r instanceof Error)throw r;return {ok:r.status===undefined||r.status<400,status:r.status||200,json:async()=>r.body};}};
 vm.runInNewContext(fs.readFileSync(__dirname+'/worker.js','utf8'),context);
 return {calls,send:()=>new Promise(resolve=>listener({type:'bridge-sticker',threadId:'123',recipientId:'10001',webp:'x',requestId:'req-00000001'},{id:'test',tab:{id:1,url:'https://www.messenger.com/e2ee/t/123'}},resolve))};
}
test('HTTP timeout on /sticker polls the same requestId and never posts a second send',async()=>{
 const timeout=Object.assign(new Error('t'),{name:'TimeoutError'});
 const h=sendHarness(url=>url.endsWith('/sticker')?timeout:{body:{requestId:'req-00000001',stage:'submitted',messageId:'m'}});
 const r=await h.send();assert.equal(r.ok,true);
 assert.equal(h.calls.filter(u=>u.endsWith('/sticker')).length,1);assert.ok(h.calls.some(u=>u.includes('/send-status?id=req-00000001')));
});
test('HTTP timeout with no job on the bridge is reported as unknown, not as a plain failure, without resending',async()=>{
 const timeout=Object.assign(new Error('t'),{name:'TimeoutError'});
 const h=sendHarness(url=>url.endsWith('/sticker')?timeout:{status:404,body:{error:'x',code:'SEND_JOB_NOT_FOUND'}});
 const r=await h.send();assert.equal(r.ok,false);assert.equal(r.code,'SEND_UNKNOWN');assert.equal(h.calls.filter(u=>u.endsWith('/sticker')).length,1);
});
test('unknown and failed jobs surface distinct codes; submitted is not called verified',async()=>{
 const unknown=await sendHarness(()=>({body:{requestId:'req-00000001',stage:'unknown',code:'NATIVE_NO_RESPONSE',message:'Chưa rõ.'}})).send();
 assert.equal(unknown.code,'SEND_UNKNOWN');
 const failed=await sendHarness(()=>({body:{requestId:'req-00000001',stage:'failed',code:'SEND_UPLOAD_FAILED',message:'Lỗi tải.'}})).send();
 assert.equal(failed.code,'SEND_UPLOAD_FAILED');
 const ok=await sendHarness(()=>({body:{requestId:'req-00000001',stage:'submitted',messageId:'m'}})).send();
 assert.equal(ok.data.stage,'submitted');
});

test('stale bridge (no version) blocks sending before any send request reaches it',async()=>{
 const h=harness({ready:true,staleBridge:true});
 const result=await h.send('bridge-sticker',{id:'test',tab:{id:1,url:'https://www.messenger.com/e2ee/t/123'}},{threadId:'123',recipientId:'10001',webp:'unused'});
 assert.equal(result.ok,false);assert.equal(result.code,'BRIDGE_STALE');assert.equal(h.sends(),0);
});

test('incompatible native DLL (cannot report Lightspeed sync) blocks sending before any send request',async()=>{
 const h=harness({ready:true,nativeProblem:'messagix.dll không có MxBuildInfo'});
 const result=await h.send('bridge-sticker',{id:'test',tab:{id:1,url:'https://www.messenger.com/e2ee/t/123'}},{threadId:'123',recipientId:'10001',webp:'unused'});
 assert.equal(result.ok,false);assert.equal(result.code,'NATIVE_INCOMPATIBLE');assert.equal(h.sends(),0);
});
