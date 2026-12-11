// Báo cáo chỉ đọc về các lần gửi cũ (bridge/private/send-jobs.json + live-test-log.json).
// Không đọc cookie/token/khóa, không gọi cầu nối, không gửi gì. Dùng: node scripts/audit-send-jobs.mjs [thư mục bridge]
import {readFileSync} from 'node:fs';
import {join,resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
const bridge=resolve(process.argv[2]||join(dirname(fileURLToPath(import.meta.url)),'..','bridge'));
const readJson=name=>{try{return JSON.parse(readFileSync(join(bridge,'private',name),'utf8'));}catch(error){return error.code==='ENOENT'?[]:{error:error.message};}};
const jobs=readJson('send-jobs.json'),log=readJson('live-test-log.json');
const routes=(()=>{try{return JSON.parse(readFileSync(join(bridge,'private','routes.json'),'utf8')).routes.map(r=>r.recipientId);}catch{return [];}})();
if(!Array.isArray(jobs)||!Array.isArray(log)){console.error('Không đọc được kho:',jobs.error||log.error);process.exit(1);}
const iso=t=>t?new Date(t).toISOString():'-';
const LEGACY=/timed out waiting for message send response/i;
const rows=jobs.map(j=>{
  const entry=log.find(e=>e.requestId===j.requestId)||null;
  const hist=j.history||[],at=stage=>hist.find(h=>h.stage===stage)?.ms;
  const legacyFailed=j.stage==='failed'&&LEGACY.test(j.message||'');
  return {
    request:j.requestId.slice(0,8),
    recipient:j.recipientId||'(không ghi)',
    self:j.accountId?j.recipientId===j.accountId:(entry?entry.self:null),
    routeSeenInE2eeChat:routes.includes(j.recipientId)?'có trong routes.json (sau lần gửi có thể do chính job này ghi)':'không có bằng chứng (routes.json không có người này)',
    nativeCallStart:iso((j.createdAt||0)+(at('sending')||0)),
    ended:iso(j.updatedAt),
    nativeMs:j.updatedAt&&j.createdAt?j.updatedAt-j.createdAt-(at('sending')||0):null,
    stageStored:j.stage,
    stageEffective:legacyFailed?'unknown (phân loại lại: timeout chờ ack không chứng minh chưa gửi)':j.stage,
    execution:j.execution||'(bản cũ không ghi)',
    code:j.code||null,
    outcome:legacyFailed?'maybe-sent':(j.outcome||null),
    uploadEvidence:/upload/i.test(j.code||j.message||'')?'lỗi upload':(j.code==='SEND_ACK_TIMEOUT'||legacyFailed?'ack timeout chỉ phát sau upload + gửi khung mã hóa (whatsmeow sendfb.go)':'không có'),
    ack:j.stage==='submitted'||j.stage==='verified'?'native trả về':'không có ack',
    userObservation:j.observation||(entry?.verified?JSON.stringify(entry.verified):'chưa ghi'),
    duplicateLockHeld:j.stage==='unknown'||j.execution==='running'||legacyFailed,
    messageId:j.messageId||null
  };
});
console.log(JSON.stringify({bridge,count:rows.length,rows},null,1));
console.log('\nLưu ý: không có hàng nào có stage=verified nghĩa là CHƯA có sticker nào được xác nhận đã hiển thị. Chưa kết luận tin nhắn chưa gửi chỉ vì thiếu ack.');
