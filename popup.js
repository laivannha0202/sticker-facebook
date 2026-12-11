const $=id=>document.getElementById(id);
const send=(type,extra)=>new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(Object.assign(Error('Extension không phản hồi sau 20 giây.'),{code:'WORKER_TIMEOUT'})),20000);
  chrome.runtime.sendMessage({type,...extra}).then(r=>{clearTimeout(timer);r?.ok?resolve(r.data):reject(Object.assign(Error(r?.error||'Extension không phản hồi.'),{code:r?.code}));},error=>{clearTimeout(timer);reject(error);});
});
const ORIGINS=['https://*.facebook.com/*','https://*.messenger.com/*'];
let report=null,timer=null,busy=false,showLog=false;

function setRow(key,state,text){
  const li=document.querySelector('li[data-key="'+key+'"]');
  li.querySelector('.dot').className='dot '+state;
  li.querySelector('small').textContent=text;
}
function render(){
  const b=report?.bridge||{},perms=report?.permissions||{},sess=report?.sessions||{};
  const f=b.failure,connecting=b.phase==='connecting';
  // Local Bridge
  if(!report)setRow('bridge','','Đang kiểm tra…');
  else if(b.code==='BRIDGE_UNREACHABLE')setRow('bridge','err','Không chạy. Mở start.bat và giữ cửa sổ đó.');
  else if(b.paired===false)setRow('bridge','err','Sai khóa ghép cặp (BRIDGE_NOT_PAIRED).');
  else if(b.code)setRow('bridge','warn',b.code==='BRIDGE_TIMEOUT'?'Cổng mở nhưng cầu nối không phản hồi.':'Lỗi: '+b.code);
  else setRow('bridge','ok','Đang chạy · 127.0.0.1:17839');
  // Meta
  const bridgeOk=report&&!b.code;
  const cx=b.connectivity?.layers||null,LDOT={ok:'ok',pending:'pending',failed:'err',blocked:'err',unverified:'warn',idle:''};
  const lsFail=f&&f.stage==='lightspeed';
  if(!bridgeOk)setRow('meta','','Chưa kiểm tra được (cầu nối chưa sẵn sàng).');
  else if(cx?.meta.state==='ok'||lsFail||f&&f.stage==='e2ee')setRow('meta','ok',lsFail?'Đã đăng nhập Meta; lỗi nằm ở đồng bộ hộp thư.':f&&f.stage==='e2ee'?'Meta đã đăng nhập; lỗi nằm ở E2EE.':cx.meta.text);
  else if(connecting)setRow('meta','pending',({'client-init':'Đang khởi tạo client native…',login:'Đang đăng nhập Meta…',socket:'Đang mở socket Meta…',e2ee:'Đã đăng nhập Meta.'})[b.stage]||'Đang kết nối…');
  else if(f&&(f.stage==='client-init'||f.stage==='login'||f.stage==='socket'||f.stage==='preflight'))setRow('meta','err','Thất bại ở giai đoạn: '+f.stageLabel+' ('+f.code+')');
  else if(f)setRow('meta','err','Thất bại: '+f.code);
  else setRow('meta','','Chưa kết nối.');
  // Lightspeed: bằng chứng riêng, KHÔNG suy ra từ fullyReady
  if(!bridgeOk)setRow('lightspeed','','Chưa kiểm tra được.');
  else if(lsFail)setRow('lightspeed','err',f.code+': hộp thư chưa được xác minh nên cầu nối chặn gửi.');
  else if(cx&&cx.lightspeed.state!=='idle')setRow('lightspeed',LDOT[cx.lightspeed.state],cx.lightspeed.code+' · '+cx.lightspeed.text);
  else if(connecting)setRow('lightspeed','pending','Chờ đăng nhập Meta…');
  else setRow('lightspeed','','Chưa đồng bộ.');
  // E2EE
  if(!bridgeOk)setRow('e2ee','','Chưa kiểm tra được.');
  else if(cx&&cx.e2ee.state==='ok')setRow('e2ee','ok','Socket E2EE đã kết nối (chưa chứng minh gửi được).');
  else if(connecting)setRow('e2ee','pending',b.stage==='e2ee'?'Đang khôi phục/thiết lập khóa E2EE…':'Đang chờ Meta…');
  else if(f&&f.stage==='e2ee')setRow('e2ee','err','Thất bại ('+f.code+')');
  else if(f)setRow('e2ee','','Chưa thử (lỗi xảy ra trước E2EE).');
  else setRow('e2ee','','Chưa kết nối.');
  // Khả năng gửi: tổng hợp điều kiện; không bao giờ "xanh" nếu chưa có lần gửi được người dùng xác nhận
  if(!bridgeOk)setRow('cap','','Chưa kiểm tra được.');
  else if(b.nativeProblem)setRow('cap','err','NATIVE_INCOMPATIBLE: '+b.nativeProblem);
  else if(cx)setRow('cap',LDOT[cx.send.state],cx.send.code+' · '+cx.send.text);
  else setRow('cap','','Chưa kết nối.');
  // Lần gửi gần nhất: 'submitted' chỉ là đã gửi lệnh; unknown cần người dùng kiểm tra chat.
  const job=b.sendJob;
  $('send-check').hidden=!job||!['unknown','sending','pending','preparing'].includes(job.stage);
  if(!job)setRow('send','','Chưa có lần gửi nào.');
  else if(job.stage==='verified')setRow('send','ok','Đã được bạn xác nhận trong chat.');
  else if(job.stage==='submitted')setRow('send','ok','Đã gửi lệnh lên Meta (chưa tự xác minh đã giao). Hãy xem chat.');
  else if(job.stage==='failed')setRow('send','err','Thất bại: '+(job.code||'')+'.');
  else if(job.stage==='unknown')setRow('send','warn','Chưa xác định ('+(job.code||'')+'). Kiểm tra chat trước khi gửi lại; xác nhận trong Cài đặt & thử gửi.');
  else setRow('send','pending','Đang gửi…');
  // Quyền + phiên
  if(!report)setRow('perm','','Đang kiểm tra…');
  else{
    const granted=perms.cookies&&perms.facebook&&perms.messenger;
    const s=sess.facebook?.checked?sess.facebook:sess.messenger;
    if(!granted)setRow('perm','warn','Chưa cấp quyền cookie/Facebook/Messenger. Bấm Kết nối để cấp.');
    else if(s?.error)setRow('perm','err','Không đọc được kho cookie: '+s.error);
    else if(s?.hasUser&&s?.hasSession)setRow('perm','ok','Đã cấp quyền · tìm thấy phiên Facebook (không hiển thị giá trị).');
    else setRow('perm','warn','Đã cấp quyền nhưng chưa thấy phiên đăng nhập. Đăng nhập facebook.com trong Edge.');
  }
  // Panel lỗi
  const problem=$('problem');
  if(f){
    problem.hidden=false;$('problem-code').textContent=f.code;$('problem-stage').textContent='Giai đoạn: '+f.stageLabel;
    $('problem-message').textContent='Chi tiết: '+f.message;$('problem-hint').textContent=f.hint;
  }else if(report&&b.code&&b.code!=='BRIDGE_TIMEOUT'){
    problem.hidden=false;$('problem-code').textContent=b.code;$('problem-stage').textContent='Giai đoạn: extension ↔ cầu nối';
    $('problem-message').textContent=b.error||'';$('problem-hint').textContent='';
  }else problem.hidden=true;
  $('connect').disabled=busy||connecting||!!b.ready;
  $('disconnect').disabled=busy||!(connecting||b.ready);
  $('log-card').hidden=!showLog;
  if(showLog)$('log').textContent=formatLog();
}
function formatLog(){
  if(!report)return '';
  const lines=['Extension '+report.extension.version+' · '+report.at,
    'Quyền: cookies='+report.permissions.cookies+' facebook='+report.permissions.facebook+' messenger='+report.permissions.messenger];
  for(const [k,s] of Object.entries(report.sessions))lines.push('Phiên '+k+': '+(s.checked?(s.error?'lỗi '+s.error:'c_user='+(s.hasUser?'có':'không')+' xs='+(s.hasSession?'có':'không')+' datr='+(s.hasDatr?'có':'không')):'chưa kiểm tra'));
  const b=report.bridge;
  lines.push('Cầu nối: '+(b.code?b.code+' — '+b.error:'phase='+b.phase+' stage='+(b.stage||'-')+' ready='+b.ready));
  if(b.connectivity)lines.push('Lớp: '+Object.entries(b.connectivity.layers).map(([k,v])=>k+'='+v.state+'('+v.code+')').join(' · ')+' · sendAllowed='+b.connectivity.sendAllowed+(b.connectivity.blockedBy?' blockedBy='+b.connectivity.blockedBy:'')+(b.delivery?' · delivery='+b.delivery:''));
  if(b.native)lines.push('Native: abi='+b.native.abi+' meta='+String(b.native.metaCommit).slice(0,10)+' transport='+b.native.transport+' wrapper='+b.native.wrapperRev);
  const env=b.environment;
  if(env)lines.push('Node '+env.node+' · '+env.platform+' · meta-messenger.js '+env.library+' · '+(env.native?env.native.file+' '+env.native.bytes+'B sha256:'+env.native.sha256:'KHÔNG THẤY native')+' · device.db '+(env.device?env.device.bytes+'B':'chưa có'));
  if(b.failure)lines.push('LỖI '+b.failure.code+' @ '+b.failure.stage+': '+b.failure.message);
  for(const e of b.log||[])lines.push(e.at.slice(11,19)+' '+e.level.padEnd(5)+' '+e.event+(e.detail?' · '+e.detail:''));
  return lines.join('\n');
}
async function refresh(full=true){
  try{
    if(full||!report)report=await send('bridge-diagnose');
    else{const s=await send('bridge-status');report.bridge={...report.bridge,code:undefined,error:s.error,reachable:true,paired:true,phase:s.phase,ready:s.ready,stage:s.stage,failure:s.failure,sendJob:s.sendJob||null,connectivity:s.connectivity||null,delivery:s.delivery||null,nativeProblem:s.bridge?.nativeProblem||null};}
  }catch(error){report={...(report||{}),at:new Date().toISOString(),extension:report?.extension||{version:'?'},permissions:report?.permissions||{},sessions:report?.sessions||{},bridge:{code:error.code||'UNKNOWN',error:error.message,reachable:false}};}
  render();
  clearTimeout(timer);
  if(report.bridge.phase==='connecting')timer=setTimeout(()=>refresh(false),1000);
}
async function guarded(label,fn){
  if(busy)return;busy=true;render();$('note').textContent=label;
  try{await fn();$('note').textContent='';}
  catch(error){$('note').textContent=(error.code?error.code+': ':'')+error.message;}
  finally{busy=false;await refresh(true);}
}
$('connect').onclick=()=>guarded('Đang xin quyền và kết nối…',async()=>{
  // permissions.request phải được gọi ngay trong thao tác bấm nút.
  const granted=await chrome.permissions.request({permissions:['cookies'],origins:ORIGINS});
  if(!granted)throw Error('Chưa cấp quyền đọc phiên đăng nhập Facebook.');
  await send('bridge-connect');
});
$('disconnect').onclick=()=>guarded('Đang ngắt kết nối…',()=>send('bridge-disconnect'));
$('diagnose').onclick=()=>guarded('Đang kiểm tra từng lớp…',async()=>{showLog=true;});
$('send-check').onclick=()=>guarded('Đang hỏi trạng thái gửi…',async()=>{if(report?.bridge?.sendJob)await send('bridge-send-status',{requestId:report.bridge.sendJob.requestId});});
$('logs').onclick=()=>{showLog=!showLog;render();};
$('copy').onclick=async()=>{try{await navigator.clipboard.writeText(formatLog());$('note').textContent='Đã sao chép log đã lọc.';}catch{$('note').textContent='Không sao chép được.';}};
$('studio').onclick=()=>send('open-studio').catch(e=>{$('note').textContent=e.message;});
$('settings').onclick=()=>chrome.runtime.openOptionsPage();
$('theme').onclick=()=>{const t=StickerTheme.cycle();$('note').textContent='Giao diện: '+({auto:'theo hệ thống',light:'sáng',dark:'tối'})[t];};
$('version').textContent='v'+chrome.runtime.getManifest().version;
refresh(true);
