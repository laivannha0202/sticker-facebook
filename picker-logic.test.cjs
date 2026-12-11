const test=require('node:test');
const assert=require('node:assert/strict');
const L=require('./picker-logic.js');

test('threadIdFromPath parses messenger and facebook thread urls',()=>{
  assert.equal(L.threadIdFromPath('/t/123'), '123');
  assert.equal(L.threadIdFromPath('/e2ee/t/456'), '456');
  assert.equal(L.threadIdFromPath('/messages/t/789'), '789');
  assert.equal(L.threadIdFromPath('/messages/e2ee/t/101112'), '101112');
  assert.equal(L.threadIdFromPath('/'), null);
  assert.equal(L.threadIdFromPath('/messages'), null);
  assert.equal(L.threadIdFromPath('/marketplace/t/1'), null);
});

test('contextKey distinguishes page thread and popup recipient',()=>{
  assert.equal(L.contextKey({threadId:'123'}), 'thread:123');
  assert.equal(L.contextKey({surface:'facebook-popup',recipientId:'999'}), 'popup:999');
  assert.equal(L.contextKey({surface:'facebook-popup'}), null);
  assert.equal(L.contextKey({}), null);
  assert.equal(L.contextKey(null), null);
});

test('filterForTab supports recent/favorites/pack/search ordering',()=>{
  const stickers=[
    {id:'1',name:'Meo vui',packId:'p1',favorite:false,lastUsed:10,createdAt:1},
    {id:'2',name:'Cho buon',packId:'p1',favorite:true,lastUsed:30,createdAt:2},
    {id:'3',name:'Ga',packId:'p2',favorite:true,lastUsed:0,createdAt:5},
    {id:'4',name:'Vit',packId:'default',favorite:false,lastUsed:20,createdAt:4},
  ];
  assert.deepEqual(L.filterForTab(stickers,{tab:'recent',query:''}).map(s=>s.id), ['2','4','1']);
  assert.deepEqual(L.filterForTab(stickers,{tab:'favorites',query:''}).map(s=>s.id), ['2','3']);
  assert.deepEqual(L.filterForTab(stickers,{tab:'pack',packId:'p1',query:''}).map(s=>s.id), ['2','1']);
  assert.deepEqual(L.filterForTab(stickers,{tab:'pack',packId:'p1',query:'cho'}).map(s=>s.id), ['2']);
  assert.deepEqual(L.filterForTab(stickers,{tab:'pack',packId:'default',query:''}).map(s=>s.id), ['4']);
});

test('detectDarkMode checks class, data-theme, luminance, prefers-color-scheme',()=>{
  const mk=(opts)=>{
    const de={classList:{contains:c=>!!(opts.classes||[]).includes(c)},getAttribute:k=>k==='data-theme'?opts.dataTheme||null:null};
    const body={getAttribute:k=>k==='data-theme'?opts.bodyTheme||null:null};
    const win={getComputedStyle:()=>({backgroundColor:opts.bg===undefined?'rgb(255,255,255)':opts.bg}),matchMedia:()=>({matches:!!opts.prefersDark})};
    return {doc:{documentElement:de,body},body,win};
  };
  assert.equal(L.detectDarkMode(mk({classes:['__fb-dark-mode'],bg:'rgb(255,255,255)'})), true);
  assert.equal(L.detectDarkMode(mk({dataTheme:'dark',bg:'rgb(255,255,255)'})), true);
  assert.equal(L.detectDarkMode(mk({bodyTheme:'light',bg:'rgb(0,0,0)'})), false);
  assert.equal(L.detectDarkMode(mk({bg:'rgb(24,25,26)'})), true);
  assert.equal(L.detectDarkMode(mk({bg:'rgb(255,255,255)',prefersDark:true})), false);
  assert.equal(L.detectDarkMode(mk({bg:'',prefersDark:true})), true);
  assert.equal(L.detectDarkMode(mk({bg:'',prefersDark:false})), false);
});

test('createSendGuard blocks concurrent in-flight',async()=>{
  const g=L.createSendGuard();
  assert.equal(g.inFlight,false);
  let resolve;
  const p=g.run(()=>new Promise(r=>{resolve=r;}));
  assert.equal(g.inFlight,true);
  const blocked=await g.run(async()=> 'nope');
  assert.deepEqual(blocked,{ok:false,blocked:true});
  resolve('ok');
  const done=await p;
  assert.deepEqual(done,{ok:true,value:'ok'});
  assert.equal(g.inFlight,false);
});

test('makeRequestId uses randomUUID when available',()=>{
  assert.equal(L.makeRequestId(()=>'uuid-1'), 'uuid-1');
  const v=L.makeRequestId(null);
  assert.equal(typeof v,'string');
  assert.ok(v.length>=8);
});

test('shouldAllowSend requires same url and same context key',()=>{
  const a={url:'https://www.messenger.com/t/1',contextKey:'thread:1'};
  assert.equal(L.shouldAllowSend(a,{url:'https://www.messenger.com/t/1',contextKey:'thread:1'}), true);
  assert.equal(L.shouldAllowSend(a,{url:'https://www.messenger.com/t/2',contextKey:'thread:2'}), false);
  assert.equal(L.shouldAllowSend(a,{url:'https://www.messenger.com/t/1',contextKey:'thread:2'}), false);
  assert.equal(L.shouldAllowSend(a,null), false);
});

test('popupHeaderLinks only keeps visible top-header links outside message rows',()=>{
  const root={getBoundingClientRect:()=>({top:100,bottom:700})};
  const mk=(href,top,opts={})=>({
    href,
    isConnected:true,
    getClientRects:()=> opts.hidden?[]:[{}],
    getBoundingClientRect:()=>({top}),
    closest:(sel)=>{
      if(sel==='[role="row"]') return opts.row||null;
      if(sel==='[role="grid"]') return opts.grid||null;
      if(sel==='[data-scope="messages_table"]') return opts.table||null;
      if(sel==='[role="log"]') return opts.log||null;
      if(sel==='[contenteditable="true"]') return opts.composer||null;
      return null;
    }
  });
  const good=mk('https://www.facebook.com/profile.php?id=100',130);
  const msg=mk('https://www.facebook.com/profile.php?id=200',130,{row:{}});
  const bottom=mk('https://www.facebook.com/profile.php?id=300',500);
  const hidden=mk('https://www.facebook.com/profile.php?id=400',130,{hidden:true});
  root.querySelectorAll=()=>[good,msg,bottom,hidden];
  assert.deepEqual(L.popupHeaderLinks(root), ['https://www.facebook.com/profile.php?id=100']);
});

test('boundCache evicts oldest and keeps max size',()=>{
  const c=L.boundCache(2);
  c.set('a',1); c.set('b',2); c.set('c',3);
  assert.equal(c.has('a'), false);
  assert.equal(c.get('b'), 2);
  c.set('d',4);
  assert.equal(c.has('c'), false);
  assert.equal(c.has('b'), true);
  assert.equal(c.size, 2);
});

test('pickContextFromLocation and popup surface detection',()=>{
  assert.deepEqual(L.pickContextFromLocation({href:'https://www.messenger.com/messages/e2ee/t/55',pathname:'/messages/e2ee/t/55'}), {kind:'page-thread',threadId:'55',url:'https://www.messenger.com/messages/e2ee/t/55',pathname:'/messages/e2ee/t/55'});
  assert.equal(L.isFacebookPopupSurface({hostname:'www.facebook.com',pathname:'/'}), true);
  assert.equal(L.isFacebookPopupSurface({hostname:'www.facebook.com',pathname:'/messages/t/1'}), false);
  assert.equal(L.isFacebookPopupSurface({hostname:'www.messenger.com',pathname:'/'}), false);
});

test('identityKey prefers userId then lowercased username',()=>{
  assert.equal(L.identityKey({userId:'100012'}), '100012');
  assert.equal(L.identityKey({username:'Nha.Lai'}), '@nha.lai');
  assert.equal(L.identityKey({}), null);
  assert.equal(L.identityKey(null), null);
});

test('planSend: popup needs a profile, prefers live resolve, then stored, else pairs',()=>{
  const base={surface:'popup',threadId:null,identityKey:'100012',routes:[]};
  assert.deepEqual(L.planSend({...base,identityKey:null}), {kind:'message',text:L.NO_PROFILE_TEXT});
  assert.deepEqual(L.planSend({...base,resolved:{ok:true,recipientId:'555'}}), {kind:'send',threadId:null,recipientId:'555'});
  assert.deepEqual(L.planSend({...base,resolved:{ok:false,error:'x'},stored:'777'}), {kind:'send',threadId:null,recipientId:'777'});
  const p=L.planSend({...base,resolved:{ok:false,error:'bridge down'}});
  assert.equal(p.kind,'pair');
  assert.equal(p.key,'popup:100012');
  assert.equal(p.reason,'bridge down');
});

test('planSend: page thread resolves, falls back to stored, pairs when identity exists',()=>{
  const base={surface:'page',threadId:'90001',identityKey:'42',routes:[]};
  assert.deepEqual(L.planSend({...base,resolved:{ok:true,recipientId:'42'}}), {kind:'send',threadId:'90001',recipientId:'42'});
  assert.deepEqual(L.planSend({...base,resolved:{ok:false,error:'e'},stored:'43'}), {kind:'send',threadId:'90001',recipientId:'43'});
  assert.deepEqual(L.planSend({...base,resolved:null}), {kind:'pair',key:'90001',reason:'Chưa xác minh được người nhận trong cuộc trò chuyện này.'});
  assert.deepEqual(L.planSend({surface:'none',threadId:null}), {kind:'message',text:L.NO_THREAD_TEXT});
});

test('planSend: group thread without identity only sends via an existing route',()=>{
  const group={surface:'page',threadId:'300',identityKey:null,resolved:null,stored:null};
  assert.deepEqual(L.planSend({...group,routes:[{recipientId:'300',name:'G'}]}), {kind:'send',threadId:'300',recipientId:null});
  assert.deepEqual(L.planSend({...group,routes:[{recipientId:'999',name:'Other'}]}), {kind:'message',text:L.GROUP_TEXT+'.'});
  assert.deepEqual(L.planSend({...group,routes:[]}), {kind:'message',text:L.GROUP_TEXT+'.'});
});

test('popoverPlacement prefers above, flips below when no room, clamps to viewport',()=>{
  const vp={width:1000,height:800};
  const size={width:330,height:400};
  const high=L.popoverPlacement({anchor:{top:600,bottom:630,left:900,right:930},viewport:vp,size});
  assert.equal(high.placement,'above');
  assert.equal(high.top,600-8-400);
  assert.equal(high.left,930-330);
  const low=L.popoverPlacement({anchor:{top:40,bottom:70,left:100,right:130},viewport:vp,size});
  assert.equal(low.placement,'below');
  assert.equal(low.top,70+8);
  const edge=L.popoverPlacement({anchor:{top:600,bottom:630,left:0,right:10},viewport:vp,size});
  assert.equal(edge.left,8);
  const tiny=L.popoverPlacement({anchor:{top:100,bottom:130,left:0,right:10},viewport:{width:300,height:200},size});
  assert.ok(tiny.width<=300-16 && tiny.height<=200-16);
});

test('parseDataUrl extracts mime and base64 only for supported image data urls',()=>{
  assert.deepEqual(L.parseDataUrl('data:image/webp;base64,QUJD'), {mime:'image/webp',base64:'QUJD'});
  assert.deepEqual(L.parseDataUrl('data:image/png;base64,AAAA'), {mime:'image/png',base64:'AAAA'});
  assert.equal(L.parseDataUrl('data:text/html;base64,AAAA'), null);
  assert.equal(L.parseDataUrl('https://x/y.webp'), null);
  assert.equal(L.parseDataUrl(null), null);
});

test('isChatWindowSize accepts chat-window rects only',()=>{
  assert.equal(L.isChatWindowSize({width:328,height:500}), true);
  assert.equal(L.isChatWindowSize({width:1200,height:800}), false);
  assert.equal(L.isChatWindowSize({width:328,height:100}), false);
  assert.equal(L.isChatWindowSize(null), false);
});

test('groupRouteFor matches thread id against route recipient ids',()=>{
  const routes=[{recipientId:'300',name:'G'},{recipientId:'42',name:'A'}];
  assert.equal(L.groupRouteFor(routes,'300'), true);
  assert.equal(L.groupRouteFor(routes,'301'), false);
  assert.equal(L.groupRouteFor(routes,null), false);
  assert.equal(L.groupRouteFor(null,'300'), false);
});

test('send error kinds: only bridge-side refusals count as "nothing sent"; timeouts and pending are never failures',()=>{
  for(const code of ['LIGHTSPEED_SYNC_TIMEOUT','LIGHTSPEED_SYNC_FAILED','NATIVE_INCOMPATIBLE','BRIDGE_STALE','SEND_BUSY','PRIOR_SEND_UNKNOWN','DUPLICATE_RECENT'])assert.equal(L.sendErrorKind(code),'not-started',code);
  assert.equal(L.sendErrorKind('SEND_PENDING'),'active');
  for(const code of ['SEND_UNKNOWN','SEND_RESPONSE_TIMEOUT','SEND_ACK_TIMEOUT','BRIDGE_UNREACHABLE',undefined])assert.equal(L.sendErrorKind(code),'unknown',String(code));
  assert.equal(L.sendErrorKind('SEND_UPLOAD_FAILED'),'failed');
});
test('describeJob separates sending, unknown, submitted, verified and failed',()=>{
  const id='0123456789abcdef';
  assert.equal(L.describeJob({requestId:id,stage:'sending'}).kind,'active');
  const unknown=L.describeJob({requestId:id,stage:'unknown',code:'SEND_ACK_TIMEOUT'});
  assert.equal(unknown.kind,'unknown');assert.equal(unknown.tone,'warn');assert.match(unknown.text,/CÓ THỂ đã tới/);
  assert.match(L.describeJob({requestId:id,stage:'submitted'}).text,/chưa tự xác minh/);
  assert.equal(L.describeJob({requestId:id,stage:'verified'}).kind,'verified');
  assert.equal(L.describeJob({requestId:id,stage:'failed',code:'X',message:'m'}).tone,'error');
});
test('a running or unknown send blocks duplicates; settled sends do not',()=>{
  const pending={requestId:'r1',stickerId:'s1',contextKey:'100'};
  assert.equal(L.pendingBlocks(pending,{stage:'sending'},{stickerId:'other',contextKey:'200'}),true);
  assert.equal(L.pendingBlocks(pending,{stage:'unknown'},{stickerId:'s1',contextKey:'100'}),true);
  assert.equal(L.pendingBlocks(pending,{stage:'unknown'},{stickerId:'s2',contextKey:'100'}),false);
  assert.equal(L.pendingBlocks(pending,null,{stickerId:'s1',contextKey:'100'}),true);
  assert.equal(L.pendingBlocks(pending,{stage:'submitted'},{stickerId:'s1',contextKey:'100'}),false);
  assert.equal(L.pendingBlocks(null,null,{stickerId:'s1',contextKey:'100'}),false);
});
