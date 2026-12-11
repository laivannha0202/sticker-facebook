import {createHash,randomBytes} from 'node:crypto';
import {readFileSync,writeFileSync,renameSync,openSync,fsyncSync,closeSync,unlinkSync} from 'node:fs';

// delivery state (stage): 'submitted' = native báo đã gửi lệnh lên Meta (CHƯA phải đã giao);
// 'unknown' = có thể đã gửi; 'failed' = chắc chắn chưa gửi hoặc bị từ chối; 'verified' = người dùng thấy sticker.
// execution (tách riêng khỏi stage): 'running' = lời gọi native còn chạy (khóa gửi giữ nguyên dù stage đã 'unknown'),
// 'settled' = native đã trả về, 'lost' = bridge khởi động lại khi đang chạy (không biết native có chạy tiếp hay không).
export const SEND_STAGES=['preparing','pending','sending','submitted','failed','unknown','verified'];
const ACTIVE=new Set(['preparing','pending','sending']);
const LEGACY_ACK_TIMEOUT=/timed out waiting for message send response/i;
const MESSAGES={
  NATIVE_NO_RESPONSE:'Thư viện native chưa trả kết quả trong thời gian chờ. Sticker có thể đã được gửi hoặc chưa. Mở cuộc trò chuyện để kiểm tra trước khi gửi lại.',
  BRIDGE_RESTARTED:'Cầu nối đã khởi động lại giữa lúc đang gửi nên không biết kết quả. Mở cuộc trò chuyện để kiểm tra trước khi gửi lại.',
  USER_REPORTED_NOT_SENT:'Bạn đã xác nhận sticker không xuất hiện trong cuộc trò chuyện.'
};
export const fingerprintOf=(chatJid,data)=>createHash('sha256').update(chatJid).update('\0').update(data).digest('hex');
export const newRequestId=()=>randomBytes(16).toString('hex');
// Ghi bền vững: ghi file tạm, fsync, rồi đổi tên nguyên tử. Ném lỗi nếu không ghi được.
export function writeFileAtomic(file,text){
  const tmp=file+'.'+process.pid+'.tmp';
  try{
    writeFileSync(tmp,text);
    const fd=openSync(tmp,'r+');try{fsyncSync(fd);}finally{closeSync(fd);}
    renameSync(tmp,file);
  }catch(error){try{unlinkSync(tmp);}catch{}throw error;}
}

// Quản lý các lần gửi: mỗi lần là một job có requestId, tra cứu được sau khi HTTP đã hết hạn.
// Không bao giờ tự gửi lại. Khóa chống trùng: (1) một lời gọi native tại một thời điểm; (2) job 'unknown'
// giữ khóa (cùng người + cùng ảnh) cho tới khi người dùng xác nhận kết quả.
export class SendJobs{
  constructor({file=null,now=()=>Date.now(),nativeTimeoutMs=90_000,duplicateWindowMs=8000,log=()=>{},classify=null}={}){
    Object.assign(this,{file,now,nativeTimeoutMs,duplicateWindowMs,log,classify});
    this.jobs=new Map();this.timers=new Map();this.loadError=null;
    if(file){
      let raw=null;
      try{raw=readFileSync(file,'utf8');}catch(error){if(error.code!=='ENOENT')this.loadError=error.message;}
      if(raw!==null){
        try{
          for(const j of JSON.parse(raw)){
            if(ACTIVE.has(j.stage)||j.execution==='running'){Object.assign(j,{stage:'unknown',execution:'lost',code:'BRIDGE_RESTARTED',message:MESSAGES.BRIDGE_RESTARTED,updatedAt:this.now()});}
            // Bản ≤0.9.2 ghi 'failed' cho timeout chờ ack của Meta. Timeout đó xảy ra SAU khi khung mã hóa đã gửi, nên không chứng minh chưa gửi.
            else if(j.stage==='failed'&&LEGACY_ACK_TIMEOUT.test(j.message||'')&&j.observation!=='not-seen'&&j.outcome!=='not-sent'&&j.outcome!=='rejected'){Object.assign(j,{stage:'unknown',execution:j.execution||'settled',code:'SEND_ACK_TIMEOUT',outcome:'maybe-sent',message:'Meta không phản hồi xác nhận gửi kịp thời (bản ghi cũ đã được phân loại lại: không có bằng chứng chưa gửi).',hint:'Mở cuộc trò chuyện (trình duyệt và điện thoại) để kiểm tra rồi xác nhận kết quả; đừng gửi lại trước đó.',reclassified:true});}
            this.jobs.set(j.requestId,j);
          }
        }catch(error){this.loadError='send-jobs.json hỏng: '+error.message;}
      }
    }
  }
  // Trả true nếu đã ghi được.
  persist(){
    if(!this.file)return true;
    // Không bao giờ bỏ job unknown/đang chạy khi dọn lịch sử.
    const all=[...this.jobs.values()],pinned=j=>j.stage==='unknown'||j.execution==='running'||j.execution==='lost';
    const recent=new Set(all.filter(j=>!pinned(j)).slice(-200));
    try{writeFileAtomic(this.file,JSON.stringify(all.filter(j=>pinned(j)||recent.has(j))));this.persistError=null;return true;}
    catch(error){this.persistError=error.message;this.log({requestId:'persist-error',createdAt:0,updatedAt:0,code:'PERSIST_FAILED'},'persist-failed');return false;}
  }
  mark(job,stage,extra={}){
    const t=this.now();
    job.stage=stage;job.updatedAt=t;Object.assign(job,extra);
    (job.history||(job.history=[])).push({stage,ms:t-job.createdAt});
    this.log(job,stage);this.persist();
  }
  get(id){const j=this.jobs.get(id);return j?this.snapshot(j):null;}
  snapshot(j){
    const {fingerprint,history,...rest}=j;
    return {...rest,timings:{totalMs:j.updatedAt-j.createdAt,stages:history||[]}};
  }
  latest(){let last=null;for(const j of this.jobs.values())last=j;return last?this.snapshot(last):null;}
  // Có ít nhất một lần gửi do NGƯỜI DÙNG xác nhận là đã thấy sticker (bằng chứng duy nhất cho khả năng gửi thật).
  hasVerified(accountId=null){for(const j of this.jobs.values())if(j.stage==='verified'&&(!accountId||j.accountId===accountId))return true;return false;}
  // Chờ tối đa ms cho job rời trạng thái đang chạy (không gửi lại, chỉ quan sát).
  async settle(id,ms){
    const end=this.now()+ms;
    while(this.jobs.get(id)&&ACTIVE.has(this.jobs.get(id).stage)&&this.now()<end)await new Promise(r=>setTimeout(r,25));
    return this.get(id);
  }
  // Job có lời gọi native còn chạy (kể cả khi stage đã là 'unknown').
  active(){return [...this.jobs.values()].find(j=>j.execution==='running')||null;}
  // Chờ mọi lời gọi native kết thúc (dùng trước khi đóng client). Trả true nếu đã rảnh.
  async idle(ms){
    const end=Date.now()+ms;
    while(this.active()&&Date.now()<end)await new Promise(r=>setTimeout(r,25));
    return !this.active();
  }
  // Trả {job} nếu đã chạy, {rejected:{status,code,error,job?}} nếu bị chặn.
  start({requestId,fingerprint,recipientId,accountId,generation,send}){
    this.prune();
    if(requestId!==undefined&&!/^[A-Za-z0-9-]{8,64}$/.test(String(requestId)))return {rejected:{status:400,code:'BAD_REQUEST_ID',error:'Mã yêu cầu không hợp lệ.'}};
    const id=requestId||newRequestId(),existing=this.jobs.get(id);
    if(existing){
      // Cùng requestId nhưng khác tài khoản/người nhận/nội dung: từ chối. Cùng nội dung: trả trạng thái hiện có, không gửi lại.
      if(existing.fingerprint!==fingerprint||(existing.recipientId||null)!==(recipientId||null)||(existing.accountId||null)!==(accountId||null))
        return {rejected:{status:409,code:'REQUEST_ID_CONFLICT',error:'Mã yêu cầu này đã dùng cho tài khoản, người nhận hoặc nội dung khác.'}};
      return {job:this.snapshot(existing),duplicate:true};
    }
    const busy=this.active();
    if(busy)return {rejected:{status:409,code:'SEND_BUSY',error:'Một lời gọi gửi native vẫn đang chạy (mã '+String(busy.requestId).slice(0,8)+'). Đợi kết quả, không gửi thêm.',job:this.snapshot(busy)}};
    const t=this.now();
    for(const j of this.jobs.values()){
      if(j.fingerprint!==fingerprint)continue;
      if(j.stage==='unknown')return {rejected:{status:409,code:'PRIOR_SEND_UNKNOWN',error:'Lần gửi trước sticker này cho cùng người nhận chưa rõ kết quả. Mở cuộc trò chuyện kiểm tra, rồi xác nhận kết quả trước khi gửi lại.',job:this.snapshot(j)}};
      if(j.code!=='USER_REPORTED_NOT_SENT'&&t-j.updatedAt<this.duplicateWindowMs&&(j.stage==='submitted'||j.stage==='failed'||j.stage==='verified'))return {rejected:{status:409,code:'DUPLICATE_RECENT',error:'Sticker này vừa được gửi cho cùng người nhận. Chờ vài giây nếu thật sự muốn gửi lại.',job:this.snapshot(j)}};
    }
    const job={requestId:id,stage:'preparing',execution:'running',nativeSettled:false,observation:'none',fingerprint,recipientId:recipientId||null,accountId:accountId||null,generation:generation??null,createdAt:t,updatedAt:t,history:[{stage:'preparing',ms:0}]};
    this.jobs.set(id,job);
    // Phải lưu được trạng thái chống trùng TRƯỚC khi gọi native; nếu không, không gửi.
    if(!this.persist()){
      this.jobs.delete(id);
      return {rejected:{status:500,code:'PERSIST_FAILED',error:'Không ghi được kho trạng thái gửi ('+this.persistError+'). Chưa gửi gì để tránh gửi trùng không kiểm soát được.'}};
    }
    this.mark(job,'pending');
    this.run(job,send);
    return {job:this.snapshot(job)};
  }
  run(job,send){
    this.mark(job,'sending');
    const timer=setTimeout(()=>{
      this.timers.delete(job.requestId);
      // Native vẫn có thể đang chạy: KHÔNG coi là thất bại, KHÔNG nhả khóa (execution vẫn 'running'); chỉ đánh dấu chưa xác định.
      if(job.stage==='sending')this.mark(job,'unknown',{code:'NATIVE_NO_RESPONSE',message:MESSAGES.NATIVE_NO_RESPONSE});
    },this.nativeTimeoutMs);
    timer.unref?.();this.timers.set(job.requestId,timer);
    const done=()=>{clearTimeout(timer);this.timers.delete(job.requestId);job.execution='settled';job.nativeSettled=true;};
    Promise.resolve().then(send).then(result=>{
      done();
      // Người dùng đã tự kết luận: callback muộn chỉ được ghi nhận, không đổi kết luận của họ.
      if(job.stage==='verified'||job.observation==='not-seen'){this.mark(job,job.stage,{lateNativeResult:'submitted'});return;}
      this.mark(job,'submitted',{messageId:result?.messageId?String(result.messageId):null,code:null,message:null,hint:null,outcome:'native-submitted',late:job.stage==='unknown'||undefined});
    },error=>{
      done();
      if(job.stage==='verified'||job.observation==='not-seen'){this.mark(job,job.stage,{lateNativeResult:'error'});return;}
      const info=this.classify?this.classify(error):{code:'SEND_NATIVE_ERROR',message:'Thư viện native báo gửi thất bại.',outcome:'unknown'};
      // Chỉ 'failed' khi có bằng chứng chắc chắn chưa gửi/bị từ chối; còn lại là 'unknown' (giữ khóa chống trùng).
      const definite=info.outcome==='not-sent'||info.outcome==='rejected';
      this.mark(job,definite?'failed':'unknown',{code:info.code,message:info.message,hint:info.hint,outcome:info.outcome||'unknown'});
    });
  }
  // Người dùng tự kiểm tra cuộc trò chuyện rồi báo kết quả cho lần gửi chưa rõ hoặc đã submitted.
  resolve(requestId,outcome){
    const job=this.jobs.get(requestId);
    if(!job)return {status:404,error:'Không thấy lần gửi này.'};
    if(!['unknown','submitted'].includes(job.stage))return {status:409,error:'Lần gửi này không ở trạng thái cần xác nhận.'};
    if(outcome==='seen')this.mark(job,'verified',{code:null,message:null,observation:'seen'});
    else if(outcome==='not-seen')this.mark(job,'failed',{code:'USER_REPORTED_NOT_SENT',message:MESSAGES.USER_REPORTED_NOT_SENT,observation:'not-seen'});
    else return {status:400,error:'Kết quả không hợp lệ.'};
    return {job:this.snapshot(job)};
  }
  prune(){const cutoff=this.now()-24*3600_000;for(const [id,j] of this.jobs)if(!ACTIVE.has(j.stage)&&j.stage!=='unknown'&&j.execution!=='running'&&j.updatedAt<cutoff)this.jobs.delete(id);}
}
// Mã xác nhận dùng một lần gắn với đúng tài khoản + người nhận + ảnh đã hiển thị cho người dùng.
export class ConfirmStore{
  constructor({ttlMs=120_000,now=()=>Date.now()}={}){this.ttlMs=ttlMs;this.now=now;this.items=new Map();}
  create(payload){
    const t=this.now();for(const [k,v] of this.items)if(v.expiresAt<=t)this.items.delete(k);
    const token=randomBytes(16).toString('hex');
    this.items.set(token,{payload,expiresAt:t+this.ttlMs});
    return {token,expiresAt:t+this.ttlMs};
  }
  take(token){
    const item=this.items.get(token);this.items.delete(token);
    if(!item||item.expiresAt<=this.now())return null;
    return item.payload;
  }
  // Đổi tài khoản: mọi xác nhận cũ mất hiệu lực.
  clear(){this.items.clear();}
}
