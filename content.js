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
      if(!reply||!reply.ok) throw Error((reply&&reply.error)||'Không có phản hồi từ cầu nối.');
      return reply.data;
    });
  }

  const isMessenger=()=>/(^|\.)messenger\.com$/.test(location.hostname);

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
  function snapshot(composer){
    const loc=location;
    const threadId=LOGIC.threadIdFromPath(loc.pathname);
    if(threadId){
      const identity=ChatRecipient.uniqueIdentity(LOGIC.pageHeaderLinks(document))||null;
      const identityKey=LOGIC.identityKey(identity);
      return {surface:'page',url:loc.href,threadId,identity,identityKey,contextKey:LOGIC.contextKey({threadId})};
    }
    if(LOGIC.isFacebookPopupSurface(loc)){
      const root=popupRootFor(composer);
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
    let r=resolvedCache.get(key);
    if(!r){
      try{
        const data=await call({type:'bridge-resolve-chat',threadId:snap.threadId,identity:snap.identity});
        r={ok:true,recipientId:String(data.recipientId)};
        resolvedCache.set(key,r);
      }catch(err){
        r={ok:false,error:err.message};
      }
    }
    return r;
  }

  async function planFor(snap){
    const resolved=await resolveFor(snap);
    const {routeBindings={}}=await chrome.storage.local.get({routeBindings:{}});
    const bindKey=snap.surface==='popup'?(snap.identityKey?'popup:'+snap.identityKey:null):snap.threadId;
    const stored=bindKey?routeBindings[bindKey]:null;
    let routes=null;
    if(snap.surface==='page'&&!snap.identityKey&&!stored){
      try{ routes=(await call({type:'bridge-routes'})).routes; }catch{ routes=[]; }
    }
    return LOGIC.planSend({surface:snap.surface,threadId:snap.threadId,identityKey:snap.identityKey,resolved,stored,routes});
  }

  async function staticWebp(url){
    const p=LOGIC.parseDataUrl(url);
    if(!p) throw Error('Định dạng sticker không hỗ trợ.');
    const bin=atob(p.base64);
    const bytes=new Uint8Array(bin.length);
    for(let i=0;i<bin.length;i++) bytes[i]=bin.charCodeAt(i);
    const bmp=await createImageBitmap(new Blob([bytes],{type:p.mime}));
    const canvas=document.createElement('canvas');
    canvas.width=512; canvas.height=512;
    const ctx=canvas.getContext('2d');
    const s=Math.min(480/bmp.width,480/bmp.height);
    const w=bmp.width*s, h=bmp.height*s;
    ctx.drawImage(bmp,(512-w)/2,(512-h)/2,w,h);
    bmp.close();
    const out=LOGIC.parseDataUrl(canvas.toDataURL('image/webp',1));
    if(!out) throw Error('Trình duyệt không xuất được WebP.');
    return out.base64;
  }

  async function stickerWebp(sticker){
    const data=await library.getData([sticker.id]);
    const url=data&&data[sticker.id];
    if(!url) throw Error('Không đọc được dữ liệu sticker.');
    if(!sticker.animated) return staticWebp(url);
    const p=LOGIC.parseDataUrl(url);
    if(!p||p.mime!=='image/webp') throw Error('Sticker động không phải WebP.');
    return p.base64;
  }

  async function deliver(sticker,session){
    const before=snapshot(session.composer);
    const plan=await planFor(before);
    if(plan.kind==='message'){ session.ui.setStatus(plan.text,'error'); return; }
    if(plan.kind==='pair'){ session.pairKey=plan.key; session.ui.showPairing(plan.reason); return; }

    session.ui.setStatus('Đang gửi…');
    const webp=await stickerWebp(sticker);

    const after=snapshot(session.composer);
    if(!LOGIC.shouldAllowSend(before,after)||after.identityKey!==before.identityKey){
      session.ui.setStatus('Khung chat đã thay đổi. Chưa gửi sticker; hãy chọn lại trong chat hiện tại.','error');
      return;
    }

    const requestId=LOGIC.makeRequestId(()=>crypto.randomUUID());
    try{
      await call({type:'bridge-sticker',threadId:plan.threadId,surface:surfaceOf(before),recipientId:plan.recipientId,requestId,webp});
    }catch(err){
      session.ui.setStatus('Chưa xác nhận gửi: '+err.message+'. Kiểm tra chat trước khi thử lại để tránh gửi trùng.','error');
      return;
    }
    try{
      await library.markUsed(sticker.id);
    }catch{}
    session.ui.setStatus('Đã gửi','ok');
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
    routeBindings[session.pairKey]=String(route.recipientId);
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
  }

  function attachAll(){
    for(const h of document.querySelectorAll('[data-sticker-picker-host]')){
      if(!h.__composer||!h.__composer.isConnected) h.remove();
    }
    for(const composer of document.querySelectorAll(COMPOSER)){
      if(!LOGIC.isVisible(composer)) continue;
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
})();
