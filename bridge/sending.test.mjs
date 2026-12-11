import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {SendJobs,ConfirmStore,fingerprintOf} from './sending.mjs';
const fp=fingerprintOf('1@msgr',Buffer.from('a'));
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
const tick=()=>new Promise(r=>setTimeout(r,5));

test('same requestId returns the existing job and never sends twice',async()=>{
  const jobs=new SendJobs();let calls=0;const d=deferred();
  const a=jobs.start({requestId:'req-00000001',fingerprint:fp,send:()=>{calls++;return d.promise;}});
  assert.equal(a.job.stage,'sending');
  const b=jobs.start({requestId:'req-00000001',fingerprint:fp,send:()=>{calls++;return d.promise;}});
  assert.equal(b.duplicate,true);await tick();assert.equal(calls,1);
  d.resolve({messageId:'m1'});await tick();
  assert.equal(jobs.get('req-00000001').stage,'submitted');assert.equal(jobs.get('req-00000001').messageId,'m1');
});
test('only one send at a time; rapid identical resend blocked, different recipient allowed',async()=>{
  let t=0;const jobs=new SendJobs({now:()=>t,duplicateWindowMs:1000});const d=deferred();
  jobs.start({requestId:'req-00000001',fingerprint:fp,send:()=>d.promise});
  assert.equal(jobs.start({requestId:'req-00000002',fingerprint:'other',send:()=>d.promise}).rejected.code,'SEND_BUSY');
  d.resolve({messageId:'m'});await tick();
  assert.equal(jobs.start({requestId:'req-00000003',fingerprint:fp,send:()=>d.promise}).rejected.code,'DUPLICATE_RECENT');
  assert.ok(jobs.start({requestId:'req-00000004',fingerprint:fingerprintOf('2@msgr',Buffer.from('a')),send:async()=>({messageId:'n'})}).job);
  t=1500;await tick();
  assert.ok(jobs.start({requestId:'req-00000005',fingerprint:fp,send:async()=>({messageId:'x'})}).job);
});
test('hung native call becomes unknown, keeps duplicate lock, later result upgrades it, no auto-retry',async()=>{
  const jobs=new SendJobs({nativeTimeoutMs:80});const d=deferred();let calls=0;
  jobs.start({requestId:'req-00000001',fingerprint:fp,send:()=>{calls++;return d.promise;}});
  const settled=await jobs.settle('req-00000001',5);assert.equal(settled.stage,'sending');
  await new Promise(r=>setTimeout(r,200));
  assert.equal(jobs.get('req-00000001').stage,'unknown');assert.equal(jobs.get('req-00000001').code,'NATIVE_NO_RESPONSE');
  const retry=jobs.start({requestId:'req-00000002',fingerprint:fp,send:()=>{calls++;return d.promise;}});
  assert.equal(retry.rejected.code,'SEND_BUSY');assert.equal(calls,1);
  // Native còn chạy: kể cả người nhận khác cũng bị chặn (không chạy song song trên cùng client).
  assert.equal(jobs.start({requestId:'req-00000003',fingerprint:'other',send:async()=>({messageId:'z'})}).rejected.code,'SEND_BUSY');
  assert.equal(jobs.get('req-00000001').execution,'running');
  d.resolve({messageId:'late'});await tick();
  const job=jobs.get('req-00000001');assert.equal(job.stage,'submitted');assert.equal(job.late,true);assert.equal(job.messageId,'late');assert.equal(job.execution,'settled');assert.equal(job.nativeSettled,true);
});
test('native failure is classified and the requestId stays consumed',async()=>{
  const jobs=new SendJobs({classify:e=>({code:'SEND_NATIVE_ERROR',message:e.message,outcome:'not-sent'})});
  jobs.start({requestId:'req-00000001',fingerprint:fp,send:async()=>{throw Error('boom');}});
  await tick();
  assert.equal(jobs.get('req-00000001').stage,'failed');assert.equal(jobs.get('req-00000001').code,'SEND_NATIVE_ERROR');
  assert.equal(jobs.start({requestId:'req-00000001',fingerprint:fp,send:async()=>({})}).duplicate,true);
});
test('restart mid-send persists as unknown and blocks resend until the user resolves it',async()=>{
  const file=join(mkdtempSync(join(tmpdir(),'jobs-')),'jobs.json');
  const first=new SendJobs({file});first.start({requestId:'req-00000001',fingerprint:fp,send:()=>new Promise(()=>{})});
  const second=new SendJobs({file});
  assert.equal(second.get('req-00000001').stage,'unknown');assert.equal(second.get('req-00000001').code,'BRIDGE_RESTARTED');
  assert.equal(second.start({requestId:'req-00000002',fingerprint:fp,send:async()=>({})}).rejected.code,'PRIOR_SEND_UNKNOWN');
  assert.equal(second.resolve('req-00000001','not-seen').job.stage,'failed');
  assert.ok(second.start({requestId:'req-00000002',fingerprint:fp,send:async()=>({messageId:'ok'})}).job);
  assert.equal(JSON.stringify(readFileSync(file,'utf8')).includes('data'),false);
});
test('user verification moves submitted to verified; invalid outcome rejected',async()=>{
  const jobs=new SendJobs();jobs.start({requestId:'req-00000001',fingerprint:fp,send:async()=>({messageId:'m'})});await tick();
  assert.equal(jobs.resolve('req-00000001','maybe').status,400);
  assert.equal(jobs.resolve('req-00000001','seen').job.stage,'verified');
  assert.equal(jobs.resolve('nope','seen').status,404);
});
test('bad requestId rejected',()=>{assert.equal(new SendJobs().start({requestId:'x',fingerprint:fp,send:async()=>({})}).rejected.code,'BAD_REQUEST_ID');});
test('confirmation token is single use, expires and can be cleared',()=>{
  let t=0;const s=new ConfirmStore({ttlMs:100,now:()=>t});
  const {token}=s.create({a:1});assert.deepEqual(s.take(token),{a:1});assert.equal(s.take(token),null);
  const second=s.create({b:2});t=200;assert.equal(s.take(second.token),null);
  t=0;const third=s.create({c:3});s.clear();assert.equal(s.take(third.token),null);
});

test('ack timeout (maybe-sent) becomes unknown, not failed, and keeps the duplicate lock',async()=>{
  const {classifySend}=await import('./diagnostics.mjs');
  const jobs=new SendJobs({classify:e=>({...classifySend(e.message),message:e.message})});
  jobs.start({requestId:'req-00000001',fingerprint:fp,send:async()=>{throw Error('timed out waiting for message send response');}});
  await tick();const j=jobs.get('req-00000001');
  assert.equal(j.stage,'unknown');assert.equal(j.code,'SEND_ACK_TIMEOUT');assert.equal(j.outcome,'maybe-sent');assert.equal(j.execution,'settled');assert.equal(/mạng|tường lửa|VPN/.test(j.hint),false);
  assert.equal(jobs.start({requestId:'req-00000002',fingerprint:fp,send:async()=>({})}).rejected.code,'PRIOR_SEND_UNKNOWN');
});
test('definite pre-send errors are failed; unclassifiable errors are unknown',async()=>{
  const {classifySend}=await import('./diagnostics.mjs');
  const jobs=new SendJobs({classify:e=>({...classifySend(e.message),message:e.message})});
  jobs.start({requestId:'req-00000001',fingerprint:fp,send:async()=>{throw Error('client not found');}});await tick();
  assert.equal(jobs.get('req-00000001').stage,'failed');assert.equal(jobs.get('req-00000001').code,'NATIVE_HANDLE_LOST');
  jobs.start({requestId:'req-00000002',fingerprint:'b',send:async()=>{throw Error('failed to upload media: boom');}});await tick();
  assert.equal(jobs.get('req-00000002').code,'SEND_UPLOAD_FAILED');assert.equal(jobs.get('req-00000002').stage,'failed');
  jobs.start({requestId:'req-00000003',fingerprint:'c',send:async()=>{throw Error('weird');}});await tick();
  assert.equal(jobs.get('req-00000003').stage,'unknown');
});
test('late callback after the user resolved does not overturn their verdict',async()=>{
  const jobs=new SendJobs({nativeTimeoutMs:20});const d=deferred();
  jobs.start({requestId:'req-00000001',fingerprint:fp,send:()=>d.promise});
  await new Promise(r=>setTimeout(r,60));
  assert.equal(jobs.resolve('req-00000001','not-seen').job.stage,'failed');
  // native vẫn chạy => khóa vẫn giữ
  assert.equal(jobs.start({requestId:'req-00000002',fingerprint:'x',send:async()=>({})}).rejected.code,'SEND_BUSY');
  d.resolve({messageId:'late'});await tick();
  const j=jobs.get('req-00000001');assert.equal(j.stage,'failed');assert.equal(j.observation,'not-seen');assert.equal(j.lateNativeResult,'submitted');
});
test('same requestId with different recipient/content/account is rejected; same payload is idempotent',async()=>{
  const jobs=new SendJobs();
  jobs.start({requestId:'req-00000001',fingerprint:fp,recipientId:'111',accountId:'9',send:async()=>({})});await tick();
  assert.equal(jobs.start({requestId:'req-00000001',fingerprint:'other',recipientId:'111',accountId:'9',send:async()=>({})}).rejected.code,'REQUEST_ID_CONFLICT');
  assert.equal(jobs.start({requestId:'req-00000001',fingerprint:fp,recipientId:'222',accountId:'9',send:async()=>({})}).rejected.code,'REQUEST_ID_CONFLICT');
  assert.equal(jobs.start({requestId:'req-00000001',fingerprint:fp,recipientId:'111',accountId:'8',send:async()=>({})}).rejected.code,'REQUEST_ID_CONFLICT');
  assert.equal(jobs.start({requestId:'req-00000001',fingerprint:fp,recipientId:'111',accountId:'9',send:async()=>({})}).duplicate,true);
});
test('job store write failure blocks the send before native is called',()=>{
  const dir=mkdtempSync(join(tmpdir(),'jobs-'));let calls=0;
  const jobs=new SendJobs({file:join(dir,'no-such-dir','jobs.json')});
  const r=jobs.start({requestId:'req-00000001',fingerprint:fp,send:async()=>{calls++;return {};}});
  assert.equal(r.rejected.code,'PERSIST_FAILED');assert.equal(calls,0);assert.equal(jobs.get('req-00000001'),null);
});
test('unknown jobs survive history trimming and corrupt store is reported, not silently ignored',()=>{
  const dir=mkdtempSync(join(tmpdir(),'jobs-')),file=join(dir,'jobs.json');
  const jobs=new SendJobs({file});
  jobs.jobs.set('keep-unknown',{requestId:'keep-unknown',stage:'unknown',execution:'settled',fingerprint:'u',createdAt:1,updatedAt:1});
  for(let i=0;i<250;i++)jobs.jobs.set('done-'+i+'-xxxx',{requestId:'done-'+i+'-xxxx',stage:'submitted',execution:'settled',fingerprint:'d'+i,createdAt:2,updatedAt:2});
  assert.equal(jobs.persist(),true);
  const reloaded=new SendJobs({file});
  assert.equal(reloaded.get('keep-unknown').stage,'unknown');assert.ok(reloaded.jobs.size<=201);
  writeFileSync(file,'{not json');
  assert.match(new SendJobs({file}).loadError,/hỏng/);
});

test('legacy "failed" ack-timeout record is reclassified unknown and keeps the duplicate lock',()=>{
  const file=join(mkdtempSync(join(tmpdir(),'jobs-')),'send-jobs.json');
  writeFileSync(file,JSON.stringify([{requestId:'8918a5a1-2c7e',stage:'failed',fingerprint:fp,recipientId:'1',code:'META_TIMEOUT',message:'timed out waiting for message send response',createdAt:1,updatedAt:2,history:[]}]));
  const jobs=new SendJobs({file});
  const job=jobs.get('8918a5a1-2c7e');
  assert.equal(job.stage,'unknown');assert.equal(job.code,'SEND_ACK_TIMEOUT');assert.equal(job.outcome,'maybe-sent');
  assert.equal(jobs.start({requestId:'req-00000009',fingerprint:fp,send:async()=>({})}).rejected.code,'PRIOR_SEND_UNKNOWN');
});
test('user-reported "not seen" failures are NOT reclassified',()=>{
  const file=join(mkdtempSync(join(tmpdir(),'jobs-')),'send-jobs.json');
  writeFileSync(file,JSON.stringify([{requestId:'req-00000001',stage:'failed',fingerprint:fp,code:'USER_REPORTED_NOT_SENT',observation:'not-seen',message:'timed out waiting for message send response',createdAt:1,updatedAt:2}]));
  assert.equal(new SendJobs({file}).get('req-00000001').stage,'failed');
});
test('hasVerified is true only after the user confirms seeing the sticker',async()=>{
  const jobs=new SendJobs();
  jobs.start({requestId:'req-00000001',fingerprint:fp,accountId:'7',send:async()=>({messageId:'m'})});await tick();
  assert.equal(jobs.get('req-00000001').stage,'submitted');assert.equal(jobs.hasVerified('7'),false);
  jobs.resolve('req-00000001','seen');
  assert.equal(jobs.hasVerified('7'),true);assert.equal(jobs.hasVerified('8'),false);
});
