const {test}=require('node:test');
const assert=require('node:assert/strict');
const {profileIdentity,uniqueIdentity}=require('./chat-recipient.js');
test('profile identity uses exact numeric user ID or username, never chat thread ID',()=>{
 assert.deepEqual(profileIdentity('https://www.facebook.com/profile.php?id=100000000000001'),{userId:'100000000000001'});
 assert.deepEqual(profileIdentity('https://www.facebook.com/example.person'),{username:'example.person'});
 assert.equal(profileIdentity('https://www.messenger.com/e2ee/t/90001'),null);
 assert.equal(profileIdentity('https://evil.example/example.person'),null);
 assert.equal(profileIdentity('https://www.facebook.com/groups/123'),null);
});
test('ambiguous or absent profile evidence cannot automatically select a person',()=>{
 assert.equal(uniqueIdentity([]),null);
 assert.equal(uniqueIdentity(['https://www.facebook.com/person.one','https://www.facebook.com/person.two']),null);
 assert.deepEqual(uniqueIdentity(['https://www.facebook.com/person.one','https://www.facebook.com/person.one']),{username:'person.one'});
});
