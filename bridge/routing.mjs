export function resolveRoute(routes,webThreadId,recipientId){
  const key=recipientId||webThreadId;
  if(typeof key!=='string'||!/^\d+$/.test(key))return null;
  const chatJid=routes.get(key);
  return chatJid?{recipientId:key,chatJid}:null;
}
// whatsmeow/types/jid.go defines MessengerServer = "msgr".
// Input must be a verified Facebook user ID, never a web conversation ID.
export function messengerUserJid(userId){
  if(typeof userId!=='string'||!/^\d{5,20}$/.test(userId))throw Error('Invalid Facebook user ID');
  return userId+'@msgr';
}
