import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {Connectivity,classifyNativeError,evaluateBuild,deliveryCode,CODES} from './connectivity.mjs';

// Thông điệp thật do người dùng báo (messagix cũ: socket MQTT) và dạng mới do wrapper-dgw.patch phát.
const USER_ERR='failed to make lightspeed socket request with DatabaseQuery byte payload (databaseID=1): timeout waiting for response';
const NEW_ERR='LIGHTSPEED_SYNC_FAILED: attempt 1: failed to ensure db 1 is synced: timeout waiting for database sync response';
const started=()=>{const c=new Connectivity();c.begin();c.loginOk();return c;};

test('fullyReady-like state (E2EE connected, login ok) with failed Lightspeed sync does NOT allow sending',()=>{
  const c=started();c.e2eeConnected();
  c.nativeError(NEW_ERR);
  assert.equal(c.sendAllowed,false);
  assert.equal(c.blockedBy,CODES.LIGHTSPEED_SYNC_TIMEOUT);
  const s=c.snapshot();
  assert.equal(s.layers.e2ee.state,'ok');
  assert.equal(s.layers.lightspeed.state,'failed');
  assert.equal(s.layers.send.state,'blocked');
});
test('sync failure that is not a timeout is reported as FAILED, not TIMEOUT',()=>{
  const c=started();c.e2eeConnected();
  c.nativeError('LIGHTSPEED_SYNC_FAILED: attempt 2: failed to ensure db 1 is synced: failed to parse response');
  assert.equal(c.blockedBy,CODES.LIGHTSPEED_SYNC_FAILED);
});
test('legacy-DLL error text without tag is still recognised as a Lightspeed timeout',()=>{
  assert.deepEqual(classifyNativeError(USER_ERR),{kind:'sync-timeout',fatal:false});
  const c=started();c.nativeError(USER_ERR);assert.equal(c.lightspeed,'timeout');
});
test('E2EE connected before Lightspeed sync keeps sending blocked until the sync event arrives',()=>{
  const c=started();c.e2eeConnected();
  assert.equal(c.sendAllowed,false);assert.equal(c.blockedBy,CODES.LIGHTSPEED_SYNC_PENDING);
  c.lightspeedSynced();
  assert.equal(c.sendAllowed,true);assert.equal(c.blockedBy,null);
});
test('Lightspeed sync alone is not enough: E2EE must be connected too',()=>{
  const c=started();c.lightspeedSynced();
  assert.equal(c.sendAllowed,false);assert.equal(c.blockedBy,'E2EE_PENDING');
});
test('sync failure then successful retry recovers; attempts reset',()=>{
  const c=started();c.e2eeConnected();
  c.nativeError(NEW_ERR);c.nativeError(NEW_ERR);assert.equal(c.lightspeedAttempts,2);
  c.lightspeedSynced();assert.equal(c.sendAllowed,true);assert.equal(c.lightspeedAttempts,0);
});
test('transient socket drop after ready revokes send permission until reconnect',()=>{
  const c=started();c.e2eeConnected();c.lightspeedSynced();assert.equal(c.sendAllowed,true);
  c.nativeError('META_SOCKET_TRANSIENT: attempt 1: websocket closed');
  assert.equal(c.sendAllowed,false);assert.equal(c.blockedBy,CODES.LIGHTSPEED_SYNC_PENDING);
  c.lightspeedSynced();assert.equal(c.sendAllowed,true);
});
test('incompatible native build blocks sending even when every event arrived',()=>{
  const c=started();c.e2eeConnected();c.lightspeedSynced();c.setNativeProblem('DLL cũ');
  assert.equal(c.sendAllowed,false);assert.equal(c.blockedBy,CODES.NATIVE_INCOMPATIBLE);
  assert.equal(c.snapshot().layers.native.state,'failed');
});
test('worker restart / reset forgets all evidence',()=>{
  const c=started();c.e2eeConnected();c.lightspeedSynced();c.reset();
  assert.equal(c.sendAllowed,false);assert.equal(c.blockedBy,'NOT_CONNECTED');
});
test('all-green is impossible without a user-verified send: capability stays unverified',()=>{
  const c=started();c.e2eeConnected();c.lightspeedSynced();
  assert.equal(c.snapshot({verifiedSend:false}).layers.send.state,'unverified');
  assert.equal(c.snapshot({verifiedSend:false}).layers.route.state,'unverified');
  assert.equal(c.snapshot({verifiedSend:true}).layers.send.code,CODES.SEND_VERIFIED);
});
test('native error classes: tagged transient/permanent and unknown errors',()=>{
  assert.equal(classifyNativeError('META_SOCKET_TRANSIENT: attempt 3: eof').kind,'socket-transient');
  assert.deepEqual(classifyNativeError('META_SOCKET_PERMANENT: unauthorized'),{kind:'socket-permanent',fatal:true});
  assert.equal(classifyNativeError('E2EE register failed').fatal,true);
});
test('evaluateBuild rejects DLLs that cannot report Lightspeed sync',()=>{
  const lock={abi:2,patched:{metaCommit:'98a15d2517e5f9248933e21771978eef0e5d0aa4'}};
  const good={abi:2,lightspeedSyncEvent:true,metaCommit:lock.patched.metaCommit};
  assert.equal(evaluateBuild(good,lock),null);
  assert.match(evaluateBuild(null,lock),/MxBuildInfo/);
  assert.match(evaluateBuild({...good,abi:1},lock),/ABI/);
  assert.match(evaluateBuild({...good,lightspeedSyncEvent:false},lock),/đồng bộ Lightspeed/);
  assert.match(evaluateBuild({...good,metaCommit:'c3dd3dd48290eb102b626d9823ae296f1b50c0c3'},lock),/c3dd3dd482/);
});
test('delivery code separates ack timeout, unknown and user-verified',()=>{
  assert.equal(deliveryCode({stage:'unknown',code:'SEND_ACK_TIMEOUT'}),CODES.SEND_ACK_TIMEOUT);
  assert.equal(deliveryCode({stage:'unknown',code:'NATIVE_NO_RESPONSE'}),CODES.SEND_UNKNOWN);
  assert.equal(deliveryCode({stage:'verified'}),CODES.SEND_VERIFIED);
  assert.equal(deliveryCode({stage:'submitted'}),null);
});
test('native-lock.json pins the staged DLL when present (checksum is NOT proof of compatibility with Meta)',()=>{
  const lock=JSON.parse(readFileSync(new URL('./native-lock.json',import.meta.url),'utf8'));
  assert.match(lock.patched.metaCommit,/^[0-9a-f]{40}$/);assert.equal(lock.abi,2);
  const staged=new URL('./native/messagix-patched.dll',import.meta.url);
  if(existsSync(staged))assert.equal(createHash('sha256').update(readFileSync(staged)).digest('hex'),lock.patched.sha256);
});
