// Bảo đảm messagix.dll ĐÃ VÁ nằm đúng chỗ sau mỗi lần `npm install/ci` (npm ghi đè bằng DLL gốc 1.1.3 đã lỗi thời).
// Nguồn khôi phục: bridge/native/messagix-patched.dll (ngoài node_modules, đối chiếu SHA-256 trong bridge/native-lock.json).
// Dùng: node scripts/native/ensure-native.mjs [--soft]   (--soft: chỉ cảnh báo, exit 0; dùng cho postinstall)
import {readFileSync,existsSync,copyFileSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join,dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const bridge=process.env.STICKER_BRIDGE_DIR||resolve(dirname(fileURLToPath(import.meta.url)),'..','..','bridge');
const soft=process.argv.includes('--soft');
const sha=file=>createHash('sha256').update(readFileSync(file)).digest('hex');
const lock=JSON.parse(readFileSync(join(bridge,'native-lock.json'),'utf8'));
const target=join(bridge,'node_modules','meta-messenger.js','build','messagix.dll');
const cache=join(bridge,'native','messagix-patched.dll');
function finish(ok,message){console.log((ok?'[OK] ':'[LOI] ')+message);process.exit(ok||soft?0:1);}
if(process.platform!=='win32'&&!process.env.STICKER_BRIDGE_DIR)finish(true,'Bỏ qua: khóa native chỉ áp dụng cho Windows x64.');
if(!existsSync(target))finish(false,'Chưa có '+target+'. Chạy: npm ci --prefix bridge');
const current=sha(target);
if(current===lock.patched.sha256)finish(true,'messagix.dll đã vá đúng phiên bản (sha256 '+current.slice(0,16)+').');
if(existsSync(cache)&&sha(cache)===lock.patched.sha256){
  mkdirSync(dirname(target),{recursive:true});
  try{copyFileSync(cache,target);}
  catch(error){finish(false,'Không ghi đè được messagix.dll ('+error.code+'): DLL đang được một cầu nối khác nạp. Dừng cầu nối (start.bat tự dừng bản cũ khi không đang gửi) rồi chạy lại.');}
  if(sha(target)!==lock.patched.sha256)finish(false,'Chép DLL đã vá nhưng băm không khớp.');
  finish(true,'Đã thay messagix.dll bằng bản đã vá từ bridge/native (DLL trước đó: '+(current===lock.originalSha256?'DLL gốc 1.1.3':current===lock.rollback?.sha256?'bản 0.9.4 MQTT':'không rõ')+').');
}
finish(false,'messagix.dll hiện tại KHÔNG phải bản đã vá (sha256 '+current.slice(0,16)+(current===lock.originalSha256?', là DLL gốc 1.1.3 sẽ lỗi E2EE_ICDC_ENDPOINT_REMOVED':'')+') và không có bản lưu hợp lệ tại bridge/native/messagix-patched.dll. Lấy bản đã vá (sha256 '+lock.patched.sha256.slice(0,16)+'…) từ bản phát hành hoặc dựng lại bằng '+lock.patched.build+' rồi đặt vào bridge/native/messagix-patched.dll.');
