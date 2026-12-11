import {test} from 'node:test';
import assert from 'node:assert/strict';
import {classifySend,sanitize,classify,describeFailure,DiagnosticLog} from './diagnostics.mjs';
test('sanitize removes cookie values, tokens, query strings, emails and long ids',()=>{
 const secret='AbCdEf123456SecretXs';
 const out=sanitize('failed c_user=100012345678901 xs='+secret+' Get "https://www.facebook.com/x?fb_dtsg=ZZZ&a=1" me@example.com Bearer abc.def-ghi '+secret,[secret]);
 for(const leak of [secret,'100012345678901','ZZZ','me@example.com','abc.def-ghi'])assert.equal(out.includes(leak),false,leak);
 assert.match(out,/https:\/\/www\.facebook\.com\/x\?\[ẩn\]/);
});
test('sanitize keeps ordinary technical text readable and bounded',()=>{
 assert.equal(sanitize('access token is no longer valid: xs cookie was deleted'),'access token is no longer valid: xs cookie was deleted');
 assert.ok(sanitize('x'.repeat(1000)).length<=301);
});
test('classify names the failing layer',()=>{
 assert.equal(classify('login','xs cookie was deleted').code,'META_SESSION_REJECTED');
 assert.equal(classify('login','checkpoint required').code,'META_CHECKPOINT');
 assert.equal(classify('socket','HTTP 503 Service Unavailable').code,'META_HTTP_5XX');
 assert.equal(classify('e2ee','failed to fetch ICDC metadata: unexpected status code 404').code,'E2EE_ICDC_ENDPOINT_REMOVED');
 assert.equal(classify('e2ee','prekey upload failed').code,'E2EE_CONNECT_FAILED');
 assert.equal(classify('e2ee','timed out after 90s').code,'E2EE_TIMEOUT');
 assert.equal(classify('login','dial tcp: no such host').code,'NETWORK_ERROR');
 assert.equal(classify('socket','???').code,'META_SOCKET_ERROR');
});
test('describeFailure and log never contain secrets',()=>{
 const f=describeFailure('login',Error('bad xs=SECRETSECRET1'),['SECRETSECRET1']);
 assert.equal(JSON.stringify(f).includes('SECRETSECRET1'),false);
 const log=new DiagnosticLog(2);log.add('error','a','SECRETSECRET1',['SECRETSECRET1']);log.add('info','b');log.add('info','c');
 assert.equal(log.list().length,2);assert.equal(JSON.stringify(log.list()).includes('SECRETSECRET1'),false);
});
test('send ack timeout is not blamed on network/firewall and is maybe-sent',()=>{
 const r=classify('send','timed out waiting for message send response');
 assert.equal(r.code,'SEND_ACK_TIMEOUT');assert.equal(r.outcome,'maybe-sent');assert.equal(/tường lửa|VPN/.test(r.hint),false);
 assert.equal(classifySend('E2EE not connected').outcome,'not-sent');
 assert.equal(classifySend('client not found').code,'NATIVE_HANDLE_LOST');
 assert.equal(classifySend('server returned error 400').outcome,'rejected');
 assert.equal(classifySend('something odd').outcome,'unknown');
 assert.equal(classifySend('upload: dial tcp timeout').code,'SEND_UPLOAD_FAILED');
});
test('Lightspeed databaseID=1 timeout is classified as its own layer, not as network/firewall',()=>{
 const msg='failed to make lightspeed socket request with DatabaseQuery byte payload (databaseID=1): timeout waiting for response';
 const r=classify('socket',msg);
 assert.equal(r.code,'LIGHTSPEED_SYNC_TIMEOUT');assert.equal(/tường lửa|VPN/.test(r.hint),false);
 assert.equal(classify('lightspeed','LIGHTSPEED_SYNC_FAILED: attempt 1: failed to ensure db 1 is synced: bad payload').code,'LIGHTSPEED_SYNC_FAILED');
 assert.equal(describeFailure('lightspeed',Error('x timeout')).stageLabel,'Đồng bộ hộp thư Lightspeed (database 1)');
});
