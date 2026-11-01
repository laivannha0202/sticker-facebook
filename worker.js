importScripts('bridge-config.js');
const bridge=async(path,method='GET',body)=>{
  const response=await fetch('http://127.0.0.1:17839'+path,{method,headers:{Authorization:'Bearer '+STICKER_BRIDGE_KEY,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(path==='/remove-background'?95000:path==='/sticker'?60000:10000)});
  const data=await response.json();if(!response.ok)throw Error(data.error||'Bridge error');return data;
};
let connecting=null,lastAttempt=0,lastState=null;
async function ensureConnected(force=false){
  if(connecting)return connecting;
  connecting=(async()=>{
    const current=await bridge('/status');
    if(current.ready||current.phase==='connecting')return current;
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
chrome.runtime.onStartup.addListener(()=>ensureConnected().catch(()=>{}));
chrome.runtime.onInstalled.addListener(()=>ensureConnected().catch(()=>{}));
chrome.runtime.onMessage.addListener((msg,sender,reply)=>{
  if(sender.id!==chrome.runtime.id)return;
  const action=async()=>{
    if(msg.type==='bridge-settings'){await chrome.runtime.openOptionsPage();return {opened:true};}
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
      if(!url||!['www.messenger.com','messenger.com'].includes(url.hostname)||url.pathname.match(/^\/(?:e2ee\/)?t\/(\d+)/)?.[1]!==msg.threadId)throw Error('Khung chat đã thay đổi.');
      return bridge('/resolve-chat','POST',{identity:msg.identity});
    }
    if(msg.type==='bridge-connect'){
      if(sender.url!==chrome.runtime.getURL('options.html'))throw Error('Connect through extension settings.');
      return ensureConnected(true);
    }
    if(msg.type==='bridge-sticker'){
      if(!sender.tab?.url)throw Error('No chat tab');
      const url=new URL(sender.tab.url),thread=url.pathname.match(/^\/(?:e2ee\/)?t\/(\d+)/)?.[1];
      if(!['www.messenger.com','messenger.com'].includes(url.hostname)||thread!==msg.threadId)throw Error('Conversation changed. Select the sticker again.');
      const currentTab=await chrome.tabs.get(sender.tab.id);
      const latestUrl=new URL(currentTab.url);
      if(latestUrl.origin!==url.origin||latestUrl.pathname!==url.pathname)throw Error('Khung chat đã thay đổi. Chưa gửi sticker; hãy chọn lại trong chat hiện tại.');
      try{return await bridge('/sticker','POST',{threadId:thread,recipientId:msg.recipientId,webp:msg.webp});}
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
  action().then(data=>reply({ok:true,data}),error=>reply({ok:false,error:error.message}));return true;
});
