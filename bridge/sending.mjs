import {createHash,randomBytes} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';

// Trạng thái một lần gửi. 'submitted' = thư viện native báo đã gửi lệnh lên Meta (CHƯA phải đã giao);
// 'verified' chỉ đặt khi người dùng tự xác nhận đã thấy sticker trong cuộc trò chuyện.
export const SEND_STAGES=['preparing','pending','sending','submitted','failed','unknown','verified'];
const ACTIVE=new Set(['preparing','pending','sending']);
const MESSAGES={
  NATIVE_NO_RESPONSE:'Thư viện native chưa trả kết quả trong thời gian chờ. Sticker có thể đã được gửi hoặc chưa. Mở cuộc trò chuyện để kiểm tra trước khi gửi lại.',
  BRIDGE_RESTARTED:'Cầu nối đã khởi động lại giữa lúc đang gửi nên không biết kết quả. Mở cuộc trò chuyện để kiểm tra trước khi gửi lại.',
  USER_REPORTED_NOT_SENT:'Bạn đã xác nhận sticker không xuất hiện trong cuộc trò chuyện.'
};
export const fingerprintOf=(chatJid,data)=>createHash('sha256').update(chatJid).update('\0').update(data).digest('hex');
export const newRequestId=()=>randomBytes(16).toString('hex');

// Quản lý các lần gửi: mỗi lần là một job có requestId, tra cứu được sau khi HTTP đã hết hạn.
// Không bao giờ tự gửi lại. Một job 'unknown' giữ khóa chống trùng (cùng người + cùng ảnh) cho tới khi người dùng xác nhận kết quả.
export class SendJobs{
  constructor({file=null,now=()=>Date.now(),nativeTimeoutMs=90_000,duplicateWindowMs=8000,log=()=>{},classify=null}={}){
    Object.assign(this,{file,now,nativeTimeoutMs,duplicateWindowMs,log,classify});
    this.jobs=new Map();this.timers=new Map();
    if(file){
      try{
        for(const j of JSON.parse(readFileSync(file,'utf8'))){
          if(ACTIVE.has(j.stage)){Object.assign(j,{stage:'unknown',code:'BRIDGE_RESTARTED',message:MESSAGES.BRIDGE_RESTARTED,updatedAt:this.now()});}
          this.jobs.set(j.requestId,j);
        }
      }catch{}
    }
  }
  persist(){
    if(!this.file)return;
    const keep=[...this.jobs.values()].slice(-200);
    try{writeFileSync(this.file,JSON.stringify(keep));}catch{}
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
  // Chờ tối đa ms cho job rời trạng thái đang chạy (không gửi lại, chỉ quan sát).
  async settle(id,ms){
    const end=this.now()+ms;
    while(this.jobs.get(id)&&ACTIVE.has(this.jobs.get(id).stage)&&this.now()<end)await new Promise(r=>setTimeout(r,25));
    return this.get(id);
  }
  active(){return [...this.jobs.values()].find(j=>ACTIVE.has(j.stage))||null;}
  // Trả {job} nếu đã chạy, {rejected:{status,code,error,job?}} nếu bị chặn.
  start({requestId,fingerprint,recipientId,send}){
    this.prune();
    if(requestId!==undefined&&!/^[A-Za-z0-9-]{8,64}$/.test(String(requestId)))return {rejected:{status:400,code:'BAD_REQUEST_ID',error:'Mã yêu cầu không hợp lệ.'}};
    const id=requestId||newRequestId(),existing=this.jobs.get(id);
    // Cùng requestId: trả lại trạng thái hiện có, tuyệt đối không gửi lần nữa.
    if(existing)return {job:this.snapshot(existing),duplicate:true};
    const busy=this.active();
    if(busy)return {rejected:{status:409,code:'SEND_BUSY',error:'Đang gửi một sticker khác, hãy đợi kết quả.',job:this.snapshot(busy)}};
    const t=this.now();
    for(const j of this.jobs.values()){
      if(j.fingerprint!==fingerprint)continue;
      if(j.stage==='unknown')return {rejected:{status:409,code:'PRIOR_SEND_UNKNOWN',error:'Lần gửi trước sticker này cho cùng người nhận chưa rõ kết quả. Mở cuộc trò chuyện kiểm tra, rồi xác nhận kết quả trước khi gửi lại.',job:this.snapshot(j)}};
      if(j.code!=='USER_REPORTED_NOT_SENT'&&t-j.updatedAt<this.duplicateWindowMs&&(j.stage==='submitted'||j.stage==='failed'||j.stage==='verified'))return {rejected:{status:409,code:'DUPLICATE_RECENT',error:'Sticker này vừa được gửi cho cùng người nhận. Chờ vài giây nếu thật sự muốn gửi lại.',job:this.snapshot(j)}};
    }
    const job={requestId:id,stage:'preparing',fingerprint,recipientId:recipientId||null,createdAt:t,updatedAt:t,history:[{stage:'preparing',ms:0}]};
    this.jobs.set(id,job);
    this.mark(job,'pending');
    this.run(job,send);
    return {job:this.snapshot(job)};
  }
  run(job,send){
    this.mark(job,'sending');
    const timer=setTimeout(()=>{
      this.timers.delete(job.requestId);
      // Native vẫn có thể đang chạy: KHÔNG coi là thất bại, KHÔNG nhả khóa chống trùng; chỉ đánh dấu chưa xác định.
      if(job.stage==='sending')this.mark(job,'unknown',{code:'NATIVE_NO_RESPONSE',message:MESSAGES.NATIVE_NO_RESPONSE});
    },this.nativeTimeoutMs);
    timer.unref?.();this.timers.set(job.requestId,timer);
    const done=()=>{clearTimeout(timer);this.timers.delete(job.requestId);};
    Promise.resolve().then(send).then(result=>{
      done();
      if(job.stage==='verified')return;
      this.mark(job,'submitted',{messageId:result?.messageId?String(result.messageId):null,code:null,message:null,late:job.stage==='unknown'||undefined});
    },error=>{
      done();
      if(job.stage==='verified')return;
      const info=this.classify?this.classify(error):{code:"SEND_NATIVE_ERROR",message:"Thư viện native báo gửi thất bại."};
      // 'failed' do native báo rõ; lỗi mạng sau khi Meta đã nhận vẫn có thể xảy ra nên khóa requestId được giữ.
      this.mark(job,'failed',{code:info.code,message:info.message,hint:info.hint});
    });
  }
  // Người dùng tự kiểm tra cuộc trò chuyện rồi báo kết quả cho lần gửi chưa rõ hoặc đã submitted.
  resolve(requestId,outcome){
    const job=this.jobs.get(requestId);
    if(!job)return {status:404,error:'Không thấy lần gửi này.'};
    if(!['unknown','submitted'].includes(job.stage))return {status:409,error:'Lần gửi này không ở trạng thái cần xác nhận.'};
    if(outcome==='seen')this.mark(job,'verified',{code:null,message:null});
    else if(outcome==='not-seen')this.mark(job,'failed',{code:'USER_REPORTED_NOT_SENT',message:MESSAGES.USER_REPORTED_NOT_SENT});
    else return {status:400,error:'Kết quả không hợp lệ.'};
    return {job:this.snapshot(job)};
  }
  prune(){const cutoff=this.now()-24*3600_000;for(const [id,j] of this.jobs)if(!ACTIVE.has(j.stage)&&j.stage!=='unknown'&&j.updatedAt<cutoff)this.jobs.delete(id);}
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
