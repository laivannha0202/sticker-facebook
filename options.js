const result=document.querySelector('#result');
let manual=false,polling=false,pollTimer=null;
function schedule(delay=1000){clearTimeout(pollTimer);pollTimer=setTimeout(refresh,delay);}
async function run(type){
  try{const response=await Promise.race([chrome.runtime.sendMessage({type}),new Promise((_,reject)=>setTimeout(()=>reject(Error('Không nhận được phản hồi sau 15 giây.')),15000))]);if(!response?.ok)throw Error(response?.error||'Extension không phản hồi.');
    const labels={disconnected:'Chưa kết nối',connecting:'Đang kết nối Messenger E2EE…',ready:'Đã kết nối E2EE — có thể thử gửi sticker.', 'login-required':'Cần phiên đăng nhập Facebook hoặc Messenger.', 'permission-required':'Cần bấm nút bên trên để cấp quyền lần đầu.', 'connection-error':'Kết nối Meta không thành công. Kiểm tra phiên đăng nhập Facebook.', 'connection-timeout':'Kết nối E2EE quá thời gian chờ.'};
    result.textContent=(labels[response.data.phase]||response.data.phase)+(response.data.error?'\n'+response.data.error:'');
    if(response.data.phase==='connecting'){
      const steps={'logging-in':'Đang đăng nhập Meta','starting-e2ee':'Đang khôi phục kết nối mã hóa','waiting-ready':'Đang đợi thư viện sẵn sàng'};
      result.textContent=(steps[response.data.step]||'Đang kết nối Messenger E2EE')+'…'+(response.data.elapsedMs!=null?' '+Math.floor(response.data.elapsedMs/1000)+' giây':'');
    }
    return response.data;
  }
  catch(error){result.textContent='Chưa kết nối: '+error.message;}
}
document.querySelector('#connect').onclick=async()=>{
  if(manual)return;
  manual=true;document.querySelector('#connect').disabled=true;
  clearTimeout(pollTimer);
  result.textContent='Đang kiểm tra quyền và phiên đăng nhập…';
  try{
    const allowed=await chrome.permissions.request({permissions:['cookies'],origins:['https://*.facebook.com/*','https://*.messenger.com/*']});
    if(!allowed){result.textContent='Chưa cấp quyền đọc phiên đăng nhập Facebook.';return;}
    result.textContent='Đã có quyền. Đang tìm phiên đăng nhập và kết nối…';
    await run('bridge-connect');
  }catch(error){result.textContent=error.message;}
  finally{manual=false;document.querySelector('#connect').disabled=false;schedule();}
};
document.querySelector('#status').onclick=()=>{clearTimeout(pollTimer);refresh();};
document.querySelector('#login').onclick=()=>chrome.tabs.create({url:'https://www.facebook.com/'});
async function refresh(){
  if(manual||polling){schedule();return;}
  polling=true;let next=5000;
  try{const state=await run('bridge-auto-connect');next=state?.phase==='connecting'?1000:state?.ready?15000:5000;}
  finally{polling=false;schedule(next);}
}
refresh();
document.addEventListener('visibilitychange',()=>{if(!document.hidden){clearTimeout(pollTimer);refresh();}});
