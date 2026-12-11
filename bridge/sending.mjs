import {createHash,randomBytes} from 'node:crypto';
// Chống gửi trùng: cùng requestId, hoặc cùng người nhận + cùng ảnh trong cửa sổ ngắn, bị chặn.
export class SendGuard{
  constructor({windowMs=8000,now=()=>Date.now()}={}){this.windowMs=windowMs;this.now=now;this.requests=new Map();this.recent=new Map();this.inFlight=false;}
  static fingerprint(chatJid,data){return createHash('sha256').update(chatJid).update('\0').update(data).digest('hex');}
  prune(){const t=this.now();for(const [k,v] of this.recent)if(t-v>this.windowMs)this.recent.delete(k);for(const [k,v] of this.requests)if(t-v>10*60_000)this.requests.delete(k);}
  // Trả về null nếu được gửi, ngược lại là thông báo lỗi tiếng Việt. Gọi release() sau khi xong.
  begin(requestId,fingerprint){
    this.prune();
    if(this.inFlight)return 'Đang gửi một sticker khác, hãy đợi kết quả.';
    if(typeof requestId==='string'&&requestId){
      if(!/^[A-Za-z0-9-]{8,64}$/.test(requestId))return 'Mã yêu cầu không hợp lệ.';
      if(this.requests.has(requestId))return 'Yêu cầu này đã được xử lý; không gửi lại để tránh trùng.';
    }
    if(this.recent.has(fingerprint))return 'Sticker này vừa được gửi cho cùng người nhận. Chờ vài giây nếu thật sự muốn gửi lại.';
    this.inFlight=true;
    if(requestId)this.requests.set(requestId,this.now());
    this.recent.set(fingerprint,this.now());
    return null;
  }
  release(){this.inFlight=false;}
  // Nếu gửi lỗi hoàn toàn trước khi lên mạng, cho phép thử lại ngay (không áp dụng cho lỗi chưa rõ).
  forget(requestId,fingerprint){this.requests.delete(requestId);this.recent.delete(fingerprint);}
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
}
