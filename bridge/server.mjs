import http from 'node:http';
import {readFileSync, mkdirSync, existsSync, writeFileSync} from 'node:fs';
import {randomBytes, timingSafeEqual} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {join, dirname} from 'node:path';
import {Client} from 'meta-messenger.js';
import {resolveRoute,messengerUserJid} from './routing.mjs';
import {removeWithU2net,removeWithGrabcut,stopU2net} from './u2net.mjs';
import {inspectWebP,encodeWebP,MAX_STICKER_BYTES} from './webp.mjs';
import {SendGuard,ConfirmStore} from './sending.mjs';
import {describeFailure,DiagnosticLog,environmentReport,STAGES} from './diagnostics.mjs';

const root=dirname(fileURLToPath(import.meta.url));
mkdirSync(join(root,'private'),{recursive:true});
const keyPath=join(root,'private','pairing-key');
if(!existsSync(keyPath))writeFileSync(keyPath,randomBytes(32).toString('hex'));
const key=readFileSync(keyPath,'utf8').trim();
let client=null, ready=false, phase='disconnected', sending=false;
let lastError=null, connectionTimer=null;
let diagnostic=null;
let connectionStartedAt=null,connectionStep=null,timings=null;
let lastSend=null;
let failure=null,connectionStage=null,failedAtMs=null;
const dlog=new DiagnosticLog();
const libDir=join(root,'node_modules','meta-messenger.js');
const devicePath=join(root,'private','device.db');
const guard=new SendGuard(),confirmations=new ConfirmStore();
const logPath=join(root,'private','live-test-log.json');
const GROUP_JID=/^\d{5,25}@g\.us$/;
function appendLog(entry){let log=[];try{log=JSON.parse(readFileSync(logPath,'utf8'));}catch{}log.push(entry);writeFileSync(logPath,JSON.stringify(log.slice(-200),null,1));}
const nameOf=async id=>{if(!client)return null;try{const info=await Promise.race([client.getUserInfo(BigInt(id)),new Promise(r=>{const t=setTimeout(()=>r(null),5000);t.unref();})]);return info?.name||null;}catch{return null;}};
const routeNames=new Map();
const candidates=new Map();
let accountId=null;
const routesPath=join(root,'private','routes.json');
function saveRoutes(){
  if(!accountId)return;
  writeFileSync(routesPath,JSON.stringify({version:1,accountId,routes:[...threads].map(([recipientId,chatJid])=>({recipientId,chatJid,name:routeNames.get(recipientId)||''}))}));
}
function restoreRoutes(owner){
  threads.clear();routeNames.clear();candidates.clear();accountId=owner;
  try{
    const saved=JSON.parse(readFileSync(routesPath,'utf8'));
    if(saved.version!==1||saved.accountId!==owner||!Array.isArray(saved.routes))return;
    for(const route of saved.routes){
      const direct=/^\d{5,20}$/.test(route.recipientId)&&route.chatJid===messengerUserJid(route.recipientId);
      const group=/^\d{5,25}$/.test(route.recipientId)&&GROUP_JID.test(route.chatJid);
      if(!direct&&!group)continue;
      threads.set(route.recipientId,route.chatJid);if(route.name)routeNames.set(route.recipientId,route.name);
    }
  }catch{}
}
async function releaseSession(session,nextPhase,error=null,why=null){
  if(client!==session)return;
  clearTimeout(connectionTimer);ready=false;phase=nextPhase;lastError=error;client=null;threads.clear();
  if(why){failure=why;failedAtMs=Date.now()-(connectionStartedAt||Date.now());}
  try{await session.disconnect();}catch{}
}
const threads=new Map();
export function validWebP(data){
  return data.length>=20&&data.toString('ascii',0,4)==='RIFF'&&data.toString('ascii',8,12)==='WEBP'&&data.readUInt32LE(4)===data.length-8;
}
async function body(req,limit=2_000_000){
  const chunks=[];let size=0;
  for await(const chunk of req){size+=chunk.length;if(size>limit)throw Error('Request too large');chunks.push(chunk);}
  return JSON.parse(Buffer.concat(chunks).toString());
}
function authorized(req){const value=Buffer.from(req.headers.authorization||'');const expected=Buffer.from('Bearer '+key);return value.length===expected.length&&timingSafeEqual(value,expected);}
async function deliver(route,data,requestId){
  const fingerprint=SendGuard.fingerprint(route.chatJid,data);
  const blocked=guard.begin(requestId,fingerprint);
  if(blocked){if(lastSend)lastSend.stage='blocked-duplicate';return {status:409,error:blocked};}
  sending=true;if(lastSend)lastSend.stage='sending';
  try{
    const result=await client.sendE2EESticker(route.chatJid,data,'image/webp');
    threads.set(route.recipientId,route.chatJid);if(candidates.has(route.recipientId))routeNames.set(route.recipientId,candidates.get(route.recipientId));
    saveRoutes();lastSend={...lastSend,stage:'submitted',messageId:result.messageId};return {messageId:result.messageId};
  }catch{
    // Không xóa dấu vết chống trùng: lỗi mạng có thể xảy ra sau khi Meta đã nhận tin.
    if(lastSend)lastSend.stage='failed';return {status:502,error:'Thư viện E2EE báo gửi thất bại. Chưa xác nhận người nhận đã nhận sticker.'};
  }finally{sending=false;guard.release();}
}
export const server=http.createServer(async(req,res)=>{
  const reply=(code,data)=>{res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(data));};
  if(req.headers.host!=='127.0.0.1:17839')return reply(403,{error:'Invalid host'});
  if(!authorized(req))return reply(401,{error:'Not paired'});
  try{
    if(req.method==='POST'&&req.url==='/remove-background'){
      const {image,method,rect,strokes}=await body(req);
      try{const result=await (method==='grabcut'?removeWithGrabcut(image,rect,strokes):removeWithU2net(image));return reply(200,{image:'data:image/png;base64,'+result.png,elapsedMs:result.elapsedMs});}
      catch(error){return reply(422,{error:error.message});}
    }
    if(req.method==='GET'&&req.url==='/status')return reply(200,{phase,ready,error:lastError,failure,stage:connectionStage,step:connectionStep,elapsedMs:connectionStartedAt?(ready?timings?.totalMs:failedAtMs??Date.now()-connectionStartedAt):null,timings,diagnostic,lastSend,threads:[...threads.keys()]});
    if(req.method==='GET'&&req.url==='/diagnostics')return reply(200,{phase,ready,stage:connectionStage,stageLabel:STAGES[connectionStage]||null,failure,environment:environmentReport({libDir,devicePath}),log:dlog.list()});
    if(req.method==='POST'&&req.url==='/disconnect'){
      const session=client;
      if(session){dlog.add('info','disconnect','Người dùng yêu cầu ngắt kết nối');await releaseSession(session,'disconnected');}
      failure=null;connectionStage=null;connectionStep=null;
      return reply(200,{phase,ready});
    }
    if(req.method==='GET'&&req.url==='/routes'){
      const routes=await Promise.all([...threads.keys()].map(async recipientId=>{
        if(!routeNames.has(recipientId)&&client){
          try{const info=await Promise.race([client.getUserInfo(BigInt(recipientId)),new Promise(resolve=>{const timer=setTimeout(()=>resolve(null),4000);timer.unref();})]);if(info?.name)routeNames.set(recipientId,info.name);}catch{}
        }
        return {recipientId,name:routeNames.get(recipientId)||'Chưa lấy được tên — ID '+recipientId};
      }));
      return reply(200,{ready,routes});
    }
    if(req.method==='GET'&&req.url.startsWith('/search?')){
      if(!ready)return reply(409,{error:'Đợi E2EE kết nối trước khi tìm người nhận.'});
      const query=new URL(req.url,'http://127.0.0.1').searchParams.get('q')?.trim();
      if(!query||query.length<2||query.length>100)return reply(400,{error:'Nhập tên hoặc ID Facebook hợp lệ.'});
      const people=/^\d{5,20}$/.test(query)?[await client.getUserInfo(BigInt(query))]:await client.searchUsers(query);
      const routes=[];
      for(const person of people.slice(0,15)){
        const recipientId=String(person.id);
        if(!/^\d{5,20}$/.test(recipientId)||!person.name)continue;
        candidates.set(recipientId,person.name);routes.push({recipientId,name:person.name});
      }
      return reply(200,{ready,routes});
    }
    if(req.method==='POST'&&req.url==='/resolve-chat'){
      if(!ready)return reply(409,{error:'E2EE chưa sẵn sàng.'});
      const {identity}=await body(req);
      let person;
      if(typeof identity?.userId==='string'&&/^\d{5,20}$/.test(identity.userId)){
        person=await client.getUserInfo(BigInt(identity.userId));
        if(String(person?.id)!==identity.userId)person=null;
      }else if(typeof identity?.username==='string'&&/^[A-Za-z0-9.]{2,100}$/.test(identity.username)){
        const found=await client.searchUsers(identity.username);
        const exact=found.filter(p=>p.username?.toLowerCase()===identity.username.toLowerCase());
        if(exact.length===1)person=exact[0];
      }
      if(!person?.name||!/^\d{5,20}$/.test(String(person.id)))return reply(409,{error:'Chưa xác minh được hồ sơ trong khung chat. Cần chọn người nhận một lần.'});
      const recipientId=String(person.id);candidates.set(recipientId,person.name);
      return reply(200,{recipientId,name:person.name});
    }
    if(req.method==='POST'&&req.url==='/diagnostic'){
      const data=await body(req);
      diagnostic={at:new Date().toISOString(),phase:String(data.phase||'unknown').slice(0,40),sources:Array.isArray(data.sources)?data.sources.slice(0,2).map(s=>({platform:s.platform==='messenger'?'messenger':'facebook',permission:s.permission===true,hasUser:s.hasUser===true,hasSession:s.hasSession===true})):[]};
      return reply(200,{recorded:true});
    }
    if(req.method==='POST'&&req.url==='/connect'){
      if(client)return reply(200,{phase,ready,error:lastError});
      const {cookies,platform='facebook'}=await body(req);
      if(!['facebook','messenger'].includes(platform))return reply(400,{error:'Invalid platform'});
      if(!cookies?.c_user||!cookies?.xs)return reply(400,{error:'Missing Facebook session. Log in to Facebook in this Edge profile.'});
      restoreRoutes(String(cookies.c_user));
      const secrets=Object.values(cookies).filter(v=>typeof v==='string');
      phase='connecting';lastError=null;failure=null;failedAtMs=null;connectionStartedAt=Date.now();connectionStep='logging-in';connectionStage='client-init';timings={restoringDevice:existsSync(devicePath)};
      dlog.add('info','connect-start','platform='+platform+' device='+(timings.restoringDevice?'restore':'new'),secrets);
      let session;
      try{session=new Client(cookies,{platform,enableE2EE:true,e2eeMemoryOnly:false,devicePath,autoReconnect:false,logLevel:'error'});}
      catch(error){
        failure=describeFailure('client-init',error,secrets);phase='connection-error';lastError=failure.hint+' ['+failure.code+']';
        dlog.add('error','client-init-failed',failure.code+': '+failure.message,secrets);
        return reply(500,{error:lastError,failure});
      }
      client=session;
      const fail=(stage,error,nextPhase='connection-error')=>{
        const why=describeFailure(error?.stage||stage,error,secrets);
        dlog.add('error','failure',why.stage+' '+why.code+': '+why.message,secrets);
        connectionStage=why.stage;
        return releaseSession(session,nextPhase,why.hint+' ['+why.code+']',why);
      };
      // Gắn nhãn giai đoạn E2EE: thư viện tự gọi connectE2EE() sau connect() và phát lại lỗi dưới dạng 'error' chung.
      const originalE2ee=session.connectE2EE.bind(session);
      session.connectE2EE=async()=>{try{return await originalE2ee();}catch(error){error.stage='e2ee';throw error;}};
      session.on('ready',()=>{if(client!==session||ready)return;connectionStep='starting-e2ee';connectionStage='e2ee';timings.socketMs=Date.now()-connectionStartedAt;dlog.add('info','ready','Socket Meta sẵn sàng sau '+timings.socketMs+' ms');});
      session.on('e2eeConnected',()=>{if(client!==session||ready)return;connectionStep='waiting-ready';timings.e2eeMs=Date.now()-connectionStartedAt;dlog.add('info','e2eeConnected','E2EE kết nối sau '+timings.e2eeMs+' ms');});
      session.on('fullyReady',()=>{if(client!==session)return;clearTimeout(connectionTimer);ready=true;phase='ready';lastError=null;failure=null;connectionStep='ready';connectionStage='runtime';timings.totalMs=Date.now()-connectionStartedAt;dlog.add('info','fullyReady','Sẵn sàng sau '+timings.totalMs+' ms');});
      session.on('disconnected',data=>{dlog.add('warn','disconnected',data?.reason||data?.message||'');if(client!==session)return;if(!ready&&phase==='connecting')return fail(connectionStage,Error(data?.message||'disconnected before ready'),'disconnected');return releaseSession(session,'disconnected');});
      session.on('error',error=>{if(client===session)return fail(connectionStage||'socket',error);});
      connectionTimer=setTimeout(()=>fail(connectionStage||'socket',Error('timed out after 90s waiting for '+(connectionStage||'socket')),'connection-timeout'),90000);
      connectionTimer.unref();
      // Keep only routing metadata, never log or retain chat text.
      session.on('e2eeMessage',msg=>{if(client===session&&msg.threadId&&msg.chatJid){threads.set(String(msg.threadId),msg.chatJid);saveRoutes();}});
      reply(202,{phase});
      connectionStage='login';
      (async()=>{await session.connect();if(connectionStage==='login')connectionStage='socket';dlog.add('info','login-ok','Đăng nhập native thành công; đang chờ socket/E2EE');})().catch(error=>fail('login',error));
      return;
    }
    if(req.method==='POST'&&req.url==='/encode'){
      const input=await body(req,60_000_000);
      try{const r=await encodeWebP({frames:input.frames,delays:input.delays,quality:input.quality,lossless:input.lossless===true,maxBytes:Math.min(Number(input.maxBytes)||MAX_STICKER_BYTES,MAX_STICKER_BYTES)});return reply(200,{webp:r.webp.toString('base64'),bytes:r.bytes,animated:r.animated,frames:r.frames,width:r.width,height:r.height,alpha:r.alpha,quality:r.quality});}
      catch(error){return reply(422,{error:error.message});}
    }
    if(req.method==='GET'&&req.url==='/account'){
      const name=ready&&accountId?await nameOf(accountId):null;
      return reply(200,{ready,phase,accountId,name});
    }
    // Kiểm thử gửi thật: bước 1 chỉ chuẩn bị và trả về thông tin để người dùng đối chiếu, không gửi.
    if(req.method==='POST'&&req.url==='/live-test/prepare'){
      if(!ready)return reply(409,{error:'E2EE chưa sẵn sàng.'});
      const {threadId,recipientId,webp}=await body(req);
      const data=typeof webp==='string'?Buffer.from(webp,'base64'):null;
      const info=data&&data.length<=MAX_STICKER_BYTES?inspectWebP(data):null;
      if(!info)return reply(400,{error:'WebP không hợp lệ hoặc vượt 1 MB.'});
      let route=resolveRoute(threads,typeof threadId==='string'?threadId:'',recipientId);
      if(!route&&candidates.has(recipientId))route={recipientId,chatJid:messengerUserJid(recipientId)};
      if(!route)return reply(409,{error:'Chưa xác định được người nhận. Chọn người nhận trước.'});
      const fingerprint=SendGuard.fingerprint(route.chatJid,data);
      const recipientName=routeNames.get(route.recipientId)||candidates.get(route.recipientId)||await nameOf(route.recipientId);
      const accountName=await nameOf(accountId);
      const preview={account:{id:accountId,name:accountName},recipient:{id:route.recipientId,name:recipientName,isSelf:route.recipientId===accountId,group:GROUP_JID.test(route.chatJid)},sticker:{bytes:info.bytes,animated:info.animated,alpha:info.alpha,width:info.width,height:info.height,frames:info.frames,sha256:fingerprint.slice(0,16)}};
      const {token,expiresAt}=confirmations.create({route,data,preview});
      return reply(200,{token,expiresAt,...preview});
    }
    if(req.method==='POST'&&req.url==='/live-test/send'){
      if(!ready)return reply(409,{error:'E2EE chưa sẵn sàng.'});
      const {token,requestId}=await body(req);
      const planned=typeof token==='string'?confirmations.take(token):null;
      if(!planned)return reply(409,{error:'Mã xác nhận hết hạn hoặc đã dùng. Chuẩn bị lại và xác nhận lại.'});
      const result=await deliver(planned.route,planned.data,requestId||'live-'+token.slice(0,16));
      if(result.error)return reply(result.status,{error:result.error});
      const testId=randomBytes(8).toString('hex');
      appendLog({testId,at:new Date().toISOString(),account:planned.preview.account.id,recipient:planned.preview.recipient.id,self:planned.preview.recipient.isSelf,sticker:planned.preview.sticker,messageId:result.messageId,verified:null});
      return reply(200,{testId,messageId:result.messageId,...planned.preview});
    }
    // Bước 3: người dùng tự quan sát kết quả trên Messenger và ghi lại; không có kết quả tự suy diễn.
    if(req.method==='POST'&&req.url==='/live-test/verify'){
      const {testId,answers}=await body(req);
      let log=[];try{log=JSON.parse(readFileSync(logPath,'utf8'));}catch{}
      const entry=log.find(e=>e.testId===testId);
      if(!entry)return reply(404,{error:'Không thấy lần thử này.'});
      const keys=['inHistory','nativeSticker','animates','transparent','phone','browser'];
      entry.verified={at:new Date().toISOString(),...Object.fromEntries(keys.filter(k=>['yes','no','na'].includes(answers?.[k])).map(k=>[k,answers[k]]))};
      writeFileSync(logPath,JSON.stringify(log,null,1));
      return reply(200,{recorded:true});
    }
    if(req.method==='GET'&&req.url==='/live-test/log'){
      let log=[];try{log=JSON.parse(readFileSync(logPath,'utf8'));}catch{}
      return reply(200,{log:log.slice(-20)});
    }
    if(req.method==='POST'&&req.url==='/sticker'){
      if(!ready)return reply(409,{error:'E2EE is not ready. Connect first.'});
      const {threadId,recipientId,webp,requestId}=await body(req);
      if(typeof threadId!=='string'||!/^\d+$/.test(threadId)||typeof webp!=='string')return reply(400,{error:'Invalid sticker request'});
      let route=resolveRoute(threads,threadId,recipientId);
      if(!route&&candidates.has(recipientId))route={recipientId,chatJid:messengerUserJid(recipientId)};
      lastSend={at:new Date().toISOString(),threadId,recipientId:recipientId||null,stage:'received'};
      if(!route){lastSend.stage='blocked-no-route';return reply(409,{error:'Chưa xác định được người nhận E2EE. Bấm Chọn người nhận E2EE và chọn đúng người; ID trên URL có thể khác ID người nhận.'});}
      const data=Buffer.from(webp,'base64');
      if(data.length>MAX_STICKER_BYTES||!inspectWebP(data))return reply(400,{error:'Invalid WebP'});
      const result=await deliver(route,data,requestId);
      if(result.error)return reply(result.status,{error:result.error});
      return reply(200,{messageId:result.messageId});
    }
    reply(404,{error:'Not found'});
  }catch{reply(500,{error:'Bridge operation failed. No automatic retry was made.'});}
});
if(process.argv[1]===fileURLToPath(import.meta.url)){
  server.listen(17839,'127.0.0.1',()=>console.log('Sticker bridge listening on 127.0.0.1:17839. Open extension settings to connect.'));
  process.on('SIGINT',async()=>{stopU2net();await client?.disconnect();server.close();process.exit(0);});
}
