importScripts('bridge-config.js');
const BRIDGE_URL='http://127.0.0.1:17839';
const coded=(code,message)=>Object.assign(Error(message),{code});
const bridge=async(path,method='GET',body)=>{
  let response;
  try{
    response=await fetch(BRIDGE_URL+path,{method,headers:{Authorization:'Bearer '+STICKER_BRIDGE_KEY,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(path==='/remove-background'||path==='/encode'?120000:path==='/sticker'||path==='/live-test/send'?60000:10000)});
  }catch(error){
    if(error?.name==='TimeoutError')throw coded('BRIDGE_TIMEOUT','Cầu nối không trả lời trong thời gian chờ (có thể đang bận đăng nhập Meta). Thử lại sau vài giây.');
    throw coded('BRIDGE_UNREACHABLE','Không kết nối được cầu nối 127.0.0.1:17839. Chạy start.bat và giữ cửa sổ đó mở.');
  }
  let data;try{data=await response.json();}catch{throw coded('BRIDGE_BAD_RESPONSE','Cầu nối trả về dữ liệu không hợp lệ (HTTP '+response.status+').');}
  if(response.status===401)throw coded('BRIDGE_NOT_PAIRED','Extension và cầu nối không cùng khóa ghép cặp. Chạy lại install.bat/setup rồi nạp lại extension.');
  if(!response.ok)throw coded(data.failure?.code||'BRIDGE_ERROR',data.error||'Bridge error');
  return data;
};
const CHAT_HOSTS=['www.messenger.com','messenger.com','www.facebook.com','facebook.com'];
// /t/<id>, /e2ee/t/<id>, /messages/t/<id>, /messages/e2ee/t/<id>
const threadFromPath=pathname=>pathname.match(/^\/(?:messages\/)?(?:e2ee\/)?t\/(\d+)/)?.[1];
const EXTENSION_PAGE_PATHS=new Set(['/status','/account','/routes','/encode','/remove-background','/live-test/prepare','/live-test/send','/live-test/verify','/live-test/log','/diagnostics']);
const isOwnPage=(sender,...pages)=>pages.some(page=>sender.url===chrome.runtime.getURL(page));
let connecting=null,lastAttempt=0,lastState=null,userDisconnected=false;
async function ensureConnected(force=false){
  if(connecting)return connecting;
  connecting=(async()=>{
    const current=await bridge('/status');
    if(current.ready||current.phase==='connecting')return current;
    // Không tự thử lại sau lỗi hoặc khi người dùng đã ngắt: lặp lại đăng nhập có thể khiến Meta nghi ngờ phiên.
    if(!force&&(userDisconnected||current.phase==='connection-error'||current.phase==='connection-timeout'))return current;
    const allowed=await chrome.permissions.contains({permissions:['cookies'],origins:['https://*.facebook.com/*','https://*.messenger.com/*']});
    if(!allowed)return {...current,phase:'permission-required'};
    if(!force&&Date.now()-lastAttempt<60000)return lastState||current;
    lastAttempt=Date.now();
    const sources=[['facebook','https://www.facebook.com/'],['messenger','https://www.messenger.com/']],diagnostics=[];
    for(const [platform,url] of sources){
      // Domain cookies are owned by facebook.com/messenger.com, not just www.
      const permission=await chrome.permissions.contains({origins:['https://*.'+new URL(url).hostname.replace(/^www\./,'')+'/*']});
      if(!permission){diagnostics.push({platform,permission:false});continue;}
      const cookies={};
      let sessionCookies=await chrome.cookies.getAll({url});
      if(!sessionCookies.some(cookie=>cookie.name==='c_user'&&cookie.value)&&!sessionCookies.some(cookie=>cookie.name==='xs'&&cookie.value)){
        sessionCookies=await chrome.cookies.getAll({domain:new URL(url).hostname.replace(/^www\./,'')});
      }
      for(const cookie of sessionCookies){
        if(['c_user','xs','datr','fr'].includes(cookie.name))cookies[cookie.name]=cookie.value;
      }
      diagnostics.push({platform,permission:true,hasUser:!!cookies.c_user,hasSession:!!cookies.xs});
      if(cookies.c_user&&cookies.xs){
        await bridge('/diagnostic','POST',{phase:'session-found',sources:diagnostics});
        const connected=await bridge('/connect','POST',{cookies,platform});lastState=null;return connected;
      }
    }
    lastState={...current,phase:'login-required',error:'Quyền tên miền đã có nhưng extension vẫn chưa đọc được phiên đăng nhập. Cần kiểm tra kho cookie; chưa thể kết luận bạn chưa đăng nhập.'};
    await bridge('/diagnostic','POST',{phase:lastState.phase,sources:diagnostics});
    return lastState;
  })();
  try{return await connecting;}finally{connecting=null;}
}
// Chẩn đoán từng lớp. Chỉ trả có/không và số lượng; không bao giờ trả giá trị cookie.
async function diagnose(){
  const report={at:new Date().toISOString(),extension:{id:chrome.runtime.id,version:chrome.runtime.getManifest().version},permissions:{},sessions:{},bridge:{reachable:false}};
  report.permissions.cookies=await chrome.permissions.contains({permissions:['cookies']});
  for(const [name,domain] of [['facebook','facebook.com'],['messenger','messenger.com']]){
    const granted=await chrome.permissions.contains({origins:['https://*.'+domain+'/*']});
    report.permissions[name]=granted;
    if(!granted||!report.permissions.cookies){report.sessions[name]={checked:false};continue;}
    try{
      const all=await chrome.cookies.getAll({domain});
      const has=n=>all.some(c=>c.name===n&&!!c.value);
      report.sessions[name]={checked:true,hasUser:has('c_user'),hasSession:has('xs'),hasDatr:has('datr'),cookieCount:all.length};
    }catch(error){report.sessions[name]={checked:true,error:String(error.message).slice(0,120)};}
  }
  try{
    const status=await bridge('/status');
    report.bridge={reachable:true,paired:true,phase:status.phase,ready:status.ready,stage:status.stage,failure:status.failure,error:status.error};
    try{const d=await bridge('/diagnostics');report.bridge.environment=d.environment;report.bridge.log=d.log;}catch(error){report.bridge.diagnosticsError=error.message;}
  }catch(error){report.bridge={reachable:error.code!=='BRIDGE_UNREACHABLE',paired:error.code!=='BRIDGE_NOT_PAIRED',code:error.code||'UNKNOWN',error:error.message};}
  return report;
}
chrome.runtime.onStartup.addListener(()=>ensureConnected().catch(()=>{}));
chrome.runtime.onInstalled.addListener(()=>ensureConnected().catch(()=>{}));
chrome.runtime.onMessage.addListener((msg,sender,reply)=>{
  if(sender.id!==chrome.runtime.id)return;
  const action=async()=>{
    if(msg.type==='open-studio'){await chrome.tabs.create({url:chrome.runtime.getURL('studio.html')});return {opened:true};}
    if(msg.type==='bridge-settings'){await chrome.runtime.openOptionsPage();return {opened:true};}
    if(msg.type==='bridge-diagnose'){
      if(!isOwnPage(sender,'popup.html','options.html'))throw Error('Chỉ trang của extension được chẩn đoán.');
      return diagnose();
    }
    if(msg.type==='bridge-disconnect'){
      if(!isOwnPage(sender,'popup.html','options.html'))throw Error('Chỉ trang của extension được ngắt kết nối.');
      lastAttempt=0;lastState=null;userDisconnected=true;
      return bridge('/disconnect','POST',{});
    }
    if(msg.type==='bridge-status')return bridge('/status');
    if(msg.type==='remove-background')return bridge('/remove-background','POST',{image:msg.image,method:msg.method,rect:msg.rect,strokes:msg.strokes});
    if(msg.type==='bridge-routes')return bridge('/routes');
    if(msg.type==='bridge-search'){
      if(typeof msg.query!=='string')throw Error('Invalid search');
      return bridge('/search?q='+encodeURIComponent(msg.query));
    }
    if(msg.type==='bridge-auto-connect')return ensureConnected();
    if(msg.type==='bridge-resolve-chat'){
      const tab=sender.tab&&await chrome.tabs.get(sender.tab.id);
      const url=tab?.url&&new URL(tab.url);
      if(!url||!CHAT_HOSTS.includes(url.hostname))throw Error('Khung chat đã thay đổi.');
      // Cửa sổ chat nổi trên facebook.com không có thread trong URL: không ràng buộc thread.
      if(msg.threadId&&threadFromPath(url.pathname)!==msg.threadId)throw Error('Khung chat đã thay đổi.');
      return bridge('/resolve-chat','POST',{identity:msg.identity});
    }
    if(msg.type==='bridge-connect'){
      if(!isOwnPage(sender,'popup.html','options.html'))throw Error('Kết nối qua popup hoặc trang cài đặt của extension.');
      userDisconnected=false;return ensureConnected(true);
    }
    if(msg.type==='bridge-call'){
      if(!sender.url?.startsWith(chrome.runtime.getURL('')))throw Error('Chỉ trang của extension được gọi cầu nối.');
      if(!EXTENSION_PAGE_PATHS.has(msg.path))throw Error('Đường dẫn cầu nối không được phép.');
      return bridge(msg.path,msg.method==='POST'?'POST':'GET',msg.body);
    }
    if(msg.type==='bridge-sticker'){
      if(!sender.tab?.url)throw Error('No chat tab');
      const url=new URL(sender.tab.url),thread=threadFromPath(url.pathname);
      if(!CHAT_HOSTS.includes(url.hostname))throw Error('Trang này không phải Messenger/Facebook.');
      const currentTab=await chrome.tabs.get(sender.tab.id);
      const latestUrl=new URL(currentTab.url);
      if(latestUrl.origin!==url.origin||latestUrl.pathname!==url.pathname)throw Error('Khung chat đã thay đổi. Chưa gửi sticker; hãy chọn lại trong chat hiện tại.');
      let threadId=msg.threadId;
      if(threadId){if(thread!==threadId)throw Error('Conversation changed. Select the sticker again.');}
      else{
        // Cửa sổ chat nổi: không có thread trong URL, người nhận phải do content script xác minh từ hồ sơ trong cửa sổ đó.
        if(!['facebook.com','www.facebook.com'].includes(url.hostname)||msg.surface!=='facebook-popup'||!/^\d{5,20}$/.test(msg.recipientId||''))throw Error('Chưa xác định được khung chat. Chưa gửi sticker.');
        threadId=msg.recipientId;
      }
      try{return await bridge('/sticker','POST',{threadId,recipientId:msg.recipientId,webp:msg.webp,requestId:msg.requestId});}
      catch(error){
        if(error.message==='E2EE is not ready. Connect first.'){
          const connection=await ensureConnected(true);
          throw Error(connection.error||'E2EE chưa sẵn sàng. Đang thử kết nối; chưa gửi lại sticker tự động.');
        }
        throw error;
      }
    }
    throw Error('Unknown action');
  };
  action().then(data=>reply({ok:true,data}),error=>reply({ok:false,error:error.message,code:error.code}));return true;
});
