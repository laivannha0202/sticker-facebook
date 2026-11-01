import {test} from 'node:test';
import assert from 'node:assert/strict';
import {resolveRoute,messengerUserJid} from './routing.mjs';
test('web thread ID never guesses a recipient when only a peer ID is known',()=>{
 const routes=new Map([['10001','observed-jid']]);assert.equal(resolveRoute(routes,'97001'),null);
});
test('explicitly selected peer resolves an observed route despite different web thread ID',()=>{
 const routes=new Map([['10001','observed-jid']]);assert.deepEqual(resolveRoute(routes,'97001','10001'),{recipientId:'10001',chatJid:'observed-jid'});
});
test('unobserved peer and malformed ID cannot create a new route',()=>{
 const routes=new Map([['10001','observed-jid']]);assert.equal(resolveRoute(routes,'97001','10002'),null);assert.equal(resolveRoute(routes,'97001','not-an-id'),null);
});
test('verified Facebook user ID uses Messenger protocol domain',()=>{
 assert.equal(messengerUserJid('100000000000001'),'100000000000001@msgr');
 assert.throws(()=>messengerUserJid('123@evil'));assert.throws(()=>messengerUserJid('abc'));
});
