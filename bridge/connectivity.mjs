// Trạng thái kết nối theo từng lớp. Mỗi lớp chỉ đổi khi có BẰNG CHỨNG riêng của lớp đó:
// "fullyReady" của meta-messenger.js chỉ nghĩa là (sự kiện ready của socket) + (sự kiện e2eeConnected),
// không phải bằng chứng hộp thư đã đồng bộ, route đúng hay gửi được. Với DLL cũ (MQTT, mautrix/meta c3dd3dd)
// sự kiện ready vẫn phát dù đồng bộ Lightspeed database 1 thất bại (SyncManager.EnsureSyncedSocket luôn trả nil).
// Với DLL mới sự kiện ready chỉ phát sau khi đồng bộ database 1 thành công (messagix.ConnectedEvent).

export const CODES={
  BRIDGE_READY:'BRIDGE_READY',
  META_LOGIN_OK:'META_LOGIN_OK',
  LIGHTSPEED_SYNC_PENDING:'LIGHTSPEED_SYNC_PENDING',
  LIGHTSPEED_SYNCED:'LIGHTSPEED_SYNCED',
  LIGHTSPEED_SYNC_TIMEOUT:'LIGHTSPEED_SYNC_TIMEOUT',
  LIGHTSPEED_SYNC_FAILED:'LIGHTSPEED_SYNC_FAILED',
  E2EE_CONNECTED:'E2EE_CONNECTED',
  NATIVE_INCOMPATIBLE:'NATIVE_INCOMPATIBLE',
  ROUTE_UNVERIFIED:'ROUTE_UNVERIFIED',
  SEND_CAPABILITY_UNVERIFIED:'SEND_CAPABILITY_UNVERIFIED',
  SEND_ACK_TIMEOUT:'SEND_ACK_TIMEOUT',
  SEND_UNKNOWN:'SEND_UNKNOWN',
  SEND_VERIFIED:'SEND_VERIFIED'
};

// Lỗi từ lớp native đến qua sự kiện 'error' (xem wrapper-dgw.patch: tiền tố do events.go đặt).
export function classifyNativeError(message=''){
  const text=String(message);
  const tagged=text.match(/^(LIGHTSPEED_SYNC_FAILED|META_SOCKET_TRANSIENT|META_SOCKET_PERMANENT):/);
  const timeout=/timeout waiting for (a )?(database sync )?response|timed out|deadline exceeded/i.test(text);
  if(tagged?.[1]==='LIGHTSPEED_SYNC_FAILED')return {kind:timeout?'sync-timeout':'sync-failed',fatal:false};
  // DLL cũ không gắn tiền tố nhưng vẫn ghi cụm này vào log/lỗi.
  if(/failed to (make lightspeed socket request|sync database through socket|ensure db 1 is synced)/i.test(text))return {kind:timeout?'sync-timeout':'sync-failed',fatal:false};
  if(tagged?.[1]==='META_SOCKET_TRANSIENT')return {kind:'socket-transient',fatal:false};
  if(tagged?.[1]==='META_SOCKET_PERMANENT')return {kind:'socket-permanent',fatal:true};
  return {kind:'other',fatal:true};
}

// DLL phải đúng bản đã khóa VÀ tự khai báo (MxBuildInfo) đủ khả năng báo lỗi đồng bộ. Checksum đúng không chứng minh
// tương thích với Meta hiện tại; kiểm tra này chỉ loại DLL không có cơ chế báo trạng thái đồng bộ thật.
export function evaluateBuild(info,lock){
  if(!info)return 'messagix.dll không có MxBuildInfo: đây là DLL cũ không báo được lỗi đồng bộ Lightspeed. Chạy: node scripts/native/ensure-native.mjs';
  if(typeof info.abi!=='number'||info.abi<(lock?.abi??2))return 'messagix.dll ABI '+info.abi+' thấp hơn bản yêu cầu '+(lock?.abi??2)+'.';
  if(info.lightspeedSyncEvent!==true)return 'messagix.dll không báo trạng thái đồng bộ Lightspeed.';
  const want=lock?.patched?.metaCommit;
  if(want&&info.metaCommit!==want)return 'messagix.dll dựng từ mautrix/meta '+String(info.metaCommit).slice(0,10)+', bản khóa là '+want.slice(0,10)+'.';
  return null;
}

const layer=(state,code,text)=>({state,code,text});

export class Connectivity{
  constructor(){this.reset();}
  reset(){
    this.nativeProblem=null;
    this.login=false;
    this.lightspeed='idle'; // idle|pending|synced|timeout|failed
    this.lightspeedDetail=null;this.lightspeedAttempts=0;this.syncedAt=null;
    this.socketSeen=false;  // có bằng chứng socket Meta đã mở (đồng bộ chỉ chạy sau khi socket mở)
    this.e2ee='idle';       // idle|pending|connected
    this.active=false;
  }
  begin(){this.reset();this.active=true;this.lightspeed='pending';this.e2ee='pending';}
  setNativeProblem(reason){this.nativeProblem=reason||null;}
  loginOk(){this.login=true;}
  lightspeedSynced(now=Date.now()){this.lightspeed='synced';this.lightspeedDetail=null;this.lightspeedAttempts=0;this.syncedAt=now;this.socketSeen=true;}
  nativeError(message,attempt=0){
    const c=classifyNativeError(message);
    if(c.kind==='sync-timeout'||c.kind==='sync-failed'){this.lightspeed=c.kind==='sync-timeout'?'timeout':'failed';this.lightspeedDetail=String(message).slice(0,300);this.lightspeedAttempts++;this.socketSeen=true;this.syncedAt=null;}
    else if(c.kind==='socket-transient'){this.lightspeed='pending';this.lightspeedDetail=String(message).slice(0,300);this.syncedAt=null;}
    return c;
  }
  e2eeConnected(){this.e2ee='connected';}
  e2eeDown(){this.e2ee='pending';}
  get sendAllowed(){return this.active&&!this.nativeProblem&&this.login&&this.lightspeed==='synced'&&this.e2ee==='connected';}
  get blockedBy(){
    if(!this.active)return 'NOT_CONNECTED';
    if(this.nativeProblem)return CODES.NATIVE_INCOMPATIBLE;
    if(this.lightspeed==='timeout')return CODES.LIGHTSPEED_SYNC_TIMEOUT;
    if(this.lightspeed==='failed')return CODES.LIGHTSPEED_SYNC_FAILED;
    if(this.lightspeed!=='synced')return CODES.LIGHTSPEED_SYNC_PENDING;
    if(this.e2ee!=='connected')return 'E2EE_PENDING';
    return null;
  }
  // verifiedSend: đã có ít nhất một lần gửi được NGƯỜI DÙNG xác nhận là người nhận thấy sticker (job.stage==='verified').
  snapshot({verifiedSend=false,route=null}={}){
    const L={bridge:layer('ok',CODES.BRIDGE_READY,'Cầu nối cục bộ đang chạy.')};
    if(this.nativeProblem)L.native=layer('failed',CODES.NATIVE_INCOMPATIBLE,this.nativeProblem);
    L.meta=!this.active?layer('idle','IDLE','Chưa kết nối.'):this.login?layer('ok',CODES.META_LOGIN_OK,'Đã đăng nhập Meta'+(this.socketSeen?' và mở được socket.':'; chưa có bằng chứng socket.')):layer('pending','META_CONNECTING','Đang đăng nhập Meta…');
    L.lightspeed=({
      idle:layer('idle','IDLE','Chưa đồng bộ.'),
      pending:layer('pending',CODES.LIGHTSPEED_SYNC_PENDING,'Đang đồng bộ hộp thư Lightspeed (database 1)…'),
      synced:layer('ok',CODES.LIGHTSPEED_SYNCED,'Hộp thư đã đồng bộ qua socket (Lightspeed database 1).'),
      timeout:layer('failed',CODES.LIGHTSPEED_SYNC_TIMEOUT,'Đồng bộ Lightspeed database 1 hết thời gian chờ (lần '+this.lightspeedAttempts+'). Hộp thư chưa được xác minh.'),
      failed:layer('failed',CODES.LIGHTSPEED_SYNC_FAILED,'Đồng bộ Lightspeed database 1 thất bại (lần '+this.lightspeedAttempts+').')
    })[this.lightspeed];
    L.e2ee=this.e2ee==='connected'?layer('ok',CODES.E2EE_CONNECTED,'Socket E2EE đã kết nối.'):layer(this.active?'pending':'idle',this.active?'E2EE_PENDING':'IDLE',this.active?'Đang kết nối E2EE…':'Chưa kết nối.');
    L.route=route===true?layer('ok','ROUTE_VERIFIED','Người nhận đã thấy trong cuộc trò chuyện E2EE.'):layer('unverified',CODES.ROUTE_UNVERIFIED,'Route người nhận chưa được xác minh bằng cuộc trò chuyện E2EE thật.');
    L.send=this.sendAllowed?(verifiedSend?layer('ok',CODES.SEND_VERIFIED,'Đã có lần gửi được người dùng xác nhận.'):layer('unverified',CODES.SEND_CAPABILITY_UNVERIFIED,'Điều kiện gửi đã đủ nhưng chưa có lần gửi thật nào được xác nhận.')):layer('blocked',this.blockedBy,'Chưa được phép gửi: '+this.blockedBy+'.');
    return {sendAllowed:this.sendAllowed,blockedBy:this.blockedBy,lightspeed:this.lightspeed,lightspeedDetail:this.lightspeedDetail,syncedAt:this.syncedAt,layers:L};
  }
}

// Trạng thái giao hàng tách riêng khỏi "có thể gửi": chỉ 'verified' (người dùng báo đã thấy) là bằng chứng sticker đến nơi.
export function deliveryCode(job){
  if(!job)return null;
  if(job.stage==='verified')return CODES.SEND_VERIFIED;
  if(job.stage==='unknown')return job.code==='SEND_ACK_TIMEOUT'?CODES.SEND_ACK_TIMEOUT:CODES.SEND_UNKNOWN;
  return null;
}
