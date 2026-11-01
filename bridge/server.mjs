import http from 'node:http';
import {readFileSync, mkdirSync, existsSync, writeFileSync} from 'node:fs';
import {randomBytes, timingSafeEqual} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {join, dirname} from 'node:path';
import {Client} from 'meta-messenger.js';
import {resolveRoute,messengerUserJid} from './routing.mjs';
import {removeWithU2net,removeWithGrabcut,stopU2net} from './u2net.mjs';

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
      if(!/^\d{5,20}$/.test(route.recipientId)||route.chatJid!==messengerUserJid(route.recipientId))continue;
      threads.set(route.recipientId,route.chatJid);if(route.name)routeNames.set(route.recipientId,route.name);
    }
  }catch{}
}
async function releaseSession(session,nextPhase,error=null){
  if(client!==session)return;
  clearTimeout(connectionTimer);ready=false;phase=nextPhase;lastError=error;client=null;threads.clear();
  try{await session.disconnect();}catch{}
}
const threads=new Map();
export function validWebP(data){
  return data.length>=20&&data.toString('ascii',0,4)==='RIFF'&&data.toString('ascii',8,12)==='WEBP'&&data.readUInt32LE(4)===data.length-8;
}
async function body(req){
  const chunks=[];let size=0;
  for await(const chunk of req){size+=chunk.length;if(size>2_000_000)throw Error('Request too large');chunks.push(chunk);}
  return JSON.parse(Buffer.concat(chunks).toString());
}
function authorized(req){const value=Buffer.from(req.headers.authorization||'');const expected=Buffer.from('Bearer '+key);return value.length===expected.length&&timingSafeEqual(value,expected);}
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
    if(req.method==='GET'&&req.url==='/status')return reply(200,{phase,ready,error:lastError,step:connectionStep,elapsedMs:connectionStartedAt?(ready?timings?.totalMs:Date.now()-connectionStartedAt):null,timings,diagnostic,lastSend,threads:[...threads.keys()]});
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
      phase='connecting';lastError=null;connectionStartedAt=Date.now();connectionStep='logging-in';timings={restoringDevice:existsSync(join(root,'private','device.db'))};
      const session=new Client(cookies,{platform,enableE2EE:true,e2eeMemoryOnly:false,devicePath:join(root,'private','device.db'),autoReconnect:false,logLevel:'error'});
      client=session;
      session.on('ready',()=>{if(client!==session||ready)return;connectionStep='starting-e2ee';timings.socketMs=Date.now()-connectionStartedAt;});
      session.on('e2eeConnected',()=>{if(client!==session||ready)return;connectionStep='waiting-ready';timings.e2eeMs=Date.now()-connectionStartedAt;});
      session.on('fullyReady',()=>{if(client!==session)return;clearTimeout(connectionTimer);ready=true;phase='ready';lastError=null;connectionStep='ready';timings.totalMs=Date.now()-connectionStartedAt;});
      session.on('disconnected',()=>releaseSession(session,'disconnected'));
      session.on('error',()=>releaseSession(session,'connection-error','Meta hoặc thư viện đã báo lỗi kết nối. Có thể cần xác minh đăng nhập trong Facebook.'));
      connectionTimer=setTimeout(()=>releaseSession(session,'connection-timeout','Không nhận được trạng thái E2EE sẵn sàng sau 90 giây.'),90000);
      connectionTimer.unref();
      // Keep only routing metadata, never log or retain chat text.
      session.on('e2eeMessage',msg=>{if(client===session&&msg.threadId&&msg.chatJid){threads.set(String(msg.threadId),msg.chatJid);saveRoutes();}});
      reply(202,{phase});
      Promise.resolve().then(()=>session.connect()).catch(()=>releaseSession(session,'connection-error','Không khởi tạo được phiên Meta. Kiểm tra đăng nhập Facebook.'));
      return;
    }
    if(req.method==='POST'&&req.url==='/sticker'){
      if(!ready)return reply(409,{error:'E2EE is not ready. Connect first.'});
      if(sending)return reply(409,{error:'A sticker is already being sent.'});
      const {threadId,recipientId,webp}=await body(req);
      if(typeof threadId!=='string'||!/^\d+$/.test(threadId)||typeof webp!=='string')return reply(400,{error:'Invalid sticker request'});
      let route=resolveRoute(threads,threadId,recipientId);
      if(!route&&candidates.has(recipientId))route={recipientId,chatJid:messengerUserJid(recipientId)};
      lastSend={at:new Date().toISOString(),threadId,recipientId:recipientId||null,stage:'received'};
      if(!route){lastSend.stage='blocked-no-route';return reply(409,{error:'Chưa xác định được người nhận E2EE. Bấm Chọn người nhận E2EE và chọn đúng người; ID trên URL có thể khác ID người nhận.'});}
      const data=Buffer.from(webp,'base64');
      if(data.length>1_000_000||!validWebP(data))return reply(400,{error:'Invalid WebP'});
      sending=true;
      lastSend.stage='sending';
      try{
        const result=await client.sendE2EESticker(route.chatJid,data,'image/webp');
        threads.set(route.recipientId,route.chatJid);if(candidates.has(route.recipientId))routeNames.set(route.recipientId,candidates.get(route.recipientId));
        saveRoutes();lastSend={...lastSend,stage:'submitted',messageId:result.messageId};return reply(200,{messageId:result.messageId});
      }
      catch{lastSend.stage='failed';return reply(502,{error:'Thư viện E2EE báo gửi thất bại. Chưa xác nhận người nhận đã nhận sticker.'});}
      finally{sending=false;}
    }
    reply(404,{error:'Not found'});
  }catch{reply(500,{error:'Bridge operation failed. No automatic retry was made.'});}
});
if(process.argv[1]===fileURLToPath(import.meta.url)){
  server.listen(17839,'127.0.0.1',()=>console.log('Sticker bridge listening on 127.0.0.1:17839. Open extension settings to connect.'));
  process.on('SIGINT',async()=>{stopU2net();await client?.disconnect();server.close();process.exit(0);});
}
