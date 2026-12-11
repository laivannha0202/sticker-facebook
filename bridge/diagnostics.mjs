// Chẩn đoán kết nối Meta: mã lỗi, giai đoạn và nội dung kỹ thuật đã loại bỏ dữ liệu nhạy cảm.
// Không bao giờ nhận cookie/token/khóa/nội dung tin nhắn: chỉ nhận thông điệp lỗi, rồi lọc thêm một lớp.
import {createHash} from 'node:crypto';
import {readFileSync,existsSync,statSync} from 'node:fs';

export const STAGES={
  preflight:'Kiểm tra trước (Node/native)',
  'client-init':'Khởi tạo client native',
  login:'Đăng nhập Meta (HTTP)',
  socket:'Kết nối socket Meta',
  e2ee:'Kết nối E2EE',
  send:'Gửi sticker (native E2EE)',
  runtime:'Đang chạy',
  timeout:'Hết thời gian chờ'
};

// Cặp tên=giá trị nhạy cảm, token dài, URL kèm query, email, số dài (ID/số điện thoại).
const PATTERNS=[
  [/\b(c_user|xs|datr|fr|sb|fb_dtsg|lsd|jazoest|access_token|token|cookie|authorization)\b["']?\s*[:=]\s*["']?[^\s"',;&}]+/gi,'$1=[ẩn]'],
  [/\bBearer\s+[A-Za-z0-9._~+\/=-]+/gi,'Bearer [ẩn]'],
  [/(https?:\/\/[^\s"'?#]+)\?[^\s"']*/gi,'$1?[ẩn]'],
  [/[\w.+-]+@[\w-]+(\.[\w-]+)+/g,'[email]'],
  [/\b[\w-]{10,}\.[\w-]{10,}\.[\w-]{10,}\b/g,'[token]'],
  [/[A-Za-z0-9+=_%-]{28,}/g,'[token]'],
  [/\d{9,}/g,'[số]']
];
export function sanitize(value,secrets=[],max=300){
  let text=value instanceof Error?value.message:String(value??'');
  for(const secret of secrets)if(typeof secret==='string'&&secret.length>=4)text=text.split(secret).join('[ẩn]');
  for(const [pattern,replacement] of PATTERNS)text=text.replace(pattern,replacement);
  text=text.replace(/\s+/g,' ').trim();
  return text.length>max?text.slice(0,max)+'…':text;
}

// Phân loại theo giai đoạn + nội dung (thư viện chỉ trả Error(message), không có mã).
export function classify(stage,message=''){
  const m=message.toLowerCase();
  const has=re=>re.test(m);
  if(has(/checkpoint|confirm your identity|verify|xác minh|two.?factor|2fa|security check|login_approval|suspended|disabled/))return {code:'META_CHECKPOINT',hint:'Meta yêu cầu xác minh. Mở facebook.com, hoàn tất xác minh thủ công rồi thử lại. Không có cách vượt qua bước này.'};
  if(has(/icdc/)&&has(/\b404\b/))return {code:'E2EE_ICDC_ENDPOINT_REMOVED',hint:'Meta đã gỡ endpoint fb_icdc_fetch (03/12/2026); messagix.dll bản 1.1.3 đã lỗi thời. Cần messagix.dll đã vá (xem README, mục Thư viện native).'};
  if(has(/native library not found|cannot open shared object|loadlibrary|dlopen|%1 is not a valid|invalid elf/))return {code:'NATIVE_LOAD_FAILED',hint:'Không nạp được messagix.dll. Cài lại thư viện native.'};
  if(has(/not connected|handle/)&&stage!=='login')return {code:'NATIVE_HANDLE_LOST',hint:'Client native đã đóng. Kết nối lại.'};
  if(has(/\b5\d\d\b|bad gateway|service unavailable|internal server error/))return {code:'META_HTTP_5XX',hint:'Máy chủ Meta (hoặc yêu cầu của thư viện) trả lỗi 5xx — xem issue yumi-team/meta-messenger.js#11. Thử lại sau; nếu lặp lại, thư viện native có thể lỗi thời so với Meta.'};
  if(has(/\b(401|403)\b|unauthori[sz]ed|forbidden|invalid session|session.*(expired|invalid)|not logged in|login required|c_user|\bxs\b|cookie/))return {code:'META_SESSION_REJECTED',hint:'Meta không chấp nhận phiên đăng nhập. Đăng nhập lại facebook.com trong Edge rồi thử lại.'};
  if(has(/timeout|timed out|deadline exceeded/))return {code:stage==='e2ee'?'E2EE_TIMEOUT':'META_TIMEOUT',hint:'Quá thời gian chờ phản hồi. Kiểm tra mạng/tường lửa/VPN rồi thử lại.'};
  if(has(/dial|no such host|connection refused|connection reset|eof|tls|certificate|network|econn|proxy|unreachable/))return {code:'NETWORK_ERROR',hint:'Lỗi mạng tới Meta. Kiểm tra kết nối, proxy, VPN, phần mềm diệt virus.'};
  if(stage==='send'){
    if(has(/upload|media|attachment|cdn/))return {code:'SEND_UPLOAD_FAILED',hint:'Tải ảnh sticker lên Meta thất bại. Chưa có tin nhắn nào được gửi; kiểm tra mạng rồi kiểm tra chat trước khi thử lại.'};
    if(has(/jid|participant|not (a )?(member|found)|unsupported|not supported|invalid chat|recipient|forbidden|blocked/))return {code:'SEND_REJECTED',hint:'Meta/thư viện từ chối gửi tới người nhận này (route không hợp lệ hoặc không được hỗ trợ).'};
  }
  if(stage==='e2ee'||has(/e2ee|signal|prekey|device|noise|websocket.*(whatsapp|e2ee)|chatd|icdc|identity key/))return {code:'E2EE_CONNECT_FAILED',hint:'Kết nối E2EE thất bại. Nếu đã khôi phục thiết bị cũ, thử "Đặt lại thiết bị E2EE" (xóa bridge/private/device.db; Messenger sẽ coi đây là thiết bị mới).'};
  if(stage==='login')return {code:'META_LOGIN_FAILED',hint:'Đăng nhập Meta qua thư viện native thất bại.'};
  if(stage==='client-init')return {code:'NATIVE_CLIENT_INIT_FAILED',hint:'Không tạo được client native.'};
  if(stage==='send')return {code:'SEND_NATIVE_ERROR',hint:'Thư viện native báo lỗi khi gửi sticker. Kiểm tra chat trước khi thử lại.'};
  if(stage==='socket')return {code:'META_SOCKET_ERROR',hint:'Socket Meta báo lỗi trước khi sẵn sàng.'};
  return {code:'UNKNOWN',hint:'Lỗi chưa phân loại. Xem log đã lọc.'};
}

export function describeFailure(stage,error,secrets=[]){
  const message=sanitize(error,secrets);
  const {code,hint}=classify(stage,message);
  return {code,stage,stageLabel:STAGES[stage]||stage,message,hint,at:new Date().toISOString()};
}

// Nhật ký vòng nhỏ trong bộ nhớ, đã lọc. Không ghi file.
export class DiagnosticLog{
  constructor(limit=200){this.limit=limit;this.entries=[];}
  add(level,event,detail='',secrets=[]){
    this.entries.push({at:new Date().toISOString(),level,event:String(event).slice(0,40),detail:sanitize(detail,secrets,200)});
    if(this.entries.length>this.limit)this.entries.shift();
  }
  list(){return this.entries.slice();}
}

// Kiểm tra môi trường: Node, thư viện, DLL (băm SHA-256 để so với bản phát hành), device.db (chỉ kích thước).
export function environmentReport({libDir,devicePath}){
  const report={node:process.version,platform:process.platform+'/'+process.arch,library:null,native:null,device:null};
  try{report.library=JSON.parse(readFileSync(libDir+'/package.json','utf8')).version;}catch{report.library=null;}
  const dll=libDir+'/build/'+(process.platform==='win32'?'messagix.dll':process.platform==='darwin'?'messagix.dylib':'messagix.so');
  if(existsSync(dll)){
    const data=readFileSync(dll);
    report.native={file:dll.split(/[\\/]/).pop(),bytes:data.length,sha256:createHash('sha256').update(data).digest('hex').slice(0,16)};
  }
  if(devicePath&&existsSync(devicePath))report.device={bytes:statSync(devicePath).size};
  return report;
}
