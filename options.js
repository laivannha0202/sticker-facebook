const result=document.querySelector('#result');
const ORIGINS=['https://*.facebook.com/*','https://*.messenger.com/*'];
const call=type=>chrome.runtime.sendMessage({type}).then(r=>{if(!r?.ok){const e=Error(r?.error||'Extension không phản hồi.');e.code=r?.code;throw e;}return r.data;});
const LAYER_LABELS={meta:'Đăng nhập Meta',lightspeed:'Đồng bộ Lightspeed',e2ee:'E2EE',route:'Route người nhận',send:'Khả năng gửi'};
const layerLines=state=>{const L=state.connectivity?.layers;return L?'\n'+Object.entries(LAYER_LABELS).filter(([k])=>L[k]).map(([k,t])=>'• '+t+': '+L[k].state+' ('+L[k].code+')').join('\n'):'';};
function show(state){
  const f=state.failure;
  if(state.ready)result.textContent='Điều kiện gửi đã đủ (hộp thư Lightspeed đã đồng bộ và E2EE đã kết nối). Đây CHƯA phải bằng chứng sticker đến nơi; chỉ lần gửi bạn xác nhận đã thấy mới là bằng chứng.'+layerLines(state);
  else if(state.phase==='connecting')result.textContent='Đang kết nối… giai đoạn: '+(state.stage||'?')+(state.connectivity?.blockedBy?' · chặn gửi: '+state.connectivity.blockedBy:'')+layerLines(state);
  else if(f)result.textContent='Thất bại ['+f.code+'] giai đoạn '+f.stageLabel+'\n'+f.message+'\n'+f.hint;
  else result.textContent=({'permission-required':'Cần cấp quyền: bấm Kết nối.','login-required':'Chưa thấy phiên đăng nhập Facebook.',disconnected:'Chưa kết nối.'})[state.phase]||state.phase;
}
async function refresh(){
  try{const state=await call('bridge-status');show(state);if(state.phase==='connecting')setTimeout(refresh,1000);}
  catch(error){result.textContent=(error.code?'['+error.code+'] ':'')+error.message;}
}
document.querySelector('#connect').onclick=async()=>{
  const button=document.querySelector('#connect');button.disabled=true;
  try{
    const allowed=await chrome.permissions.request({permissions:['cookies'],origins:ORIGINS});
    if(!allowed){result.textContent='Chưa cấp quyền đọc phiên đăng nhập Facebook.';return;}
    result.textContent='Đang kết nối…';
    show(await call('bridge-connect'));
  }catch(error){result.textContent=(error.code?'['+error.code+'] ':'')+error.message;}
  finally{button.disabled=false;setTimeout(refresh,1000);}
};
document.querySelector('#status').onclick=refresh;
document.querySelector('#login').onclick=()=>chrome.tabs.create({url:'https://www.facebook.com/'});
refresh();
