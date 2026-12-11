// Kiểm tra một lần sau khi start.bat khởi động: cầu nối nhận khóa, bridge-config.js khớp, rồi in thư mục extension cần nạp.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
const root=new URL('../',import.meta.url);
const extensionDir=fileURLToPath(root).replace(/[\\/]+$/,'');
const keyPath=new URL('bridge/private/pairing-key',root);
const markerPath=new URL('bridge/private/first-run-ok.txt',root);
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const deadline=Date.now()+60000;
let lastProblem='chưa có khóa ghép cặp';
while(Date.now()<deadline){
  await sleep(500);
  let key;
  try{key=(await readFile(keyPath,'utf8')).trim();}catch{continue;}
  try{
    const response=await fetch('http://127.0.0.1:17839/status',{headers:{Authorization:'Bearer '+key},signal:AbortSignal.timeout(1000)});
    if(!response.ok){lastProblem='cầu nối từ chối khóa (HTTP '+response.status+')';continue;}
    const config=await readFile(new URL('bridge-config.js',root),'utf8').catch(()=>'');
    if(!config.includes(key)){lastProblem='bridge-config.js không khớp khóa; chạy lại install.bat';break;}
    await mkdir(new URL('bridge/private/',root),{recursive:true});
    await writeFile(markerPath,new Date().toISOString()+'\n');
    console.log('Kiểm tra lần đầu: cầu nối đã sẵn sàng trên 127.0.0.1:17839.');
    console.log('Thư mục extension cần nạp (Load unpacked): '+extensionDir);
    process.exit(0);
  }catch(error){lastProblem=error.name==='TimeoutError'?'cầu nối chưa phản hồi':'lỗi kết nối';}
}
console.log('Kiểm tra lần đầu chưa thành công sau 60 giây: '+lastProblem+'. Cửa sổ cầu nối vẫn chạy; xem thông báo phía trên.');
process.exit(1);
