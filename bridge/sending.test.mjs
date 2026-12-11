import {test} from 'node:test';
import assert from 'node:assert/strict';
import {SendGuard,ConfirmStore} from './sending.mjs';
test('duplicate request id, concurrent send and rapid identical send are blocked',()=>{
  let t=0;const g=new SendGuard({windowMs:1000,now:()=>t});
  const fp=SendGuard.fingerprint('1@msgr',Buffer.from('a'));
  assert.equal(g.begin('req-00000001',fp),null);
  assert.match(g.begin('req-00000002','other'),/Đang gửi/);
  g.release();
  assert.match(g.begin('req-00000001','other'),/đã được xử lý/);
  assert.match(g.begin('req-00000003',fp),/vừa được gửi/);
  t=1500;assert.equal(g.begin('req-00000003',fp),null);
});
test('different recipient with same image is not a duplicate',()=>{
  const g=new SendGuard();const data=Buffer.from('a');
  assert.equal(g.begin('req-00000001',SendGuard.fingerprint('1@msgr',data)),null);g.release();
  assert.equal(g.begin('req-00000002',SendGuard.fingerprint('2@msgr',data)),null);
});
test('confirmation token is single use and expires',()=>{
  let t=0;const s=new ConfirmStore({ttlMs:100,now:()=>t});
  const {token}=s.create({a:1});assert.deepEqual(s.take(token),{a:1});assert.equal(s.take(token),null);
  const second=s.create({b:2});t=200;assert.equal(s.take(second.token),null);
});
