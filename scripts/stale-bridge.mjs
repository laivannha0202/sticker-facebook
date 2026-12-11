// start.bat gọi khi cổng 17839 đã bị chiếm.
// Thoát 0: cầu nối ĐÚNG phiên bản của thư mục này đang chạy; 2: đã dừng cầu nối cũ của thư mục này;
// 1: không xử lý được (cổng thuộc chương trình khác, cầu nối khác thư mục, hoặc đang gửi dở). Không bao giờ dừng tiến trình không chắc chắn.
// Chỉ đọc /status, không in khóa ghép cặp.
import {readFileSync,realpathSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const expected=JSON.parse(readFileSync(join(root,'package.json'),'utf8')).version;
let key='';try{key=readFileSync(join(root,'bridge','private','pairing-key'),'utf8').trim();}catch{}
const norm=p=>{try{return realpathSync(p).toLowerCase();}catch{return resolve(p).toLowerCase();}};
const fail=m=>{console.error('[LOI] '+m);process.exit(1);};
const call=async(path,method='GET')=>{const r=await fetch('http://127.0.0.1:17839'+path,{method,headers:{Authorization:'Bearer '+key},signal:AbortSignal.timeout(5000)});return {status:r.status,data:await r.json()};};
let status=null;
try{const r=await call('/status');if(r.status===200)status=r.data;}catch{}
const info=status?.bridge||null;
let pid=null;
try{
  const line=execFileSync('netstat',['-ano','-p','tcp'],{encoding:'utf8'}).split(/\r?\n/).find(l=>/127\.0\.0\.1:17839\s.*LISTENING/.test(l));
  pid=line?.trim().split(/\s+/).pop();
}catch{}
if(!/^\d+$/.test(pid||''))fail('Khong xac dinh duoc PID dang nghe cong 17839.');
let cmd='';
try{cmd=execFileSync('powershell',['-NoProfile','-Command',`(Get-CimInstance Win32_Process -Filter 'ProcessId=${pid}').CommandLine`],{encoding:'utf8'}).trim();}catch{}
const script=join(root,'bridge','server.mjs');
const ours=cmd.toLowerCase().replace(/"/g,'').includes(norm(script))||cmd.toLowerCase().replace(/"/g,'').includes(script.toLowerCase());
if(!ours)fail('Cong 17839 dang do PID '+pid+' giu va khong phai cau noi cua thu muc nay ('+root+'). Khong tu dung. Dong chuong trinh do (hoac cau noi o thu muc/ban Portable khac) roi chay lai.');
if(info?.version===expected&&info?.pid===Number(pid)){console.log('Cau noi ban '+expected+' dang chay (PID '+pid+', dung thu muc nay).');process.exit(0);}
if(info?.version===expected)fail('PID '+pid+' khong khop PID cau noi bao cao ('+info.pid+'). Dong cua so cau noi thu cong.');
console.log('Cau noi cua thu muc nay dang la ban '+(info?.version||'CU (truoc 0.9.2 hoac khong tra loi)')+', can ban '+expected+'.');
if(status?.nativeBusy)fail('Cau noi dang co loi goi gui native chua ket thuc. Khong dung de tranh mat trang thai gui. Doi ket qua roi chay lai.');
const active=status?.sendJob&&['preparing','pending','sending'].includes(status.sendJob.stage);
if(active)fail('Cau noi dang gui sticker (ma '+String(status.sendJob.requestId).slice(0,8)+'). Doi ket thuc roi chay lai.');
// Ưu tiên tắt êm (bản mới có /shutdown); bản cũ không có thì buộc dừng — trạng thái job đã được ghi đĩa trước mỗi lần gửi.
let graceful=false;
try{const r=await call('/shutdown','POST');graceful=r.status===200;}catch{}
if(graceful){await new Promise(r=>setTimeout(r,1500));}
try{execFileSync('taskkill',['/PID',pid]);}catch{}
await new Promise(r=>setTimeout(r,500));
try{execFileSync('taskkill',['/PID',pid,'/F'],{stdio:'ignore'});}catch{}
console.log('Da dung cau noi cu (PID '+pid+').');process.exit(2);
