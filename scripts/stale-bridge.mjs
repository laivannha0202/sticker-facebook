// start.bat gọi khi cổng 17839 đã bị chiếm. Thoát 0: cầu nối đúng phiên bản đang chạy; 2: đã dừng cầu nối cũ; 1: không xử lý được.
// Chỉ dừng tiến trình Node chạy bridge\server.mjs của chính thư mục này. Chỉ đọc /status, không in khóa ghép cặp.
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const expected=JSON.parse(readFileSync(join(root,'package.json'),'utf8')).version;
let key='';try{key=readFileSync(join(root,'bridge','private','pairing-key'),'utf8').trim();}catch{}
let info=null;
try{const r=await fetch('http://127.0.0.1:17839/status',{headers:{Authorization:'Bearer '+key},signal:AbortSignal.timeout(5000)});info=(await r.json()).bridge||null;}catch{}
if(info?.version===expected){console.log('Cau noi ban '+expected+' dang chay (PID '+info.pid+').');process.exit(0);}
console.log('Cau noi dang chay la ban '+(info?.version||'CU (truoc 0.9.2 hoac khong tra loi)')+', can ban '+expected+'. Dang dung cau noi cu...');
try{
  const line=execFileSync('netstat',['-ano','-p','tcp'],{encoding:'utf8'}).split(/\r?\n/).find(l=>/127\.0\.0\.1:17839\s.*LISTENING/.test(l));
  const pid=line?.trim().split(/\s+/).pop();
  if(!/^\d+$/.test(pid||''))throw Error('Khong tim thay PID dang nghe cong 17839.');
  const cmd=execFileSync('powershell',['-NoProfile','-Command',`(Get-CimInstance Win32_Process -Filter 'ProcessId=${pid}').CommandLine`],{encoding:'utf8'});
  if(!/bridge[\\/]server\.mjs/.test(cmd))throw Error('PID '+pid+' khong phai cau noi Sticker; khong tu dung. Hay dong no thu cong.');
  execFileSync('taskkill',['/PID',pid,'/F']);
  console.log('Da dung cau noi cu (PID '+pid+').');process.exit(2);
}catch(e){console.error('[LOI] '+e.message);process.exit(1);}
