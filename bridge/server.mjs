import http from 'node:http';
import {readFileSync, mkdirSync, existsSync, writeFileSync} from 'node:fs';
import {randomBytes, timingSafeEqual} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {join, dirname} from 'node:path';
import {Client} from 'meta-messenger.js';
import {resolveRoute,messengerUserJid} from './routing.mjs';
import {removeWithU2net,removeWithGrabcut,stopU2net} from './u2net.mjs';
import {inspectWebP,encodeWebP,MAX_STICKER_BYTES} from './webp.mjs';
import {SendJobs,ConfirmStore,fingerprintOf,writeFileAtomic} from './sending.mjs';
import {createHash} from 'node:crypto';
import {createNativeCaller,sendStickerAsync} from './native-send.mjs';
import {describeFailure,DiagnosticLog,environmentReport,STAGES} from './diagnostics.mjs';
import {Connectivity,evaluateBuild,deliveryCode} from './connectivity.mjs';

const root=dirname(fileURLToPath(import.meta.url));
mkdirSync(join(root,'private'),{recursive:true});
const keyPath=join(root,'private','pairing-key');
if(!existsSync(keyPath))writeFileSync(keyPath,randomBytes(32).toString('hex'));
const key=readFileSync(keyPath,'utf8').trim();
const bridgeVersion=(()=>{for(const p of [join(root,'package.json'),join(root,'..','package.json')]){try{const v=JSON.parse(readFileSync(p,'utf8')).version;if(v)return v;}catch{}}return null;})();
const bridgeStartedAt=new Date().toISOString();
let client=null, ready=false, phase='disconnected';
let lastError=null, connectionTimer=null;
let diagnostic=null;
let connectionStartedAt=null,connectionStep=null,timings=null;
let lastSend=null;
let failure=null,connectionStage=null,failedAtMs=null;
const dlog=new DiagnosticLog();
const conn=new Connectivity();
// ready = (client tồn tại) và mọi điều kiện gửi đã có bằng chứng riêng (xem connectivity.mjs); KHÔNG suy ra từ fullyReady.
function refreshReady(){
  ready=client!==null&&conn.sendAllowed;
  if(ready){clearTimeout(connectionTimer);phase='ready';connectionStage='runtime';}
  else if(phase==='ready'){phase='connecting';connectionStep='resyncing';connectionStage=conn.lightspeed==='synced'?'e2ee':'lightspeed';}
}
const BLOCK_TEXT={
  LIGHTSPEED_SYNC_PENDING:'Hộp thư Lightspeed chưa đồng bộ xong. Chưa gửi gì.',
  LIGHTSPEED_SYNC_TIMEOUT:'Đồng bộ Lightspeed database 1 hết thời gian chờ nên hộp thư chưa được xác minh. Chưa gửi gì.',
  LIGHTSPEED_SYNC_FAILED:'Đồng bộ Lightspeed database 1 thất bại nên hộp thư chưa được xác minh. Chưa gửi gì.',
  NATIVE_INCOMPATIBLE:'messagix.dll không tương thích với cầu nối này. Chưa gửi gì.',
  E2EE_PENDING:'E2EE chưa kết nối. Chưa gửi gì.'
};
// Trả lỗi 409 có mã nguyên nhân thật. Thông điệp cũ giữ nguyên khi chưa kết nối để worker.js còn tự kết nối.
const notReady=reply=>{const by=conn.blockedBy;return by&&by!=='NOT_CONNECTED'?reply(409,{error:BLOCK_TEXT[by]||'Chưa đủ điều kiện gửi.',code:by,connectivity:conn.snapshot()}):reply(409,{error:'E2EE is not ready. Connect first.'});};
const libDir=join(root,'node_modules','meta-messenger.js');
const devicePath=join(root,'private','device.db');
const confirmations=new ConfirmStore();
// Nhật ký gửi chỉ chứa requestId, giai đoạn và thời gian: không có cookie, token, khóa hay nội dung tin nhắn.
const jobs=new SendJobs({
  file:join(root,'private','send-jobs.json'),
  nativeTimeoutMs:Number(process.env.STICKER_NATIVE_TIMEOUT_MS)||90_000,
  log:(job,stage)=>dlog.add('info','send',job.requestId.slice(0,8)+' '+stage+' +'+(job.updatedAt-job.createdAt)+'ms'+(job.code?' '+job.code:'')),
  classify:error=>{const f=describeFailure('send',error);return {code:f.code,message:f.message,hint:f.hint,outcome:f.outcome};}
});
const nativeFile=join(libDir,'build',process.platform==='win32'?'messagix.dll':process.platform==='darwin'?'messagix.dylib':'messagix.so');
// DLL native phải đúng bản đã vá (native-lock.json); npm có thể đã ghi đè bằng DLL gốc lỗi thời.
let nativeChecked=null;
function nativeMismatch(){
  if(nativeChecked!==null)return nativeChecked||null;
  nativeChecked=false;
  try{
    const lock=JSON.parse(readFileSync(join(root,'native-lock.json'),'utf8'));
    if(process.platform==='win32'&&existsSync(nativeFile)){
      const sha=createHash('sha256').update(readFileSync(nativeFile)).digest('hex');
      if(sha!==lock.patched.sha256)nativeChecked='messagix.dll không phải bản đã vá (sha256 '+sha.slice(0,16)+', cần '+lock.patched.sha256.slice(0,16)+'). Chạy: node scripts/native/ensure-native.mjs';
    }
  }catch{}
  return nativeChecked||null;
}
let nativeCall=null;
// Gửi ngoài luồng chính để một lời gọi native bị treo không làm cầu nối ngừng phản hồi HTTP.
export const sendNative=(session,chatJid,data)=>{
  nativeCall??=createNativeCaller(nativeFile);
  return sendStickerAsync(nativeCall,session.handle,chatJid,data);
};
let nativeBuild=null;
// DLL tự khai báo bản dựng (MxBuildInfo). DLL cũ không có hàm này nên bị coi là không tương thích.
async function nativeBuildProblem(){
  if(nativeBuild)return nativeBuild.problem;
  let info=null,lock=null;
  try{lock=JSON.parse(readFileSync(join(root,'native-lock.json'),'utf8'));}catch{}
  if(existsSync(nativeFile)){try{nativeCall??=createNativeCaller(nativeFile);info=await nativeCall('MxBuildInfo',{});}catch{info=null;}}
  nativeBuild={info,problem:evaluateBuild(info,lock)};
  return nativeBuild.problem;
}
const logPath=join(root,'private','live-test-log.json');
const GROUP_JID=/^\d{5,25}@g\.us$/;
function readLog(){try{return JSON.parse(readFileSync(logPath,'utf8'));}catch(error){if(error.code==='ENOENT')return [];throw Error('live-test-log.json không đọc được: '+error.message);}}
function appendLog(entry){const log=readLog();log.push(entry);writeFileAtomic(logPath,JSON.stringify(log.slice(-200),null,1));}
const nameOf=async id=>{if(!client)return null;try{const info=await Promise.race([client.getUserInfo(BigInt(id)),new Promise(r=>{const t=setTimeout(()=>r(null),5000);t.unref();})]);return info?.name||null;}catch{return null;}};
const routeNames=new Map();
const candidates=new Map();
let accountId=null,generation=0;
const routesPath=join(root,'private','routes.json');
function saveRoutes(){
  if(!accountId)return;
  writeFileSync(routesPath,JSON.stringify({version:1,accountId,routes:[...threads].map(([recipientId,chatJid])=>({recipientId,chatJid,name:routeNames.get(recipientId)||''}))}));
}
function restoreRoutes(owner){
  confirmations.clear();threads.clear();routeNames.clear();candidates.clear();accountId=owner;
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
  generation++;
  clearTimeout(connectionTimer);ready=false;conn.reset();phase=nextPhase;lastError=error;client=null;threads.clear();confirmations.clear();
  if(why){failure=why;failedAtMs=Date.now()-(connectionStartedAt||Date.now());}
  // Không đóng client khi lời gọi native chưa kết thúc (handle phải còn hợp lệ suốt lời gọi).
  if(!await jobs.idle(15000))dlog.add('warn','release-busy','Đóng client khi lời gọi gửi native vẫn chạy sau 15 giây; lần gửi đó ở trạng thái chưa xác định.');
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
const SETTLE_WAIT_MS=Number(process.env.STICKER_SETTLE_WAIT_MS)||6000;
// Bắt đầu một lần gửi; trả trạng thái job (có thể còn 'sending'). Client hỏi tiếp bằng /send-status, KHÔNG gửi lại.
async function deliver(route,data,requestId){
  // Chốt chặn cuối: không bao giờ gọi native khi các điều kiện thực tế chưa được xác minh (ví dụ sync Lightspeed lỗi).
  if(!ready||!conn.sendAllowed)return {status:409,code:conn.blockedBy||'NOT_CONNECTED',error:BLOCK_TEXT[conn.blockedBy]||'Chưa đủ điều kiện gửi. Chưa gửi gì.'};
  const session=client,gen=generation,owner=accountId;
  const started=jobs.start({requestId,fingerprint:fingerprintOf(route.chatJid,data),recipientId:route.recipientId,accountId:owner,generation:gen,send:async()=>{
    const result=await sendNative(session,route.chatJid,data);
    // Callback của phiên cũ không được ghi route vào phiên/tài khoản mới.
    if(client===session&&generation===gen&&accountId===owner){
      threads.set(route.recipientId,route.chatJid);if(candidates.has(route.recipientId))routeNames.set(route.recipientId,candidates.get(route.recipientId));
      try{saveRoutes();}catch{}
    }
    return result;
  }});
  if(started.rejected){const {status,code,error,job}=started.rejected;return {status,code,error,job};}
  return {status:200,job:await jobs.settle(started.job.requestId,SETTLE_WAIT_MS)};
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
    if(req.method==='GET'&&req.url==='/status'){
      const nativeProblem=await nativeBuildProblem();
      const latest=jobs.latest();
      return reply(200,{bridge:{version:bridgeVersion,pid:process.pid,startedAt:bridgeStartedAt,nativeMismatch:nativeMismatch(),nativeProblem,native:nativeBuild?.info||null},phase,ready,connectivity:conn.snapshot({verifiedSend:jobs.hasVerified(accountId),route:latest?threads.has(latest.recipientId):null}),delivery:deliveryCode(latest),error:lastError,failure,stage:connectionStage,step:connectionStep,elapsedMs:connectionStartedAt?(ready?timings?.totalMs:failedAtMs??Date.now()-connectionStartedAt):null,timings,diagnostic,lastSend,sendJob:latest,nativeBusy:!!jobs.active(),jobStore:{loadError:jobs.loadError,persistError:jobs.persistError||null},threads:[...threads.keys()]});
    }
    if(req.method==='GET'&&req.url==='/diagnostics')return reply(200,{phase,ready,stage:connectionStage,stageLabel:STAGES[connectionStage]||null,failure,connectivity:conn.snapshot({verifiedSend:jobs.hasVerified(accountId)}),environment:environmentReport({libDir,devicePath}),jobs:{loadError:jobs.loadError,persistError:jobs.persistError||null,nativeBusy:!!jobs.active()},log:dlog.list()});
    if(req.method==='POST'&&req.url==='/disconnect'){
      const session=client;
      if(session){dlog.add('info','disconnect','Người dùng yêu cầu ngắt kết nối');await releaseSession(session,'disconnected');}
      failure=null;connectionStage=null;connectionStep=null;
      return reply(200,{phase,ready});
    }
    if(req.method==='POST'&&req.url==='/shutdown'){
      // Tắt êm cho start.bat: từ chối khi còn lời gọi gửi native để không mất trạng thái chống trùng.
      if(jobs.active())return reply(409,{error:'Đang có lời gọi gửi native chưa kết thúc.',code:'SEND_BUSY'});
      reply(200,{closing:true});
      setTimeout(async()=>{try{await client?.disconnect();}catch{}stopU2net();server.close();process.exit(0);},200);
      return;
    }
    if(req.method==='GET'&&req.url.startsWith('/send-status?')){
      const job=jobs.get(new URL(req.url,'http://127.0.0.1').searchParams.get('id')||'');
      return job?reply(200,job):reply(404,{error:'Không thấy lần gửi này trong kho job'+(jobs.loadError?' (kho job không đọc được: '+jobs.loadError+')':'')+'. Chưa thể kết luận lệnh gửi chưa được nhận: bridge có thể đã khởi động lại hoặc lệnh đến muộn.',code:'SEND_JOB_NOT_FOUND'});
    }
    if(req.method==='POST'&&req.url==='/send-resolve'){
      const {requestId,outcome}=await body(req);
      const result=jobs.resolve(String(requestId||''),outcome);
      return result.error?reply(result.status,{error:result.error}):reply(200,result.job);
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
      const mismatch=nativeMismatch()||await nativeBuildProblem();
      if(mismatch){failure={code:'NATIVE_VERSION_MISMATCH',stage:'preflight',stageLabel:STAGES.preflight,message:mismatch,hint:mismatch,at:new Date().toISOString()};phase='connection-error';lastError=mismatch+' [NATIVE_VERSION_MISMATCH]';conn.reset();conn.setNativeProblem(mismatch);return reply(500,{error:lastError,failure});}
      conn.begin();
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
      session.on('ready',()=>{
        if(client!==session)return;
        // Với DLL mới, 'ready' = messagix.ConnectedEvent: đồng bộ Lightspeed database 1 đã thành công. Đây là bằng chứng của riêng lớp đó.
        conn.loginOk();conn.lightspeedSynced();timings.socketMs=Date.now()-connectionStartedAt;
        if(!ready){connectionStep=conn.e2ee==='connected'?'waiting-ready':'starting-e2ee';connectionStage='e2ee';}
        dlog.add('info','lightspeed-synced','Lightspeed database 1 đồng bộ xong, socket Meta mở sau '+timings.socketMs+' ms');refreshReady();
      });
      session.on('reconnected',()=>{if(client!==session)return;conn.lightspeedSynced();dlog.add('info','reconnected','Socket Meta kết nối lại và đồng bộ xong.');refreshReady();});
      session.on('e2eeConnected',()=>{if(client!==session)return;conn.e2eeConnected();if(!ready){connectionStep='waiting-ready';timings.e2eeMs=Date.now()-connectionStartedAt;}dlog.add('info','e2eeConnected','E2EE kết nối sau '+(Date.now()-connectionStartedAt)+' ms');refreshReady();});
      session.on('fullyReady',()=>{
        if(client!==session)return;
        // fullyReady chỉ ghép hai sự kiện (ready + e2eeConnected); trạng thái thật do conn quyết định.
        refreshReady();
        dlog.add('info','fullyReady','fullyReady sau '+(Date.now()-connectionStartedAt)+' ms; lightspeed='+conn.lightspeed+' e2ee='+conn.e2ee+' sendAllowed='+conn.sendAllowed);
        if(!ready)return;
        clearTimeout(connectionTimer);lastError=null;failure=null;connectionStep='ready';timings.totalMs=Date.now()-connectionStartedAt;
      });
      session.on('disconnected',data=>{conn.e2eeDown();dlog.add('warn','disconnected',data?.reason||data?.message||'');if(client!==session)return;if(!ready&&phase==='connecting')return fail(connectionStage,Error(data?.message||'disconnected before ready'),'disconnected');return releaseSession(session,'disconnected');});
      session.on('error',error=>{
        if(client!==session)return;
        const c=conn.nativeError(error?.message);
        // Lỗi đồng bộ/socket tạm thời: messagix tự thử lại; chỉ ghi nhận trạng thái thật, KHÔNG coi là sẵn sàng và KHÔNG ép gửi.
        if(c.kind==='sync-failed'||c.kind==='sync-timeout'||c.kind==='socket-transient'){
          if(c.kind!=='socket-transient')connectionStage='lightspeed';
          dlog.add('error',c.kind==='sync-timeout'?'lightspeed-sync-timeout':c.kind==='sync-failed'?'lightspeed-sync-failed':'socket-transient',String(error?.message||''),secrets);
          refreshReady();return;
        }
        return fail(connectionStage||'socket',error);
      });
      connectionTimer=setTimeout(()=>{
        const stage=conn.login&&conn.lightspeed!=='synced'?'lightspeed':(connectionStage||'socket');
        const detail=stage==='lightspeed'?(conn.lightspeedDetail||'Lightspeed database 1 chưa đồng bộ xong sau 90 giây (timeout)'):'timed out after 90s waiting for '+stage;
        fail(stage,Error(detail),'connection-timeout');
      },90000);
      connectionTimer.unref();
      // Keep only routing metadata, never log or retain chat text.
      session.on('e2eeMessage',msg=>{if(client===session&&msg.threadId&&msg.chatJid){threads.set(String(msg.threadId),msg.chatJid);saveRoutes();}});
      reply(202,{phase});
      connectionStage='login';
      (async()=>{await session.connect();conn.loginOk();if(connectionStage==='login')connectionStage='socket';dlog.add('info','login-ok','Đăng nhập native thành công; đang chờ đồng bộ Lightspeed và E2EE (chưa có bằng chứng hộp thư đã đồng bộ)');})().catch(error=>fail('login',error));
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
      if(!ready)return notReady(reply);
      const {threadId,recipientId,webp}=await body(req);
      const data=typeof webp==='string'?Buffer.from(webp,'base64'):null;
      const info=data&&data.length<=MAX_STICKER_BYTES?inspectWebP(data):null;
      if(!info)return reply(400,{error:'WebP không hợp lệ hoặc vượt 1 MB.'});
      let route=resolveRoute(threads,typeof threadId==='string'?threadId:'',recipientId);
      if(!route&&candidates.has(recipientId))route={recipientId,chatJid:messengerUserJid(recipientId)};
      if(!route)return reply(409,{error:'Chưa xác định được người nhận. Chọn người nhận trước.'});
      const fingerprint=fingerprintOf(route.chatJid,data);
      const recipientName=routeNames.get(route.recipientId)||candidates.get(route.recipientId)||await nameOf(route.recipientId);
      const accountName=await nameOf(accountId);
      const routeVerified=threads.has(route.recipientId),isSelf=route.recipientId===accountId;
      const warnings=[];
      if(isSelf)warnings.push('SELF_CHAT_UNVERIFIED: chưa có bằng chứng thư viện native hỗ trợ gửi E2EE cho chính tài khoản đang đăng nhập (lần thử 8918a5a1 gửi cho chính mình và không nhận được ack). Nên chọn một người nhận khác đã đồng ý.');
      if(!routeVerified)warnings.push('ROUTE_UNVERIFIED: route chỉ lấy từ tra cứu ID người dùng, chưa từng thấy trong cuộc trò chuyện E2EE nào; chưa chứng minh gửi được.');
      const preview={warnings,routeVerified,account:{id:accountId,name:accountName},recipient:{id:route.recipientId,name:recipientName,isSelf,group:GROUP_JID.test(route.chatJid)},sticker:{bytes:info.bytes,animated:info.animated,alpha:info.alpha,width:info.width,height:info.height,frames:info.frames,sha256:fingerprint.slice(0,16)}};
      const {token,expiresAt}=confirmations.create({route,data,preview,accountId});
      return reply(200,{token,expiresAt,...preview});
    }
    if(req.method==='POST'&&req.url==='/live-test/send'){
      if(!ready)return notReady(reply);
      const {token,requestId}=await body(req);
      const planned=typeof token==='string'?confirmations.take(token):null;
      if(!planned)return reply(409,{error:'Mã xác nhận hết hạn hoặc đã dùng. Chuẩn bị lại và xác nhận lại.',code:'CONFIRM_INVALID'});
      if(planned.accountId!==accountId)return reply(409,{error:'Tài khoản Facebook đã thay đổi sau khi xác nhận. Chuẩn bị lại và xác nhận lại.',code:'CONFIRM_ACCOUNT_CHANGED'});
      const result=await deliver(planned.route,planned.data,requestId||'live-'+token.slice(0,16));
      if(result.error)return reply(result.status,{error:result.error,code:result.code,job:result.job});
      const testId=randomBytes(8).toString('hex');
      let logged=true;
      try{appendLog({testId,requestId:result.job.requestId,at:new Date().toISOString(),account:planned.preview.account.id,recipient:planned.preview.recipient.id,self:planned.preview.recipient.isSelf,sticker:planned.preview.sticker,stage:result.job.stage,messageId:result.job.messageId||null,verified:null});}catch{logged=false;}
      return reply(200,{testId:logged?testId:null,logged,...result.job,...planned.preview});
    }
    // Bước 3: người dùng tự quan sát kết quả trên Messenger và ghi lại; không có kết quả tự suy diễn.
    if(req.method==='POST'&&req.url==='/live-test/verify'){
      const {testId,answers}=await body(req);
      if(typeof testId!=='string'||!testId)return reply(400,{error:'Thiếu testId: không có bản ghi kiểm thử để lưu kết quả.',code:'TEST_ID_MISSING'});
      let log;try{log=readLog();}catch(error){return reply(500,{error:error.message,code:'LOG_UNREADABLE'});}
      const entry=log.find(e=>e.testId===testId);
      if(!entry)return reply(404,{error:'Không thấy lần thử này.',code:'TEST_NOT_FOUND'});
      const job=jobs.get(entry.requestId);if(job){entry.stage=job.stage;entry.code=job.code||null;entry.outcome=job.outcome||null;}
      const keys=['inHistory','nativeSticker','animates','transparent','phone','browser'];
      entry.verified={at:new Date().toISOString(),...Object.fromEntries(keys.filter(k=>['yes','no','na'].includes(answers?.[k])).map(k=>[k,answers[k]]))};
      try{writeFileAtomic(logPath,JSON.stringify(log,null,1));}catch(error){return reply(500,{error:'Không ghi được log: '+error.message,code:'LOG_WRITE_FAILED'});}
      return reply(200,{recorded:true,testId,stage:entry.stage});
    }
    if(req.method==='GET'&&req.url==='/live-test/log'){
      let log;try{log=readLog();}catch(error){return reply(500,{error:error.message,code:'LOG_UNREADABLE'});}
      return reply(200,{log:log.slice(-20).map(e=>{const j=jobs.get(e.requestId);return j?{...e,stage:j.stage,code:j.code||null}:e;})});
    }
    if(req.method==='POST'&&req.url==='/sticker'){
      if(!ready)return notReady(reply);
      const {threadId,recipientId,webp,requestId}=await body(req);
      if(typeof threadId!=='string'||!/^\d+$/.test(threadId)||typeof webp!=='string')return reply(400,{error:'Invalid sticker request'});
      let route=resolveRoute(threads,threadId,recipientId);
      if(!route&&candidates.has(recipientId))route={recipientId,chatJid:messengerUserJid(recipientId)};
      lastSend={at:new Date().toISOString(),threadId,recipientId:recipientId||null,stage:'received'};
      if(!route){lastSend.stage='blocked-no-route';return reply(409,{error:'Chưa xác định được người nhận E2EE. Bấm Chọn người nhận E2EE và chọn đúng người; ID trên URL có thể khác ID người nhận.'});}
      const data=Buffer.from(webp,'base64');
      if(data.length>MAX_STICKER_BYTES||!inspectWebP(data))return reply(400,{error:'Invalid WebP'});
      const result=await deliver(route,data,requestId);
      if(result.error)return reply(result.status,{error:result.error,code:result.code,job:result.job});
      return reply(200,result.job);
    }
    reply(404,{error:'Not found'});
  }catch{reply(500,{error:'Bridge operation failed. No automatic retry was made.',code:'BRIDGE_INTERNAL'});}
});
if(process.argv[1]===fileURLToPath(import.meta.url)){
  server.listen(17839,'127.0.0.1',()=>console.log('Sticker bridge listening on 127.0.0.1:17839. Open extension settings to connect.'));
  process.on('SIGINT',async()=>{stopU2net();await client?.disconnect();server.close();process.exit(0);});
}
