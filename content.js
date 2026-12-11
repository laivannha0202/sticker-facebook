(function(){
  'use strict';
  if(window.__stickerPickerInstalled) return;
  window.__stickerPickerInstalled=true;

  const LOGIC=globalThis.StickerPickerLogic;
  const UI=globalThis.StickerPicker;
  const library=globalThis.StickerLibrary;
  const COMPOSER='[contenteditable="true"][role="textbox"]';
  const resolvedCache=LOGIC.boundCache(50);
  const guard=LOGIC.createSendGuard();
  let activeSession=null;

  function call(message){
    return chrome.runtime.sendMessage(message).then(reply=>{
      if(!reply||!reply.ok) throw Object.assign(Error((reply&&reply.error)||'Không có phản hồi từ cầu nối.'),{code:reply&&reply.code});
      return reply.data;
    });
  }

  const isMessenger=()=>/(^|\.)messenger\.com$/.test(location.hostname);

  // c_user không phải cookie httpOnly: dùng để gắn bộ nhớ đệm/ánh xạ với đúng tài khoản đang dùng trang.
  function viewerId(){ return (document.cookie.match(/(?:^|;\s*)c_user=(\d{5,20})/)||[])[1]||null; }

  function surfaceOf(snap){
    if(snap.surface==='popup') return 'facebook-popup';
    return isMessenger()?'messenger-web':'facebook-messages';
  }

  function popupRootFor(composer){
    const dialog=composer.closest('[role="dialog"]');
    if(dialog&&LOGIC.isChatWindowSize(dialog.getBoundingClientRect())&&!dialog.querySelector('[role="main"]')) return dialog;
    let el=composer.parentElement;
    for(let i=0;el&&i<12;i++,el=el.parentElement){
      if(LOGIC.isChatWindowSize(el.getBoundingClientRect())&&LOGIC.popupHeaderLinks(el).length) return el;
    }
    return null;
  }

  // Identity comes only from the active conversation header/info panel or the popup's own header.
  // Ngữ cảnh được xác định theo CHÍNH ô nhập (không theo URL trang chính): cửa sổ chat nổi trên
  // facebook.com luôn là popup, kể cả khi URL đang là /messages/t/<id> hoặc đang xem bài viết.
  const isFacebookHost=()=>/(^|\.)facebook\.com$/.test(location.hostname);
  function snapshot(composer){
    const loc=location;
    if(composer.closest('[role="article"]')) return {surface:'none',url:loc.href,threadId:null,identity:null,identityKey:null,contextKey:null};
    const popupRoot=isFacebookHost()?popupRootFor(composer):null;
    const threadId=popupRoot?null:LOGIC.threadIdFromPath(loc.pathname);
    const inMain=!!composer.closest('[role="main"]');
    if(threadId&&(inMain||isMessenger())){
      const identity=ChatRecipient.uniqueIdentity(LOGIC.pageHeaderLinks(document))||null;
      const identityKey=LOGIC.identityKey(identity);
      return {surface:'page',url:loc.href,threadId,identity,identityKey,contextKey:LOGIC.contextKey({threadId})};
    }
    if(popupRoot){
      const root=popupRoot;
      const identity=root?ChatRecipient.uniqueIdentity(LOGIC.popupHeaderLinks(root))||null:null;
      const identityKey=LOGIC.identityKey(identity);
      return {surface:'popup',url:loc.href,threadId:null,identity,identityKey,
        contextKey:identityKey?LOGIC.contextKey({surface:'facebook-popup',recipientId:identityKey}):null};
    }
    return {surface:'none',url:loc.href,threadId:null,identity:null,identityKey:null,contextKey:null};
  }

  async function resolveFor(snap){
    if(!snap.identity) return null;
    const key=(snap.threadId||'')+'|'+snap.identityKey;
    const viewer=viewerId();
    if(!viewer) return null;
    const scoped=viewer+'|'+key;
    let r=resolvedCache.get(scoped);
    if(!r){
      try{
        const data=await call({type:'bridge-resolve-chat',threadId:snap.threadId,identity:snap.identity});
        r={ok:true,recipientId:String(data.recipientId)};
        resolvedCache.set(scoped,r);
      }catch(err){
        r={ok:false,error:err.message};
      }
    }
    return r;
  }

  async function planFor(snap){
    const resolved=await resolveFor(snap);
    const {routeBindings={}}=await chrome.storage.local.get({routeBindings:{}});
    const viewer=viewerId();
    const rawKey=snap.surface==='popup'?(snap.identityKey?'popup:'+snap.identityKey:null):snap.threadId;
    // Ánh xạ người nhận gắn với tài khoản Facebook đang đăng nhập: đổi tài khoản thì ánh xạ cũ không được dùng.
    const bindKey=rawKey&&viewer?viewer+':'+rawKey:null;
    const stored=bindKey?routeBindings[bindKey]:null;
    let routes=null;
    if(snap.surface==='page'&&!snap.identityKey&&!stored){
      try{ routes=(await call({type:'bridge-routes'})).routes; }catch{ routes=[]; }
    }
    return LOGIC.planSend({surface:snap.surface,threadId:snap.threadId,identityKey:snap.identityKey,resolved,stored,routes});
  }

  async function stickerWebp(sticker){
    const data=await library.getData([sticker.id]);
    const url=data&&data[sticker.id];
    if(!url) throw Error('Không đọc được dữ liệu sticker.');
    const out=await StickerPrep.prepare(url,{encode:async(frames,delays)=>call({type:'bridge-encode',frames,delays})});
    return out.base64;
  }

  // ---- Theo dõi SendJob (trạng thái thật nằm ở bridge; ở đây chỉ giữ requestId để khôi phục) ----
  const PENDING_KEY='pendingSend';
  let pendingState=null,followToken=0;
  const getPending=async()=>(await chrome.storage.local.get({[PENDING_KEY]:null}))[PENDING_KEY];
  const savePending=p=>chrome.storage.local.set({[PENDING_KEY]:p});
  async function clearPending(){ pendingState=null; followToken++; await chrome.storage.local.remove(PENDING_KEY); }
  function showView(job){
    const view=LOGIC.describeJob(job);
    if(activeSession) activeSession.ui.setStatus(view.text,view.tone);
    return view;
  }
  async function followPending(pending){
    const token=++followToken;
    const startedAt=Date.now();
    pendingState={pending,job:pendingState&&pendingState.pending.requestId===pending.requestId?pendingState.job:null};
    while(token===followToken){
      let job;
      try{ job=await call({type:'bridge-send-status',requestId:pending.requestId}); }
      catch(err){ job={requestId:pending.requestId,stage:'unknown',code:err.code||'SEND_UNKNOWN'}; }
      if(token!==followToken) return;
      pendingState={pending,job};
      const view=showView(job);
      if(view.kind==='submitted'||view.kind==='verified'||view.kind==='failed'){
        if(view.kind==='submitted'){ try{ await library.markUsed(pending.stickerId); }catch{} }
        await clearPending();
        return;
      }
      const age=Date.now()-startedAt;
      if(age>15*60_000) return; // giữ pending; mở lại Picker sẽ theo dõi tiếp
      await new Promise(r=>setTimeout(r,age<120_000?3000:15000));
    }
  }
  async function restorePending(){
    const p=await getPending();
    if(!p||(p.viewer&&p.viewer!==viewerId())) return;
    if(pendingState&&pendingState.pending.requestId===p.requestId) return;
    followPending(p);
  }

  async function deliver(sticker,session){
    const before=snapshot(session.composer);
    const plan=await planFor(before);
    if(plan.kind==='message'){ session.ui.setStatus(plan.text,'error'); return; }
    if(pendingState&&LOGIC.pendingBlocks(pendingState.pending,pendingState.job,{stickerId:sticker.id,contextKey:plan.recipientId})){
      // Một lần gửi trước đó vẫn đang chạy hoặc chưa rõ kết quả: không gửi thêm (tránh gửi trùng).
      showView(pendingState.job||{requestId:pendingState.pending.requestId,stage:'unknown'});
      return;
    }
    if(plan.kind==='pair'){ session.pairKey=plan.key; session.ui.showPairing(plan.reason); return; }

    session.ui.setStatus('Đang gửi…');
    const webp=await stickerWebp(sticker);

    const after=snapshot(session.composer);
    if(!LOGIC.shouldAllowSend(before,after)||after.identityKey!==before.identityKey){
      session.ui.setStatus('Khung chat đã thay đổi. Chưa gửi sticker; hãy chọn lại trong chat hiện tại.','error');
      return;
    }

    const requestId=LOGIC.makeRequestId(()=>crypto.randomUUID());
    const pending={requestId,stickerId:sticker.id,contextKey:plan.recipientId,viewer:viewerId(),startedAt:Date.now()};
    // Ghi requestId TRƯỚC khi gửi để mở lại Picker/đổi tab vẫn tra được lần gửi này.
    await savePending(pending);
    pendingState={pending,job:null};followToken++;
    let job;
    try{
      job=await call({type:'bridge-sticker',threadId:plan.threadId,surface:surfaceOf(before),recipientId:plan.recipientId,requestId,webp});
    }catch(err){
      const kind=LOGIC.sendErrorKind(err.code);
      if(kind==='not-started'||kind==='failed'){
        await clearPending();
        session.ui.setStatus((kind==='failed'?'Gửi thất bại: ':'Chưa gửi gì: ')+err.message,'error');
        return;
      }
      // Đang chạy hoặc chưa rõ: KHÔNG phải thất bại. Giữ requestId và tiếp tục theo dõi, không gửi lại.
      session.ui.setStatus(err.message+' Đang theo dõi lần gửi '+requestId.slice(0,8)+'; đừng gửi lại.','warn');
      followPending(pending);
      return;
    }
    try{
      await library.markUsed(sticker.id);
    }catch{}
    await clearPending();
    const view=LOGIC.describeJob(job);
    session.ui.setStatus(view.text,view.tone);
    setTimeout(()=>{ if(activeSession===session) session.ui.close(true); },900);
  }

  async function sendFromPicker(sticker){
    const session=activeSession;
    if(!session||guard.inFlight) return;
    session.ui.setBusy(true);
    try{
      await guard.run(()=>deliver(sticker,session));
    }catch(err){
      session.ui.setStatus('Không gửi được sticker: '+err.message,'error');
    }finally{
      session.ui.setBusy(false);
    }
  }

  async function pairRoute(route){
    const session=activeSession;
    if(!session||!session.pairKey) throw Error('Không có cuộc trò chuyện để liên kết.');
    const {routeBindings={}}=await chrome.storage.local.get({routeBindings:{}});
    const viewer=viewerId();
    if(!viewer) throw Error('Không xác định được tài khoản Facebook đang đăng nhập.');
    routeBindings[viewer+':'+session.pairKey]=String(route.recipientId);
    await chrome.storage.local.set({routeBindings});
  }

  const ui=UI.create({
    library,
    onSelect:sticker=>sendFromPicker(sticker),
    onStudio:()=>{ call({type:'open-studio'}).catch(err=>ui.setStatus(err.message,'error')); },
    onConnect:()=>{ chrome.runtime.sendMessage({type:'bridge-settings'}).catch(err=>ui.setStatus(err.message,'error')); },
    getRoutes:async()=>(await call({type:'bridge-routes'})).routes,
    searchRoutes:async q=>(await call({type:'bridge-search',query:q})).routes,
    onPair:pairRoute,
    onClose:()=>{ activeSession=null; },
  });

  function openPicker(composer,anchor){
    if(ui.isOpenFor(anchor)){ ui.close(true); return; }
    const session={composer,anchor,pairKey:null,ui};
    activeSession=session;
    ui.open(anchor);
    // Khôi phục trạng thái lần gửi dở dang (nếu có) sau khi mở lại Picker.
    if(pendingState&&pendingState.job) showView(pendingState.job);
    restorePending().catch(()=>{});
  }

  function attachAll(){
    for(const h of document.querySelectorAll('[data-sticker-picker-host]')){
      if(!h.__composer||!h.__composer.isConnected) h.remove();
    }
    for(const composer of document.querySelectorAll(COMPOSER)){
      if(!LOGIC.isVisible(composer)) continue;
      if(snapshot(composer).surface==='none') continue;
      if([...document.querySelectorAll('[data-sticker-picker-host]')].some(h=>h.__composer===composer)) continue;
      const container=composer.closest('form')||composer.parentElement;
      if(!container) continue;
      const {host,button}=UI.mountLauncher({label:'Mở bộ sticker',onClick:btn=>openPicker(composer,btn)});
      host.__composer=composer;
      container.appendChild(host);
    }
  }

  // ---- Bridge connection poller (ported from the previous content script) ----
  let connTimer=null, connFails=0;
  async function autoConnect(){
    clearTimeout(connTimer);
    if(document.hidden) return;
    let delay=5000;
    try{
      const st=await call({type:'bridge-auto-connect'});
      connFails=0;
      ui.setBanner(st);
      delay=st.phase==='connecting'?1000:st.ready?20000:5000;
    }catch(err){
      connFails++;
      ui.setBanner({ready:false,error:err.message});
      delay=Math.min(60000,5000*2**(connFails-1));
    }
    connTimer=setTimeout(autoConnect,delay);
  }
  window.addEventListener('pagehide',()=>clearTimeout(connTimer),{once:true});
  document.addEventListener('visibilitychange',()=>{ if(!document.hidden) autoConnect(); });

  library.watch();
  library.onChange(()=>{ ui.refresh(); });

  let scheduled=null;
  new MutationObserver(()=>{
    clearTimeout(scheduled);
    scheduled=setTimeout(attachAll,300);
  }).observe(document.documentElement,{childList:true,subtree:true});

  attachAll();
  autoConnect();
  restorePending().catch(()=>{});
})();
