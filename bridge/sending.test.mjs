import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync} from 'node:fs';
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
  assert.equal(retry.rejected.code,'PRIOR_SEND_UNKNOWN');assert.equal(calls,1);
  // Người nhận khác vẫn gửi được (khóa chỉ theo người nhận + ảnh).
  assert.ok(jobs.start({requestId:'req-00000003',fingerprint:'other',send:async()=>({messageId:'z'})}).job);
  d.resolve({messageId:'late'});await tick();
  const job=jobs.get('req-00000001');assert.equal(job.stage,'submitted');assert.equal(job.late,true);assert.equal(job.messageId,'late');
});
test('native failure is classified and the requestId stays consumed',async()=>{
  const jobs=new SendJobs({classify:e=>({code:'SEND_NATIVE_ERROR',message:e.message})});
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
