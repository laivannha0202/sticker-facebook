(()=>{
  if(document.getElementById("homemade-stickers-host"))return;
  const host=document.createElement("div");host.id="homemade-stickers-host";
  const shadow=host.attachShadow({mode:"closed"});
  shadow.innerHTML=`<style>
:host{all:initial;font:14px system-ui,sans-serif;color:#20243b}
*{box-sizing:border-box}button,input{font:inherit}button{cursor:pointer;border:0;border-radius:12px;padding:10px 13px;background:#edeaff;color:#5134b4}button:hover{filter:brightness(.95)}button:focus-visible,input:focus-visible{outline:3px solid #aa91ff;outline-offset:2px}button:disabled{opacity:.5;cursor:wait}
.launch{position:fixed;right:24px;bottom:90px;z-index:2147483646;background:#7050db;color:white;box-shadow:0 5px 24px #0003}
.panel{position:fixed;right:24px;bottom:145px;z-index:2147483647;width:370px;max-width:calc(100vw - 24px);max-height:75vh;background:#fff;border:1px solid #e7e2f3;border-radius:20px;box-shadow:0 15px 65px #24203a40;overflow-y:auto;overflow-x:hidden}
[hidden]{display:none!important}header{display:flex;align-items:center;justify-content:space-between;padding:18px}h2{font-size:18px;margin:0}small,.hint{color:#6d7185;font-size:12px}.body{padding:0 18px 18px}.row{display:flex;gap:8px;margin:12px 0;flex-wrap:wrap}input[type=search]{width:100%;padding:11px;border:1px solid #dedbea;border-radius:12px}.grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));grid-auto-flow:row;gap:9px;max-height:40vh;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;scrollbar-gutter:stable}.tile{min-width:0;position:relative;background:#f7f5fc;border-radius:14px;padding:6px}.choose{min-width:0;max-width:100%;width:100%;padding:3px;background:transparent}.choose img{max-width:100%;width:80px;height:80px;object-fit:contain}.name{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11px;color:#555}.delete{position:absolute;right:0;top:0;padding:3px 7px;background:#fff;color:#955}.status{font-size:12px;line-height:1.5;min-height:34px;margin:12px 0;white-space:pre-line}.preview{width:100%;height:180px;object-fit:contain;background:repeating-conic-gradient(#eee 0% 25%,white 0% 50%) 0/16px 16px;border-radius:12px}.primary{background:#7050db;color:white}label{display:block;margin:10px 0}.empty{text-align:center;padding:25px 5px;color:#747085}
.status:empty{display:none}#grab-stage{position:relative}#grab-stage .preview{display:block}#grab-overlay{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;touch-action:none;cursor:crosshair}
.panel.editing{width:600px;max-width:calc(100vw - 48px);bottom:24px;max-height:calc(100vh - 48px)}
.panel.editing #editor-preview{height:min(44vh,420px)}
</style>
<button class="launch" aria-expanded="false">✦ Sticker của tôi</button>
<section class="panel" hidden aria-label="Sticker của tôi">
<header><div><h2>Sticker Nhà Làm</h2><small>Một góc nhỏ, toàn ảnh của bạn.</small></div><button id="close" aria-label="Đóng">✕</button></header>
<div class="body"><div id="library"><input id="search" type="search" placeholder="Tìm sticker…" aria-label="Tìm sticker">
<div class="row"><button id="import" class="primary">＋ Thêm ảnh</button><button id="export">Sao lưu</button><button id="restore">Khôi phục</button><button id="connect-e2ee">Kết nối E2EE</button></div>
<div class="grid"></div></div>
<div id="inspect" hidden><img id="inspect-image" class="preview" alt="Kiểm tra sticker"><div class="row"><button id="inspect-dark">Nền tối</button><button id="inspect-light">Nền sáng</button><button id="inspect-grid">Ô caro</button></div><p id="alpha-info" class="hint"></p></div><div id="editor" hidden><div id="grab-stage"><img id="editor-preview" class="preview" alt="Ảnh đang chỉnh"><canvas id="grab-overlay" aria-label="Khoanh vùng chủ thể" tabindex="0"></canvas></div><div class="row"><select id="grab-mode" aria-label="Công cụ GrabCut"><option value="rect">Khoanh vùng</option><option value="keep">Giữ</option><option value="erase">Xóa</option></select><button id="grab-clear">Xóa nét sửa</button></div><label>Tên sticker <input id="name" maxlength="80"></label>
<label>Độ nhạy tách nền <input id="tolerance" type="range" min="5" max="150" value="45"></label>
<p class="hint">Kéo khung bao trọn chủ thể. Dùng Giữ/Xóa để sửa, rồi bấm GrabCut.</p>
<div class="row"><button id="remove-grab" class="primary" disabled>GrabCut</button><button id="remove-ai">Tách nền AI</button><button id="remove">Tách nền trơn</button><button id="reset">Ảnh gốc</button></div>
<div class="row"><button id="save" class="primary">Lưu sticker</button><button id="cancel">Hủy</button></div></div>
<p class="status" role="status" aria-live="polite"></p>
<input id="files" type="file" accept="image/png,image/jpeg,image/webp" multiple hidden>
<input id="backup" type="file" accept=".json,application/json" hidden></div></section>`;
  document.documentElement.append(host);
  const $=s=>shadow.querySelector(s), status=message=>{
    $(".status").textContent=message;
    if($("#send-feedback"))$("#send-feedback").textContent=message;
  };
  let stickers=[],pending=[],draft=null,original=null,target=null,busy=false,recipientWatcher=null,sendInProgress=false,stickerRequest=0;
  const preparedStickers=new Map();
  const resolvedChats=new Map();
  function prepareSticker(sticker){
    if(preparedStickers.has(sticker.data))return preparedStickers.get(sticker.data);
    const preparing=(async()=>{
      const img=await load(sticker.data),canvas=document.createElement("canvas");canvas.width=512;canvas.height=512;
      const scale=Math.min(480/img.width,480/img.height),w=img.width*scale,h=img.height*scale;
      canvas.getContext("2d").drawImage(img,(512-w)/2,(512-h)/2,w,h);
      const data=canvas.toDataURL("image/webp",1);
      if(!data.startsWith("data:image/webp;base64,"))throw Error("Trình duyệt chưa xuất được WebP.");
      return data.split(",")[1];
    })();
    if(preparedStickers.size>=32)preparedStickers.delete(preparedStickers.keys().next().value);
    preparedStickers.set(sticker.data,preparing);
    preparing.catch(()=>preparedStickers.delete(sticker.data));
    return preparing;
  }
  const visible=e=>!!(e&&e.isConnected&&e.getClientRects().length);
  document.addEventListener("focusin",e=>{
    const el=e.target.closest?.('[contenteditable="true"][role="textbox"]');
    if(el)target=el;
  },true);
  function toggle(open){$(".panel").hidden=!open;$(".launch").setAttribute("aria-expanded",String(open));}
  $(".launch").onclick=()=>toggle($(".panel").hidden);
  $("#close").onclick=()=>toggle(false);
  shadow.addEventListener("keydown",e=>{if(e.key==="Escape")toggle(false);});
  function render(){
    const grid=$(".grid");grid.replaceChildren();
    const query=$("#search").value.toLocaleLowerCase();
    const matches=stickers.filter(s=>s.name.toLocaleLowerCase().includes(query));
    if(!matches.length){const p=document.createElement("p");p.className="empty";p.textContent=stickers.length?"Không tìm thấy.":"Thêm ảnh đầu tiên của bạn ✨";grid.append(p);}
    for(const sticker of matches){
      const tile=document.createElement("div");tile.className="tile";
      const select=document.createElement("button");select.className="choose";select.title="Gửi ngay vào chat hiện tại: "+sticker.name;
      const img=document.createElement("img");img.src=sticker.data;img.alt=sticker.name;
      const name=document.createElement("span");name.className="name";name.textContent=sticker.name;
      select.append(img,name);select.onclick=()=>attach(sticker);
      select.onpointerenter=()=>prepareSticker(sticker).catch(()=>{});
      select.oncontextmenu=e=>{e.preventDefault();attach(sticker,true);};
      const del=document.createElement("button");del.className="delete";del.textContent="×";del.title="Xóa "+sticker.name;
      del.onclick=async()=>{if(busy)return;try{await persist(stickers.filter(s=>s.id!==sticker.id));status("Đã xóa sticker.");}catch(e){status(e.message);}};
      tile.append(select,del);grid.append(tile);
    }
  }
  async function persist(next){
    if(new TextEncoder().encode(JSON.stringify(next)).length>8_000_000)throw Error("Thư viện gần đầy (8 MB). Hãy sao lưu và xóa bớt ảnh.");
    await chrome.storage.local.set({stickers:next});stickers=next;render();
  }
  $("#search").oninput=render;
  $("#connect-e2ee").onclick=()=>chrome.runtime.sendMessage({type:"bridge-settings"}).catch(error=>status(error.message));
  let connectionTimer=null;
  async function autoConnect(){
    clearTimeout(connectionTimer);
    let delay=5000;
    if(document.hidden)return;
    try{
      const reply=await chrome.runtime.sendMessage({type:"bridge-auto-connect"});
      const button=$("#connect-e2ee");
      button.hidden=!!(reply.ok&&reply.data.ready);
      button.textContent=reply.ok&&reply.data.phase==='connecting'?"Đang kết nối…":"Kết nối";
      button.title=reply.ok?(reply.data.error||reply.data.phase):reply.error;
      delay=reply.ok&&reply.data.phase==='connecting'?1000:reply.ok&&reply.data.ready?20000:5000;
    }catch{}
    finally{connectionTimer=setTimeout(autoConnect,delay);}
  }
  autoConnect();
  window.addEventListener('pagehide',()=>clearTimeout(connectionTimer),{once:true});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)autoConnect();});
  function read(file){return new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(Error("Không đọc được ảnh."));r.readAsDataURL(file);});}
  function load(src){return new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>resolve(img);img.onerror=()=>reject(Error("Ảnh không hợp lệ."));img.src=src;});}
  let grabRect=null,grabStrokes=[],grabDrag=null;
  const grabCanvas=$("#grab-overlay");
  function drawGrabcut(){
    const ctx=grabCanvas.getContext('2d');ctx.clearRect(0,0,grabCanvas.width,grabCanvas.height);
    ctx.lineWidth=Math.max(1,grabCanvas.width/160);
    if(grabRect){ctx.strokeStyle='#8050ee';ctx.strokeRect(...grabRect);}
    for(const stroke of grabStrokes){ctx.fillStyle=stroke.keep?'#15b875aa':'#f34b69aa';ctx.beginPath();ctx.arc(stroke.x,stroke.y,4,0,Math.PI*2);ctx.fill();}
    const valid=grabRect&&grabRect[2]>=2&&grabRect[3]>=2&&grabRect[2]*grabRect[3]<grabCanvas.width*grabCanvas.height;
    $('#remove-grab').disabled=busy||!valid;
    $('#remove-grab').textContent=busy?'Đang xử lý…':valid?'GrabCut':'Kéo khung chọn trước';
    $('#remove-grab').title=valid?'Tách nền trong khung đã chọn':'Kéo một hình chữ nhật bao quanh chủ thể; chừa một phần nền ngoài khung. Một đường thẳng chưa đủ để tách nền.';
  }
  function grabPoint(event){
    const box=grabCanvas.getBoundingClientRect(),scale=Math.min(box.width/grabCanvas.width,box.height/grabCanvas.height);
    const left=(box.width-grabCanvas.width*scale)/2,top=(box.height-grabCanvas.height*scale)/2;
    return {x:Math.max(0,Math.min(grabCanvas.width-1,Math.round((event.clientX-box.left-left)/scale))),y:Math.max(0,Math.min(grabCanvas.height-1,Math.round((event.clientY-box.top-top)/scale)))};
  }
  function grabMove(event){
    if(!grabDrag||busy)return;
    const point=grabPoint(event);
    if(grabDrag.mode==='rect'){
      const x=Math.min(grabDrag.x,point.x),y=Math.min(grabDrag.y,point.y);
      grabRect=[x,y,Math.abs(point.x-grabDrag.x)+1,Math.abs(point.y-grabDrag.y)+1];
    }else if(grabStrokes.length<2500){grabStrokes.push({...point,keep:grabDrag.mode==='keep'});}
    drawGrabcut();
  }
  grabCanvas.onpointerdown=event=>{
    if(busy||!original)return;
    const point=grabPoint(event);grabDrag={...point,mode:$('#grab-mode').value};
    if(grabDrag.mode==='rect'){grabRect=null;grabStrokes=[];}
    draft=original;$('#editor-preview').src=original;grabCanvas.setPointerCapture(event.pointerId);grabMove(event);
  };
  grabCanvas.onpointermove=grabMove;
  grabCanvas.onpointerup=event=>{grabMove(event);grabDrag=null;if(grabCanvas.hasPointerCapture(event.pointerId))grabCanvas.releasePointerCapture(event.pointerId);};
  grabCanvas.onpointercancel=()=>{grabDrag=null;};
  $('#grab-clear').onclick=()=>{if(!busy){grabStrokes=[];drawGrabcut();}};
  async function normalize(src){
    const img=await load(src);
    if(img.naturalWidth*img.naturalHeight>40_000_000)throw Error("Ảnh quá lớn, hãy giảm kích thước trước.");
    const c=document.createElement("canvas");const scale=Math.min(1,512/Math.max(img.naturalWidth,img.naturalHeight));
    c.width=Math.max(1,Math.round(img.naturalWidth*scale));c.height=Math.max(1,Math.round(img.naturalHeight*scale));
    c.getContext("2d").drawImage(img,0,0,c.width,c.height);return c.toDataURL("image/png");
  }
  async function next(){
    draft=null;original=null;
    while(pending.length){
      const file=pending.shift();
      try{
        if(file.size>15_000_000||!/^image\/(png|jpeg|webp)$/.test(file.type))throw Error("Chỉ nhận PNG/JPEG/WebP tối đa 15 MB.");
        original=await normalize(await read(file));draft=original;
        $("#name").value=file.name.replace(/\.[^.]+$/,"").slice(0,80);
        $(".panel").classList.add('editing');
        $("#editor-preview").src=draft;$("#editor").hidden=false;$("#library").hidden=true;
        const grabImage=await load(original);grabCanvas.width=grabImage.width;grabCanvas.height=grabImage.height;grabRect=null;grabStrokes=[];grabDrag=null;$('#grab-mode').value='rect';drawGrabcut();
        status(pending.length?("Còn "+pending.length+" ảnh chờ xử lý."):"Bạn có thể giữ nguyên ảnh PNG trong suốt.");return;
      }catch(e){status(file.name+": "+e.message);}
    }
    $("#editor").hidden=true;$("#library").hidden=false;$(".panel").classList.remove('editing');$(".panel").scrollTop=0;
  }
  $("#import").onclick=()=>$("#files").click();
  $("#files").onchange=async e=>{
    if(!e.target.files.length)return;
    ++stickerRequest;clearInterval(recipientWatcher);
    $("#inspect").hidden=true;
    if($("#fallback"))$("#fallback").hidden=true;
    pending=Array.from(e.target.files);e.target.value="";
    await next();$(".panel").scrollTop=0;
  };
  $("#remove").onclick=async()=>{
    if(busy||!original)return;busy=true;$("#remove").disabled=true;
    try{
      const img=await load(original),c=document.createElement("canvas");c.width=img.width;c.height=img.height;
      const ctx=c.getContext("2d");ctx.drawImage(img,0,0);const pixels=ctx.getImageData(0,0,c.width,c.height);
      pixels.data.set(StickerPixels.removeEdgeBackground(pixels.data,c.width,c.height,Number($("#tolerance").value),{softness:12}));
      ctx.putImageData(pixels,0,0);draft=c.toDataURL("image/png");$("#editor-preview").src=draft;status("Đã tách nền trơn. Có thể đổi độ nhạy và thử lại.");
    }catch(e){status(e.message);}finally{busy=false;$("#remove").disabled=false;}
  };
  $("#remove-ai").onclick=async()=>{
    if(busy||!original)return;
    busy=true;const source=original;
    for(const id of ['remove-ai','remove','reset','remove-grab'])$('#'+id).disabled=true;
    status("Đang tách nền AI trên máy…");
    try{
      const reply=await chrome.runtime.sendMessage({type:'remove-background',image:source});
      if(!reply.ok)throw Error(reply.error);
      if(original!==source)throw Error("Ảnh đã thay đổi. Hãy thử lại với ảnh hiện tại.");
      await load(reply.data.image);
      draft=reply.data.image;$("#editor-preview").src=draft;status("");
    }catch(error){status("Chưa tách được nền AI: "+error.message+". Ảnh gốc vẫn được giữ.");}
    finally{busy=false;for(const id of ['remove-ai','remove','reset'])$('#'+id).disabled=false;drawGrabcut();}
  };
  $('#remove-grab').onclick=async()=>{
    if(busy||!original||!grabRect)return;
    const source=original,rect=[...grabRect],strokes=grabStrokes.map(stroke=>({...stroke}));busy=true;
    $('#remove-grab').textContent='Đang xử lý…';
    for(const id of ['remove-grab','remove-ai','remove','reset'])$('#'+id).disabled=true;
    status('Đang tách nền GrabCut…');
    try{
      const reply=await chrome.runtime.sendMessage({type:'remove-background',method:'grabcut',image:source,rect,strokes});
      if(!reply.ok)throw Error(reply.error);
      if(original!==source)throw Error('Ảnh đã thay đổi.');
      await load(reply.data.image);draft=reply.data.image;$('#editor-preview').src=draft;status('');
    }catch(error){status('Chưa tách được GrabCut: '+error.message);}
    finally{busy=false;for(const id of ['remove-ai','remove','reset'])$('#'+id).disabled=false;drawGrabcut();}
  };
  $("#reset").onclick=()=>{draft=original;$("#editor-preview").src=draft;};
  $("#cancel").onclick=()=>{if(!busy)next();};
  $("#save").onclick=async()=>{
    if(busy||!draft)return;busy=true;$("#save").disabled=true;
    try{await persist([...stickers,{id:crypto.randomUUID(),name:$("#name").value.trim()||"Sticker",data:draft}]);await next();status("Đã lưu sticker.");}
    catch(e){status(e.message);}finally{busy=false;$("#save").disabled=false;}
  };
  function download(blob,name){
    const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
  }
  $("#export").onclick=()=>download(new Blob([JSON.stringify({version:1,stickers})],{type:"application/json"}),"sticker-nha-lam.json");
  $("#restore").onclick=()=>$("#backup").click();
  $("#backup").onchange=async e=>{
    const file=e.target.files[0];e.target.value="";if(!file||busy)return;busy=true;
    try{
      if(file.size>8_000_000)throw Error("Bản sao lưu quá lớn.");
      const pack=JSON.parse(await file.text());
      if(pack.version!==1||!Array.isArray(pack.stickers)||pack.stickers.length>500)throw Error("Sai định dạng sao lưu.");
      const restored=[];
      for(const s of pack.stickers){
        if(typeof s.name!=="string"||typeof s.data!=="string"||!s.data.startsWith("data:image/png;base64,"))throw Error("Sticker trong bản sao lưu không hợp lệ.");
        restored.push({id:crypto.randomUUID(),name:s.name.slice(0,80),data:await normalize(s.data)});
      }
      await persist([...stickers,...restored]);status("Đã khôi phục "+restored.length+" sticker.");
    }catch(e){status(e.message);}finally{busy=false;}
  };
  async function inspect(src){
    const img=await load(src),c=document.createElement("canvas");c.width=img.width;c.height=img.height;
    const ctx=c.getContext("2d");ctx.drawImage(img,0,0);
    const rgba=ctx.getImageData(0,0,c.width,c.height).data;
    let transparent=0;for(let i=3;i<rgba.length;i+=4)if(rgba[i]<255)transparent++;
    $("#inspect").hidden=false;$("#inspect-image").src=src;
    $("#alpha-info").textContent=transparent
      ? "PNG có độ trong suốt: "+(transparent/(c.width*c.height)*100).toFixed(1)+"% pixel. Nếu sau gửi mới xuất hiện nền trắng, cần kiểm tra ảnh Messenger đã nhận."
      : "PNG này chưa có pixel trong suốt. Hãy tách nền và lưu lại trước khi gửi.";
    return transparent;
  }
  for(const [id,bg] of [["dark","#18191a"],["light","#ffffff"],["grid",""]]){
    $("#inspect-"+id).onclick=()=>{$("#inspect-image").style.background=bg;};
  }
  async function attach(sticker,setupOnly=false){
    if(sendInProgress){status("Đang gửi sticker, vui lòng đợi kết quả.");return;}
    const request=++stickerRequest,clickedPath=location.pathname;
    try{
      const {routeBindings:knownBindings={}}=await chrome.storage.local.get({routeBindings:{}});
      const clickedThread=clickedPath.match(/^\/(?:e2ee\/)?t\/(\d+)/)?.[1];
      if(!setupOnly&&clickedThread){
        // Only profile links in the active conversation header/info panel.
        // Never inspect message links or the left-hand conversation list.
        const links=[];
        for(const anchor of document.querySelectorAll('[role="main"] a[href], [role="complementary"] a[href]')){
          if(!visible(anchor))continue;
          const main=anchor.closest('[role="main"]'),box=anchor.getBoundingClientRect();
          const inHeader=main&&box.top<main.getBoundingClientRect().top+110;
          const inInfo=!!anchor.closest('[role="complementary"]');
          if(inHeader||inInfo)links.push(anchor.href);
        }
        const identity=ChatRecipient.uniqueIdentity(links);
        if(identity){
          const cacheKey=clickedThread+':'+JSON.stringify(identity);
          let resolved=resolvedChats.get(cacheKey);
          if(!resolved){status('Đang nhận diện người trong khung chat…');resolved=await chrome.runtime.sendMessage({type:'bridge-resolve-chat',threadId:clickedThread,identity});if(resolved.ok)resolvedChats.set(cacheKey,resolved);}
          if(request!==stickerRequest||location.pathname!==clickedPath)return;
          if(resolved.ok)knownBindings[clickedThread]=resolved.data.recipientId;
          else if(!knownBindings[clickedThread])status(resolved.error);
        }
      }
      if(!setupOnly&&clickedThread&&knownBindings[clickedThread]){
        sendInProgress=true;
        try{
          const webp=await prepareSticker(sticker);
          if(request!==stickerRequest||location.pathname!==clickedPath)throw Error("Bạn đã đổi khung chat. Chưa gửi sticker.");
          status("Đang gửi…");
          const reply=await chrome.runtime.sendMessage({type:"bridge-sticker",threadId:clickedThread,recipientId:knownBindings[clickedThread],webp});
          if(!reply.ok)throw Error(reply.error);
          const {routeBindings={}}=await chrome.storage.local.get({routeBindings:{}});
          routeBindings[clickedThread]=knownBindings[clickedThread];await chrome.storage.local.set({routeBindings});
          status("");
        }catch(error){status("Chưa xác nhận gửi: "+error.message+". Không tự gửi lại; kiểm tra chat trước khi thử lại. Chuột phải vào sticker để đổi người nhận.");}
        finally{sendInProgress=false;}
        return;
      }
      clearInterval(recipientWatcher);
      const blob=await(await fetch(sticker.data)).blob();
      await inspect(sticker.data);
      let fallback=$("#fallback");
      if(!fallback){fallback=document.createElement("div");fallback.id="fallback";fallback.className="row";$(".body").append(fallback);}
      fallback.hidden=false;fallback.replaceChildren();
      const copy=document.createElement("button");copy.textContent="Sao chép PNG";
      copy.onclick=async()=>{try{await navigator.clipboard.write([new ClipboardItem({"image/png":blob})]);status("Đã sao chép. Bấm ô chat và nhấn Ctrl+V. PNG gốc có trong suốt nhưng Messenger có thể xử lý lại khi gửi.");}catch{status("Không sao chép được. Hãy tải PNG rồi kéo vào cuộc trò chuyện.");}};
      const save=document.createElement("button");save.textContent="Tải PNG gốc";save.onclick=()=>download(blob,"sticker.png");fallback.append(copy,save);
      const e2ee=document.createElement("button");e2ee.className="primary";e2ee.disabled=true;e2ee.textContent="Chọn người nhận trước khi gửi";
      let sendingSticker=false;
      const routeSelect=document.createElement("select");routeSelect.setAttribute("aria-label","Người nhận E2EE");routeSelect.style.maxWidth="100%";
      const placeholder=document.createElement("option");placeholder.value="";placeholder.textContent="Chưa chọn người nhận E2EE";routeSelect.append(placeholder);
      const routeButton=document.createElement("button");routeButton.textContent="Chọn người nhận E2EE";
      const activeThread=()=>location.pathname.match(/^\/(?:e2ee\/)?t\/(\d+)/)?.[1];
      let currentWebThread=activeThread(),selectionForThread=null;
      const recipientLabel=document.createElement("p");recipientLabel.className="hint";
      const updateRecipientLabel=()=>{
        const selected=!!routeSelect.value&&selectionForThread===currentWebThread;
        recipientLabel.textContent=selected?"Khung chat hiện tại → "+routeSelect.selectedOptions[0].textContent:"Khung chat này chưa được ghép người nhận. Chọn đúng tài khoản trong danh sách một lần; extension sẽ ghi nhớ sau khi gửi.";
        e2ee.disabled=sendingSticker||!selected;
        e2ee.textContent=sendingSticker?"Đang gửi…":selected?"Gửi vào chat hiện tại":"Chọn người nhận trước khi gửi";
      };
      routeSelect.onchange=()=>{selectionForThread=currentWebThread;updateRecipientLabel();};
      async function showRoutes(routes){
        routeSelect.replaceChildren(placeholder);
        for(const route of routes){const option=document.createElement("option");option.value=route.recipientId;option.textContent=route.name+" ("+route.recipientId+")";routeSelect.append(option);}
        const {routeBindings={}}=await chrome.storage.local.get({routeBindings:{}});
        const saved=routeBindings[currentWebThread];
        if(saved&&routes.some(route=>route.recipientId===saved))routeSelect.value=saved;
        selectionForThread=currentWebThread;updateRecipientLabel();
      }
      routeButton.onclick=async()=>{
        routeButton.disabled=true;status("Đang đọc danh sách người nhận E2EE…");
        try{
          const response=await chrome.runtime.sendMessage({type:"bridge-routes"});if(!response.ok)throw Error(response.error);
          await showRoutes(response.data.routes);
          status(response.data.routes.length?"Chọn đúng người nhận trong danh sách, rồi bấm Gửi sticker E2EE. Lần gửi thành công sẽ được ghi nhớ.":"Chưa có người nhận đã lưu. Nhập tên hoặc ID Facebook để tìm chủ động, không cần đợi tin nhắn mới.");
        }catch(error){status(error.message);}finally{routeButton.disabled=false;}
      };
      fallback.append(recipientLabel,routeButton,routeSelect);
      async function refreshCurrentChat(){
        const next=activeThread();
        if(next===currentWebThread)return;
        currentWebThread=next;selectionForThread=null;routeSelect.value="";recipientQuery.value="";updateRecipientLabel();
        fallback.hidden=false;$("#inspect").hidden=false;
        await routeButton.onclick();
      }
      const recipientQuery=document.createElement("input");recipientQuery.placeholder="Tên hoặc ID Facebook người nhận";recipientQuery.setAttribute("aria-label","Tìm người nhận");recipientQuery.maxLength=100;recipientQuery.style.width="100%";
      const searchRecipient=document.createElement("button");searchRecipient.textContent="Tìm người nhận (không cần tin nhắn mới)";
      searchRecipient.onclick=async()=>{
        searchRecipient.disabled=true;status("Đang tìm người nhận…");
        try{
          const response=await chrome.runtime.sendMessage({type:"bridge-search",query:recipientQuery.value.trim()});if(!response.ok)throw Error(response.error);
          await showRoutes(response.data.routes);
          status(response.data.routes.length?"Chọn đúng tên và ID trong kết quả trước khi gửi. Người trùng tên có thể là tài khoản khác.":"Chưa tìm thấy. Thử ID số trong liên kết hồ sơ Facebook; ID cuộc trò chuyện Messenger không phải ID Facebook.");
        }catch(error){status(error.message);}finally{searchRecipient.disabled=false;}
      };
      fallback.append(recipientQuery,searchRecipient);
      const initialRoutes=routeButton.onclick();
      recipientWatcher=setInterval(refreshCurrentChat,400);
      e2ee.onclick=async()=>{
        if(e2ee.disabled||sendInProgress)return;
        const threadId=location.pathname.match(/^\/(?:e2ee\/)?t\/(\d+)/)?.[1];
        if(!threadId){status("Hãy mở cuộc trò chuyện tại messenger.com trước.");return;}
        if(threadId!==currentWebThread||selectionForThread!==threadId){await refreshCurrentChat();status("Đã đổi khung chat. Đang cập nhật người nhận; bấm gửi lại khi tên người nhận đúng.");return;}
        const recipientId=routeSelect.value;
        if(!recipientId){status("Bấm Chọn người nhận E2EE, rồi chọn đúng tên người cần gửi.");return;}
        const recipientName=routeSelect.selectedOptions[0].textContent;
        sendingSticker=true;sendInProgress=true;updateRecipientLabel();
        try{
          const webp=await prepareSticker(sticker);
          if(activeThread()!==threadId)throw Error("Bạn đã chuyển khung chat trong lúc chuẩn bị ảnh. Chưa gửi sticker.");
          status("Đang gửi sticker đến "+recipientName+"…");
          const reply=await chrome.runtime.sendMessage({type:"bridge-sticker",threadId,recipientId,webp});
          if(!reply.ok)throw Error(reply.error);
          const {routeBindings={}}=await chrome.storage.local.get({routeBindings:{}});
          routeBindings[threadId]=recipientId;
          await chrome.storage.local.set({routeBindings});
          status("");
          return true;
        }catch(error){status("Chưa xác nhận gửi sticker: "+error.message+". Nếu lỗi thời gian chờ, kiểm tra chat trước khi thử lại để tránh gửi trùng.");}
        finally{sendingSticker=false;sendInProgress=false;updateRecipientLabel();}
      };
      fallback.append(e2ee);
      const sendFeedback=document.createElement("p");sendFeedback.id="send-feedback";sendFeedback.className="status";sendFeedback.setAttribute("role","status");sendFeedback.setAttribute("aria-live","polite");fallback.append(sendFeedback);
      await initialRoutes;
      if(request!==stickerRequest)return;
      if(location.pathname!==clickedPath){status("Bạn đã đổi khung chat. Chưa gửi; hãy bấm sticker trong chat muốn gửi.");return;}
      if(routeSelect.value&&knownBindings[currentWebThread]===routeSelect.value&&!e2ee.disabled){
        fallback.hidden=true;$("#inspect").hidden=true;
        const sent=await e2ee.onclick();
        if(!sent)fallback.hidden=false;
      }else{
        status("Chọn người nhận cho khung chat này một lần, rồi bấm Gửi vào chat hiện tại. Những lần sau chỉ cần bấm sticker.");
      }

    }catch(e){status("Không đưa được ảnh vào chat: "+e.message);}
  }
  chrome.storage.onChanged.addListener((changes,area)=>{if(area==="local"&&changes.stickers){stickers=changes.stickers.newValue||[];render();}});
  chrome.storage.local.get({stickers:[]}).then(data=>{stickers=data.stickers;render();}).catch(e=>status("Không tải được thư viện: "+e.message));
})();
