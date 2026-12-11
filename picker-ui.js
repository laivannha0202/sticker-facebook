(function(root){
  'use strict';
  const LOGIC=(typeof module!=='undefined'&&module.exports)?require('./picker-logic.js'):root.StickerPickerLogic;
  const PANEL_W=330, PANEL_H=400, MAX_TILES=300;
  const ICON='<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm-3.5 7a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3zm7 0a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3zM8 14.5h8a4 4 0 0 1-8 0z"/></svg>';
  const HEART='<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 21s-7-4.4-9.5-9A5.5 5.5 0 0 1 12 6a5.5 5.5 0 0 1 9.5 6C19 16.6 12 21 12 21z"/></svg>';
  const LAUNCHER_CSS=':host{display:inline-flex}.launch{width:32px;height:32px;margin:0 2px;padding:0;border:0;border-radius:50%;background:transparent;color:#0866ff;cursor:pointer;display:inline-flex;align-items:center;justify-content:center}.launch:hover{background:rgba(8,102,255,.12)}.launch[aria-expanded=true]{background:rgba(8,102,255,.2)}.launch:focus-visible{outline:2px solid #0866ff;outline-offset:2px}';
  const CSS=`
[hidden]{display:none!important}
*{box-sizing:border-box}
.panel{position:fixed;display:none;flex-direction:column;width:${PANEL_W}px;height:${PANEL_H}px;background:#fff;color:#050505;border-radius:12px;box-shadow:0 12px 28px rgba(0,0,0,.2),0 2px 4px rgba(0,0,0,.1);overflow:hidden;font:14px/1.3 system-ui,"Segoe UI",Roboto,Arial,sans-serif;color-scheme:light}
.panel.open{display:flex}
.panel.dark{background:#242526;color:#e4e6eb;box-shadow:0 12px 28px rgba(0,0,0,.5),0 2px 4px rgba(0,0,0,.4);color-scheme:dark}
.banner{display:flex;align-items:center;gap:8px;padding:8px 12px;background:#fff4e5;color:#7a4b00;font-size:12px}
.dark .banner{background:#3d3320;color:#ffd58a}
.btn{margin-left:auto;border:0;border-radius:6px;background:#0866ff;color:#fff;padding:4px 10px;font:inherit;font-size:12px;cursor:pointer}
.searchrow{padding:8px 12px 4px}
.search{width:100%;height:34px;border:0;border-radius:17px;padding:0 12px;background:#f0f2f5;color:inherit;font:inherit;outline:none}
.dark .search{background:#3a3b3c}
.search:focus-visible{box-shadow:0 0 0 2px #0866ff}
.tabs{display:flex;align-items:center;gap:4px;padding:4px 8px;min-height:44px;border-bottom:1px solid #e4e6eb;overflow-x:auto;scrollbar-width:none}
.dark .tabs{border-color:#3e4042}
.tab,.plus{flex:0 0 auto;height:32px;min-width:32px;padding:0 8px;border:0;border-radius:8px;background:transparent;color:#65676b;font:inherit;font-size:12px;font-weight:600;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:4px}
.dark .tab,.dark .plus{color:#b0b3b8}
.tab:hover,.plus:hover{background:rgba(0,0,0,.05)}
.dark .tab:hover,.dark .plus:hover{background:rgba(255,255,255,.08)}
.tab[aria-selected=true]{background:rgba(8,102,255,.12);color:#0866ff}
.tab img{width:20px;height:20px;object-fit:contain}
.plus{margin-left:auto;font-size:18px}
button:focus-visible{outline:2px solid #0866ff;outline-offset:1px}
.body{position:relative;flex:1;min-height:0;display:flex;flex-direction:column}
.grid{flex:1;min-height:0;overflow-y:auto;display:grid;grid-template-columns:repeat(4,1fr);gap:6px;padding:8px 10px;align-content:start;scrollbar-width:thin;scrollbar-color:#bcc0c4 transparent}
.grid::-webkit-scrollbar{width:8px}
.grid::-webkit-scrollbar-thumb{background:#bcc0c4;border-radius:4px}
.tile{position:relative;aspect-ratio:1/1;border-radius:10px}
.pick{width:100%;height:100%;padding:4px;border:0;border-radius:10px;background:transparent;cursor:pointer;display:flex;align-items:center;justify-content:center}
.pick:hover:not(:disabled){background:rgba(0,0,0,.05)}
.dark .pick:hover:not(:disabled){background:rgba(255,255,255,.08)}
.pick:disabled{cursor:default;opacity:.55}
.pick img,.pick canvas{width:100%;height:100%;object-fit:contain}
.fav{position:absolute;top:2px;right:2px;width:26px;height:26px;padding:0;border:0;border-radius:50%;background:rgba(255,255,255,.92);color:#65676b;display:flex;align-items:center;justify-content:center;cursor:pointer;opacity:0;transition:opacity .15s}
.dark .fav{background:rgba(36,37,38,.92);color:#b0b3b8}
.tile:hover .fav,.tile:focus-within .fav,.fav[aria-pressed=true]{opacity:1}
.fav[aria-pressed=true]{color:#e41e3f}
.fav svg{width:16px;height:16px}
.fav:disabled{cursor:default}
.empty{margin:auto;padding:24px 16px;text-align:center;color:#65676b;font-size:13px}
.dark .empty,.dark .hint{color:#b0b3b8}
.pairing{flex:1;min-height:0;overflow-y:auto;padding:12px;display:flex;flex-direction:column;gap:8px}
.pairing h3{margin:0;font-size:15px}
.hint{margin:0;color:#65676b;font-size:12px}
.routes{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:2px}
.route{width:100%;padding:8px;border:0;border-radius:8px;background:transparent;color:inherit;text-align:left;font:inherit;cursor:pointer}
.route:hover{background:rgba(0,0,0,.05)}
.dark .route:hover{background:rgba(255,255,255,.08)}
.route small{display:block;color:#65676b;font-size:11px}
.link{align-self:flex-start;padding:4px 0;border:0;background:transparent;color:#0866ff;font:inherit;cursor:pointer}
.status{margin:0;min-height:26px;padding:4px 12px 8px;border-top:1px solid #e4e6eb;color:#65676b;font-size:12px}
.dark .status{border-color:#3e4042;color:#b0b3b8}
.status[data-tone=ok]{color:#0866ff}
.dark .status[data-tone=ok]{color:#4c9bff}
.status[data-tone=error]{color:#e41e3f}
.dark .status[data-tone=error]{color:#ff6b6b}
.status[data-tone=warn]{color:#b26a00}
.dark .status[data-tone=warn]{color:#f0b429}
`;

  function h(tag,props){
    const n=document.createElement(tag);
    if(props){
      for(const k of Object.keys(props)){
        const v=props[k];
        if(v==null) continue;
        if(k==='class') n.className=v;
        else if(k==='text') n.textContent=v;
        else if(k==='on') for(const [ev,fn] of Object.entries(v)) n.addEventListener(ev,fn);
        else if(k==='attrs') for(const [a,b] of Object.entries(v)) n.setAttribute(a,b);
        else n[k]=v;
      }
    }
    return n;
  }

  function mountLauncher(opts){
    const host=h('div',{attrs:{'data-sticker-picker-host':''}});
    const sr=host.attachShadow({mode:'closed'});
    sr.innerHTML='<style>'+LAUNCHER_CSS+'</style>';
    const button=h('button',{type:'button',class:'launch',attrs:{'aria-label':opts.label,title:opts.label,'aria-haspopup':'dialog','aria-expanded':'false'},on:{
      mousedown:e=>e.preventDefault(),
      click:e=>{e.preventDefault();opts.onClick(button);}
    }});
    button.innerHTML=ICON;
    sr.appendChild(button);
    return {host,button};
  }

  async function posterOf(url){
    const p=LOGIC.parseDataUrl(url);
    if(!p||typeof createImageBitmap!=='function') return null;
    const bin=atob(p.base64);
    const bytes=new Uint8Array(bin.length);
    for(let i=0;i<bin.length;i++) bytes[i]=bin.charCodeAt(i);
    const bmp=await createImageBitmap(new Blob([bytes],{type:p.mime}));
    const c=h('canvas',{width:96,height:96});
    const ctx=c.getContext('2d');
    const s=Math.min(96/bmp.width,96/bmp.height);
    const w=bmp.width*s, hh=bmp.height*s;
    ctx.drawImage(bmp,(96-w)/2,(96-hh)/2,w,hh);
    if(bmp.close) bmp.close();
    return c;
  }

  function create(deps){
    const host=h('div',{attrs:{'data-sticker-picker-panel':''}});
    host.style.cssText='all:initial;position:fixed;left:0;top:0;z-index:2147483646';
    const sr=host.attachShadow({mode:'closed'});
    sr.innerHTML='<style>'+CSS+'</style>';

    const state={open:false,anchor:null,tab:null,query:'',index:null,busy:false,pairing:false};
    const cache=LOGIC.boundCache(40);
    let io=null;

    const panel=h('div',{class:'panel',attrs:{role:'dialog','aria-label':'Chọn sticker'}});
    const banner=h('div',{class:'banner',hidden:true});
    const bannerText=h('span');
    const connectBtn=h('button',{type:'button',class:'btn',text:'Kết nối',on:{click:()=>deps.onConnect()}});
    banner.append(bannerText,connectBtn);

    const search=h('input',{class:'search',type:'search',placeholder:'Tìm sticker',attrs:{'aria-label':'Tìm sticker'},on:{input:()=>{state.query=search.value.trim();renderGrid();}}});
    const searchRow=h('div',{class:'searchrow'},null);
    searchRow.appendChild(search);

    const tabs=h('div',{class:'tabs',attrs:{role:'tablist','aria-label':'Nhóm sticker'}});
    const grid=h('div',{class:'grid',attrs:{role:'list','aria-label':'Danh sách sticker'}});
    const empty=h('p',{class:'empty',hidden:true});

    const pairing=h('section',{class:'pairing',hidden:true});
    const pairReason=h('p',{class:'hint'});
    const pairHint=h('p',{class:'hint'});
    const pairSearch=h('input',{class:'search',type:'search',placeholder:'Nhập tên hoặc ID Facebook',attrs:{'aria-label':'Tìm người nhận'}});
    const pairList=h('ul',{class:'routes'});
    const pairBack=h('button',{type:'button',class:'link',text:'Quay lại',on:{click:()=>hidePairing()}});
    pairing.append(h('h3',{text:'Chọn người nhận'}),pairReason,pairSearch,pairHint,pairList,pairBack);

    const bodyEl=h('div',{class:'body'});
    bodyEl.append(grid,empty,pairing);

    const status=h('p',{class:'status',attrs:{role:'status','aria-live':'polite'}});
    panel.append(banner,searchRow,tabs,bodyEl,status);
    sr.appendChild(panel);
    (document.documentElement||document.body).appendChild(host);

    function setStatus(text,tone){
      status.textContent=text||'';
      if(tone) status.dataset.tone=tone; else delete status.dataset.tone;
    }

    function place(){
      if(!state.anchor) return;
      const r=state.anchor.getBoundingClientRect();
      const p=LOGIC.popoverPlacement({
        anchor:{top:r.top,bottom:r.bottom,left:r.left,right:r.right},
        viewport:{width:window.innerWidth,height:window.innerHeight},
        size:{width:PANEL_W,height:PANEL_H}
      });
      Object.assign(panel.style,{left:p.left+'px',top:p.top+'px',width:p.width+'px',height:p.height+'px'});
      panel.dataset.placement=p.placement;
    }

    function initialTab(){
      const packs=state.index.packs||[];
      if((state.index.stickers||[]).some(s=>s.lastUsed)) return 'recent';
      return 'pack:'+(packs[0]?packs[0].id:'default');
    }

    function validTab(t){
      if(t==='recent'||t==='favorites') return true;
      if(!t||!t.startsWith('pack:')) return false;
      return (state.index.packs||[]).some(p=>'pack:'+p.id===t);
    }

    function renderTabs(){
      tabs.replaceChildren();
      const add=(key,label,content)=>{
        const selected=state.tab===key&&!state.query;
        tabs.appendChild(h('button',{type:'button',class:'tab',attrs:{role:'tab','aria-selected':String(selected),'aria-label':label,title:label},text:content||label,on:{click:()=>{
          state.tab=key; state.query=''; search.value=''; renderTabs(); renderGrid();
        }}}));
      };
      add('recent','Gần đây','🕒');
      add('favorites','Yêu thích','♥');
      for(const p of state.index.packs||[]){
        const icon=p.icon||'';
        if(icon.startsWith('data:')){
          const btn=h('button',{type:'button',class:'tab',attrs:{role:'tab','aria-selected':String(state.tab==='pack:'+p.id&&!state.query),'aria-label':p.name,title:p.name},on:{click:()=>{state.tab='pack:'+p.id;state.query='';search.value='';renderTabs();renderGrid();}}});
          btn.appendChild(h('img',{src:icon,alt:''}));
          tabs.appendChild(btn);
        } else {
          add('pack:'+p.id,p.name,icon||(p.name||'?').slice(0,1));
        }
      }
      tabs.appendChild(h('button',{type:'button',class:'plus',text:'+',attrs:{'aria-label':'Mở Studio để quản lý sticker',title:'Mở Studio'},on:{click:()=>deps.onStudio()}}));
    }

    function emptyText(){
      if(state.query) return 'Không tìm thấy sticker nào.';
      if(state.tab==='favorites') return 'Chưa có sticker yêu thích. Bấm ♥ để thêm.';
      if(state.tab==='recent') return 'Chưa có sticker nào được gửi gần đây.';
      return 'Nhóm này chưa có sticker. Mở Studio để thêm.';
    }

    function renderGrid(){
      if(!state.index||state.pairing) return;
      const q=state.query;
      const tab=q?'all':(state.tab==='recent'||state.tab==='favorites'?state.tab:'pack');
      const packId=state.tab&&state.tab.startsWith('pack:')?state.tab.slice(5):'default';
      const list=LOGIC.filterForTab(state.index.stickers||[],{tab,packId,query:q}).slice(0,MAX_TILES);
      if(io) io.disconnect();
      io=new IntersectionObserver(onIntersect,{root:grid,rootMargin:'120px'});
      grid.replaceChildren();
      for(const s of list){
        const tile=makeTile(s);
        grid.appendChild(tile);
        io.observe(tile);
      }
      empty.textContent=emptyText();
      empty.hidden=list.length>0;
      grid.hidden=false;
      grid.scrollTop=0;
    }

    function onIntersect(entries){
      for(const e of entries){
        if(!e.isIntersecting) continue;
        io.unobserve(e.target);
        loadThumb(e.target);
      }
    }

    function imgOf(url){ return h('img',{src:url,alt:'',draggable:false}); }

    function showAnimated(tile){
      if(tile.__url&&tile.__pick) tile.__pick.replaceChildren(imgOf(tile.__url));
    }
    function showPoster(tile){
      if(tile.__poster&&tile.__pick) tile.__pick.replaceChildren(tile.__poster);
    }

    async function loadThumb(tile){
      const s=tile.__sticker, pick=tile.__pick;
      try{
        let url=cache.get(s.id);
        if(!url){
          const got=await deps.library.getData([s.id]);
          url=got&&got[s.id];
          if(!url) return;
          cache.set(s.id,url);
        }
        if(!tile.isConnected) return;
        tile.__url=url;
        if(!s.animated){ pick.replaceChildren(imgOf(url)); return; }
        const poster=await posterOf(url);
        if(!tile.isConnected) return;
        if(poster){ tile.__poster=poster; pick.replaceChildren(poster); }
        else pick.replaceChildren(imgOf(url));
      }catch(err){
        setStatus('Không tải được sticker: '+(err&&err.message||err),'error');
      }
    }

    async function toggleFav(s){
      if(state.busy) return;
      try{
        await deps.library.toggleFavorite(s.id);
        await refresh();
      }catch(err){
        setStatus('Không đổi được yêu thích: '+(err&&err.message||err),'error');
      }
    }

    function makeTile(s){
      const tile=h('div',{class:'tile',attrs:{role:'listitem'}});
      tile.__sticker=s;
      const pick=h('button',{type:'button',class:'pick',attrs:{'aria-label':'Gửi sticker '+s.name,title:s.name},disabled:state.busy,on:{click:()=>{if(!state.busy) deps.onSelect(s);}}});
      tile.__pick=pick;
      const fav=h('button',{type:'button',class:'fav',attrs:{'aria-label':s.favorite?'Bỏ yêu thích '+s.name:'Yêu thích '+s.name,'aria-pressed':String(!!s.favorite)},disabled:state.busy,on:{click:e=>{e.stopPropagation();toggleFav(s);}}});
      fav.innerHTML=HEART;
      tile.addEventListener('contextmenu',e=>{e.preventDefault();toggleFav(s);});
      if(s.animated){
        const show=()=>showAnimated(tile), hide=()=>showPoster(tile);
        pick.addEventListener('pointerenter',show);
        pick.addEventListener('pointerleave',hide);
        pick.addEventListener('focus',show);
        pick.addEventListener('blur',hide);
      }
      tile.append(pick,fav);
      return tile;
    }

    function renderBanner(b){
      if(!b||b.ready){ banner.hidden=true; return; }
      banner.hidden=false;
      const by=b.connectivity&&b.connectivity.blockedBy;
      const reason=({LIGHTSPEED_SYNC_PENDING:'Đang đồng bộ hộp thư Lightspeed; chưa thể gửi.',LIGHTSPEED_SYNC_TIMEOUT:'Đồng bộ hộp thư Lightspeed hết thời gian chờ (LIGHTSPEED_SYNC_TIMEOUT); chưa thể gửi.',LIGHTSPEED_SYNC_FAILED:'Đồng bộ hộp thư Lightspeed thất bại (LIGHTSPEED_SYNC_FAILED); chưa thể gửi.',NATIVE_INCOMPATIBLE:'Thư viện native không tương thích (NATIVE_INCOMPATIBLE); chưa thể gửi.',E2EE_PENDING:'Đang kết nối E2EE; chưa thể gửi.'})[by];
      bannerText.textContent=reason||(b.phase==='connecting'?'Đang kết nối cầu nối…':(b.error?'Cầu nối chưa sẵn sàng: '+b.error:'Cầu nối chưa kết nối.'));
    }

    async function refresh(){
      if(!state.open) return;
      state.index=await deps.library.load();
      if(!validTab(state.tab)) state.tab=initialTab();
      renderTabs();
      renderGrid();
    }

    // ---- Pairing ----
    let cachedRoutes=[];
    let pairSeq=0;

    function renderPairList(routes,heading){
      pairList.replaceChildren();
      if(!routes.length){ pairHint.textContent=heading==='routes'?'Chưa có người nhận nào trong cầu nối.':'Không có kết quả.'; return; }
      pairHint.textContent=heading==='routes'?'Đã có trong cầu nối:':'Kết quả tìm kiếm:';
      for(const r of routes){
        const li=h('li');
        li.appendChild(h('button',{type:'button',class:'route',on:{click:()=>pickRoute(r)}},null));
        const btn=li.firstChild;
        btn.append(document.createTextNode(r.name||r.recipientId),h('small',{text:r.recipientId}));
        pairList.appendChild(li);
      }
    }

    async function loadRoutesView(){
      const seq=++pairSeq;
      pairHint.textContent='Đang tải danh sách…';
      try{
        const routes=await deps.getRoutes();
        if(seq!==pairSeq) return;
        cachedRoutes=routes||[];
        renderPairList(cachedRoutes,'routes');
      }catch(err){
        if(seq===pairSeq) pairHint.textContent='Không tải được danh sách: '+(err&&err.message||err);
      }
    }

    async function onPairQuery(){
      const q=pairSearch.value.trim();
      const seq=++pairSeq;
      if(!q){ renderPairList(cachedRoutes,'routes'); return; }
      if(q.length<2){ pairList.replaceChildren(); pairHint.textContent='Nhập ít nhất 2 ký tự.'; return; }
      pairHint.textContent='Đang tìm…';
      try{
        const routes=await deps.searchRoutes(q);
        if(seq!==pairSeq) return;
        renderPairList(routes||[],'search');
      }catch(err){
        if(seq===pairSeq) pairHint.textContent='Không tìm được: '+(err&&err.message||err);
      }
    }
    pairSearch.addEventListener('input',()=>{ onPairQuery(); });

    async function pickRoute(route){
      try{
        await deps.onPair(route);
        hidePairing();
        setStatus('Đã chọn '+(route.name||route.recipientId)+'. Bấm sticker để gửi.','ok');
      }catch(err){
        pairHint.textContent='Không lưu được lựa chọn: '+(err&&err.message||err);
      }
    }

    function showPairing(reason){
      state.pairing=true;
      pairReason.textContent=reason||'Chưa xác định được người nhận của cuộc trò chuyện này.';
      pairSearch.value='';
      searchRow.hidden=true; tabs.hidden=true; grid.hidden=true; empty.hidden=true;
      pairing.hidden=false;
      loadRoutesView();
      pairSearch.focus();
    }

    function hidePairing(){
      if(!state.pairing) return;
      state.pairing=false;
      pairing.hidden=true;
      searchRow.hidden=false; tabs.hidden=false;
      renderTabs();
      renderGrid();
    }

    // ---- Open / close ----
    async function open(anchor){
      state.open=true;
      state.anchor=anchor;
      state.query='';
      search.value='';
      state.pairing=false; pairing.hidden=true; searchRow.hidden=false; tabs.hidden=false;
      panel.classList.toggle('dark',LOGIC.detectDarkMode({doc:document,win:window,body:document.body}));
      panel.classList.add('open');
      anchor.setAttribute('aria-expanded','true');
      setStatus('');
      place();
      state.index=await deps.library.load();
      if(!state.open||state.anchor!==anchor) return;
      state.tab=initialTab();
      renderTabs();
      renderGrid();
      search.focus();
    }

    function close(restoreFocus){
      if(!state.open) return;
      state.open=false;
      const a=state.anchor;
      state.anchor=null;
      panel.classList.remove('open');
      if(io){ io.disconnect(); io=null; }
      if(a){
        a.setAttribute('aria-expanded','false');
        if(restoreFocus&&a.isConnected) a.focus();
      }
      state.pairing=false;
      if(deps.onClose) deps.onClose();
    }

    function setBusy(v){
      state.busy=!!v;
      for(const b of grid.querySelectorAll('.pick,.fav')) b.disabled=state.busy;
      grid.setAttribute('aria-busy',String(state.busy));
    }

    // Global dismissal: Escape, outside pointerdown, page scroll. Panel scroll is ignored.
    document.addEventListener('keydown',e=>{
      if(state.open&&e.key==='Escape'){ e.preventDefault(); e.stopPropagation(); close(true); }
    },true);
    document.addEventListener('pointerdown',e=>{
      if(!state.open) return;
      const path=e.composedPath();
      if(path.includes(host)) return;
      if(path.some(n=>n&&n.hasAttribute&&n.hasAttribute('data-sticker-picker-host'))) return;
      close(false);
    },true);
    // Facebook cuộn danh sách tin nhắn liên tục: chỉ đặt lại vị trí, không đóng popup.
    window.addEventListener('scroll',e=>{
      if(!state.open||e.target===host) return;
      place();
    },true);
    window.addEventListener('resize',()=>{ if(state.open) place(); });

    search.addEventListener('keydown',e=>{ if(e.key==='Enter'&&state.query) e.preventDefault(); });
    pairSearch.addEventListener('keydown',e=>{ if(e.key==='Escape'){ e.stopPropagation(); hidePairing(); } });

    return {
      open,
      close,
      isOpenFor:anchor=>state.open&&state.anchor===anchor,
      setStatus,
      setBusy,
      setBanner:renderBanner,
      showPairing,
      hidePairing,
      refresh,
    };
  }

  const api={mountLauncher,create,PANEL_W,PANEL_H};
  if(typeof module!=='undefined'&&module.exports) module.exports=api;
  else root.StickerPicker=api;
})(typeof globalThis!=='undefined'?globalThis:this);
