(function(root){
  const THREAD_RE=/^\/(?:messages\/)?(?:e2ee\/)?t\/(\d+)/;
  const NO_PROFILE_TEXT='Chưa nhận diện được hồ sơ trong cửa sổ chat này. Chưa gửi sticker.';
  const GROUP_TEXT='Chat nhóm: chỉ gửi được sau khi cầu nối đã nhận tin nhắn trong nhóm này';
  const NO_THREAD_TEXT='Mở một cuộc trò chuyện để gửi sticker.';
  function threadIdFromPath(pathname){
    const m=String(pathname||'').match(THREAD_RE);
    return m?m[1]:null;
  }
  function isThreadSurfacePath(pathname){
    return !!threadIdFromPath(pathname);
  }
  function contextKey(ctx){
    if(!ctx) return null;
    if(ctx.threadId) return 'thread:'+ctx.threadId;
    if(ctx.surface==='facebook-popup' && ctx.recipientId) return 'popup:'+ctx.recipientId;
    return null;
  }
  function identityKey(identity){
    if(!identity) return null;
    if(identity.userId) return String(identity.userId);
    if(identity.username) return '@'+String(identity.username).toLowerCase();
    return null;
  }
  function normalizeText(s){ return String(s||'').toLocaleLowerCase().normalize('NFC').trim(); }
  function matchesQuery(sticker,query){
    const q=normalizeText(query);
    if(!q) return true;
    return normalizeText(sticker&&sticker.name).includes(q);
  }
  function sortByRecent(stickers){
    return (stickers||[]).slice().sort((a,b)=>(b.lastUsed||0)-(a.lastUsed||0)||(b.createdAt||0)-(a.createdAt||0));
  }
  // Tabs: 'recent' | 'favorites' | 'pack' (with packId) | 'all'. Newest first (createdAt) within a tab.
  function filterForTab(stickers,opts){
    const tab=(opts&&opts.tab)||'all';
    const query=(opts&&opts.query)||'';
    const packId=(opts&&opts.packId)||'default';
    let list=(stickers||[]).filter(s=>matchesQuery(s,query));
    if(tab==='recent') list=sortByRecent(list).filter(s=>s.lastUsed);
    else if(tab==='favorites') list=list.filter(s=>s.favorite).sort((a,b)=>(b.lastUsed||0)-(a.lastUsed||0)||(b.createdAt||0)-(a.createdAt||0));
    else if(tab==='pack') list=list.filter(s=>(s.packId||'default')===packId).sort((a,b)=>(b.createdAt||0)-(a.createdAt||0));
    else list=list.slice().sort((a,b)=>(b.createdAt||0)-(a.createdAt||0));
    return list;
  }
  function hasClass(el,name){
    return !!(el&&el.classList&&el.classList.contains&&el.classList.contains(name));
  }
  function detectDarkMode(env){
    try{
      const doc=env&&env.doc;
      const win=env&&env.win;
      const body=(env&&env.body)||(doc&&doc.body);
      const de=doc&&doc.documentElement;
      if(hasClass(de,'__fb-dark-mode')||hasClass(body,'__fb-dark-mode')) return true;
      const themeOf=el=>(el&&el.getAttribute)?el.getAttribute('data-theme'):null;
      const dt=themeOf(de)||themeOf(body);
      if(typeof dt==='string'){
        const v=dt.toLowerCase();
        if(v.includes('dark')) return true;
        if(v.includes('light')) return false;
      }
      const bg=(win&&body&&win.getComputedStyle)?win.getComputedStyle(body).backgroundColor:'';
      const m=/rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)(?:[\s,/]+([\d.]+))?/.exec(bg||'');
      // Fully transparent body background carries no information: fall through to the media query.
      if(m&&!(m[4]!==undefined&&+m[4]===0)){
        const lum=(+m[1]*299 + +m[2]*587 + +m[3]*114)/1000;
        return lum < 96;
      }
      if(win&&win.matchMedia) return !!win.matchMedia('(prefers-color-scheme: dark)').matches;
    }catch{}
    return false;
  }
  function createSendGuard(){
    let inFlight=false;
    return {
      get inFlight(){ return inFlight; },
      async run(fn){
        if(inFlight) return {ok:false,blocked:true};
        inFlight=true;
        try{ return {ok:true,value:await fn()}; }
        finally{ inFlight=false; }
      }
    };
  }
  function makeRequestId(randomUUID){
    if(typeof randomUUID==='function') return randomUUID();
    return 'r'+Date.now().toString(36)+Math.random().toString(36).slice(2,10);
  }
  function shouldAllowSend(before,after){
    if(!before||!after) return false;
    if(before.url!==after.url) return false;
    if(!before.contextKey||!after.contextKey) return false;
    return before.contextKey===after.contextKey;
  }
  function isVisible(el){
    return !!(el && el.isConnected && el.getClientRects && el.getClientRects().length);
  }
  function pageHeaderLinks(doc,visibleFn){
    const links=[];
    const vis=visibleFn||isVisible;
    if(!doc||!doc.querySelectorAll) return links;
    for(const anchor of doc.querySelectorAll('[role="main"] a[href], [role="complementary"] a[href]')){
      if(!vis(anchor)) continue;
      const main=anchor.closest && anchor.closest('[role="main"]');
      const box=anchor.getBoundingClientRect?anchor.getBoundingClientRect():{top:0};
      const mainBox=main&&main.getBoundingClientRect?main.getBoundingClientRect():{top:0};
      const inHeader=!!(main&&box.top<mainBox.top+110);
      const inInfo=!!(anchor.closest && anchor.closest('[role="complementary"]'));
      if(inHeader||inInfo) links.push(anchor.href);
    }
    return links;
  }
  function popupHeaderLinks(root,visibleFn){
    // Profile links inside popup's own header only. Never scan message bodies or conversation list.
    const links=[];
    const vis=visibleFn||isVisible;
    if(!root||!root.querySelectorAll) return links;
    for(const a of root.querySelectorAll('a[href]')){
      if(!vis(a)) continue;
      const box=a.getBoundingClientRect?a.getBoundingClientRect():null;
      const rbox=root.getBoundingClientRect?root.getBoundingClientRect():{top:0,bottom:99999};
      const inTop = box ? (box.top >= rbox.top - 10 && box.top <= rbox.top + 140) : false;
      const inMsg = !!(a.closest && (a.closest('[role="row"]')||a.closest('[role="grid"]')||a.closest('[data-scope="messages_table"]')||a.closest('[role="log"]')));
      const inComposer = !!(a.closest && a.closest('[contenteditable="true"]'));
      if(inTop && !inMsg && !inComposer) links.push(a.href);
    }
    return links;
  }
  // A floating chat window is narrow and tall-ish; anything larger is page chrome.
  function isChatWindowSize(rect){
    if(!rect) return false;
    return rect.width>=200 && rect.width<=520 && rect.height>=200 && rect.height<=900;
  }
  function boundCache(max){
    const cap=Math.max(1,max||120);
    const map=new Map();
    return {
      get(k){ if(!map.has(k)) return undefined; const v=map.get(k); map.delete(k); map.set(k,v); return v; },
      set(k,v){ if(map.has(k)) map.delete(k); map.set(k,v); while(map.size>cap) map.delete(map.keys().next().value); },
      has(k){ return map.has(k); },
      delete(k){ return map.delete(k); },
      clear(){ map.clear(); },
      get size(){ return map.size; }
    };
  }
  function pickContextFromLocation(loc){
    const url=String((loc&&loc.href)||'');
    const pathname=String((loc&&loc.pathname)||'');
    const threadId=threadIdFromPath(pathname);
    if(threadId) return {kind:'page-thread',threadId,url,pathname};
    return {kind:'unknown',threadId:null,url,pathname};
  }
  function isFacebookPopupSurface(loc){
    const host=String((loc&&loc.hostname)||'');
    const path=String((loc&&loc.pathname)||'');
    return (host==='www.facebook.com'||host==='facebook.com') && !threadIdFromPath(path);
  }
  // Group chats have no unique profile identity. They are only sendable when the bridge already routes that thread.
  function groupRouteFor(routes,threadId){
    if(!threadId||!Array.isArray(routes)) return false;
    return routes.some(r=>r&&String(r.recipientId)===String(threadId));
  }
  // Decide how a send from one composer is delivered. Pure: callers supply what they looked up.
  // input.surface: 'page' | 'popup' | 'none'
  // input.resolved: {ok:true,recipientId} | {ok:false,error} | null (not attempted)
  // input.stored: recipient id remembered in routeBindings for this conversation, or null
  // input.routes: bridge routes (only consulted for group-style threads without identity)
  function planSend(input){
    const {surface,threadId,identityKey:key,resolved,stored,routes}=input||{};
    const reason=resolved&&!resolved.ok?(resolved.error||''):'';
    if(surface==='popup'){
      if(!key) return {kind:'message',text:NO_PROFILE_TEXT};
      if(resolved&&resolved.ok) return {kind:'send',threadId:null,recipientId:String(resolved.recipientId)};
      if(stored) return {kind:'send',threadId:null,recipientId:String(stored)};
      return {kind:'pair',key:'popup:'+key,reason:reason||'Chưa liên kết người nhận cho cửa sổ chat này.'};
    }
    if(surface!=='page'||!threadId) return {kind:'message',text:NO_THREAD_TEXT};
    if(resolved&&resolved.ok) return {kind:'send',threadId,recipientId:String(resolved.recipientId)};
    if(stored) return {kind:'send',threadId,recipientId:String(stored)};
    if(!key){
      if(groupRouteFor(routes,threadId)) return {kind:'send',threadId,recipientId:null};
      return {kind:'message',text:GROUP_TEXT+'.'};
    }
    return {kind:'pair',key:threadId,reason:reason||'Chưa xác minh được người nhận trong cuộc trò chuyện này.'};
  }
  // Places a popover of `size` next to `anchor`: above when it fits (or there is more room), else below; clamped to viewport.
  function popoverPlacement(opts){
    const margin=opts.margin==null?8:opts.margin, gap=opts.gap==null?8:opts.gap;
    const vw=opts.viewport.width, vh=opts.viewport.height, a=opts.anchor;
    const w=Math.max(0,Math.min(opts.size.width,vw-2*margin));
    const h=Math.max(0,Math.min(opts.size.height,vh-2*margin));
    const spaceAbove=a.top-margin, spaceBelow=vh-a.bottom-margin;
    const fitsAbove=spaceAbove>=h+gap, fitsBelow=spaceBelow>=h+gap;
    const placement=fitsAbove?'above':fitsBelow?'below':(spaceAbove>=spaceBelow?'above':'below');
    const rawTop=placement==='above'?a.top-gap-h:a.bottom+gap;
    const top=Math.min(Math.max(rawTop,margin),Math.max(margin,vh-margin-h));
    const left=Math.min(Math.max(a.right-w,margin),Math.max(margin,vw-margin-w));
    return {left,top,width:w,height:h,placement};
  }
  function parseDataUrl(url){
    const m=/^data:(image\/(?:png|webp|gif));base64,([A-Za-z0-9+/=]+)$/.exec(String(url||''));
    return m?{mime:m[1],base64:m[2]}:null;
  }
  // ---- Theo dõi lần gửi (SendJob) trong Picker ----
  // Mã lỗi cho biết bridge CHƯA tạo job (chắc chắn chưa gọi native) — chỉ những mã này mới được coi là "chưa gửi".
  const NOT_STARTED=new Set(['BRIDGE_STALE','BRIDGE_NOT_PAIRED','NATIVE_VERSION_MISMATCH','NATIVE_INCOMPATIBLE','LIGHTSPEED_SYNC_PENDING','LIGHTSPEED_SYNC_TIMEOUT','LIGHTSPEED_SYNC_FAILED','E2EE_PENDING','NOT_CONNECTED','SEND_BUSY','PRIOR_SEND_UNKNOWN','DUPLICATE_RECENT','BAD_REQUEST_ID','REQUEST_ID_CONFLICT','PERSIST_FAILED']);
  const UNKNOWN_CODES=new Set(['SEND_UNKNOWN','SEND_RESPONSE_TIMEOUT','SEND_ACK_TIMEOUT','NATIVE_NO_RESPONSE','BRIDGE_UNREACHABLE','BRIDGE_TIMEOUT','BRIDGE_BAD_RESPONSE','BRIDGE_RESTARTED']);
  function sendErrorKind(code){
    if(NOT_STARTED.has(code)) return 'not-started';
    if(code==='SEND_PENDING') return 'active';
    if(!code||UNKNOWN_CODES.has(code)) return 'unknown';
    return 'failed';
  }
  // Chuyển trạng thái job của bridge thành {kind,tone,text}. kind: active (native còn chạy), unknown (chưa rõ), submitted, verified, failed.
  function describeJob(job){
    const id=String(job&&job.requestId||'').slice(0,8);
    const stage=job&&job.stage;
    if(stage==='preparing'||stage==='pending'||stage==='sending') return {kind:'active',tone:'warn',text:'Đang gửi… (mã '+id+'). Chưa có xác nhận; đừng gửi lại.'};
    if(stage==='unknown') return {kind:'unknown',tone:'warn',text:'Chưa xác định'+(job.code?' ('+job.code+')':'')+' (mã '+id+'): sticker CÓ THỂ đã tới. Kiểm tra cuộc trò chuyện trước khi gửi lại.'};
    if(stage==='submitted') return {kind:'submitted',tone:'ok',text:'Đã gửi lệnh lên Meta (mã '+id+'); chưa tự xác minh người nhận đã thấy.'};
    if(stage==='verified') return {kind:'verified',tone:'ok',text:'Bạn đã xác nhận sticker hiển thị (mã '+id+').'};
    if(stage==='failed') return {kind:'failed',tone:'error',text:'Gửi thất bại'+(job.code?' ('+job.code+')':'')+': '+(job.message||'')};
    return {kind:'unknown',tone:'warn',text:'Chưa rõ trạng thái lần gửi (mã '+id+'). Kiểm tra cuộc trò chuyện.'};
  }
  // Lần gửi đang theo dõi (pending) có chặn lần gửi mới không? Đang chạy: chặn mọi sticker. Chưa xác định: chặn cùng sticker + cùng cuộc trò chuyện.
  function pendingBlocks(pending,job,next){
    if(!pending) return false;
    const view=describeJob(job||{requestId:pending.requestId,stage:'unknown'});
    if(view.kind==='active') return true;
    if(view.kind==='unknown') return pending.stickerId===next.stickerId&&pending.contextKey===next.contextKey;
    return false;
  }
  const api={threadIdFromPath,isThreadSurfacePath,contextKey,identityKey,normalizeText,matchesQuery,sortByRecent,filterForTab,detectDarkMode,createSendGuard,makeRequestId,shouldAllowSend,isVisible,pageHeaderLinks,popupHeaderLinks,isChatWindowSize,boundCache,pickContextFromLocation,isFacebookPopupSurface,groupRouteFor,planSend,popoverPlacement,parseDataUrl,sendErrorKind,describeJob,pendingBlocks,NO_PROFILE_TEXT,GROUP_TEXT,NO_THREAD_TEXT};
  if(typeof module!=='undefined'&&module.exports) module.exports=api;
  else root.StickerPickerLogic=api;
})(typeof globalThis!=='undefined'?globalThis:this);
