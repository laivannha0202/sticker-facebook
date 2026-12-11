(function(){
  const $=s=>document.querySelector(s);
  const $$=s=>document.querySelectorAll(s);
  const statusEl=$('#createStatus');
  const bridgeStateEl=$('#bridgeState');
  function setStatus(msg,isErr){ statusEl.textContent=msg||''; statusEl.style.color=isErr?'#dc2626':''; }
  // Bridge state check (library works offline)
  async function refreshBridge(){
    try{
      const r=await chrome.runtime.sendMessage({type:'bridge-auto-connect'});
      if(chrome.runtime.lastError)throw new Error(chrome.runtime.lastError.message);
      const d=r&&r.ok?r.data:r;
      if(d&&d.ready){bridgeStateEl.textContent='Bridge đã sẵn sàng';bridgeStateEl.style.borderColor='green';}
      else {bridgeStateEl.textContent='Bridge: '+(d?.phase||'chưa kết nối')+(d?.error?(' — '+d.error):'');bridgeStateEl.style.borderColor='';}
    }catch(e){bridgeStateEl.textContent='Không kiểm tra được bridge: '+(e&&e.message||e);bridgeStateEl.style.borderColor='';}
  }
  refreshBridge();
  // Tabs
  function showTab(which){
    const isCreate=which==='create';
    $('#panel-create').hidden=!isCreate;$('#panel-lib').hidden=isCreate;
    $('#tab-create').classList.toggle('active',isCreate);$('#tab-lib').classList.toggle('active',!isCreate);
    $('#tab-create').setAttribute('aria-selected',String(isCreate));$('#tab-lib').setAttribute('aria-selected',String(!isCreate));
    if(!isCreate) renderLibrary();
  }
  $('#tab-create').onclick=()=>showTab('create');
  $('#tab-lib').onclick=()=>showTab('lib');
  // Preview bg toggle
  $$('input[name="bgmode"]').forEach(r=>r.onchange=()=>{
    const wrap=$('#previewWrap');wrap.className='preview-wrap';
    if(r.value==='grid')wrap.classList.add('bg-grid');if(r.value==='dark')wrap.classList.add('bg-dark');if(r.value==='light')wrap.classList.add('bg-light');
  });
  // State
  let frames=[]; // {imgBitmapOrCanvasData: {w,h,canvas}, delayMs, sourceCanvas}
  let frameIdx=0, playing=false, playTimer=null;
  let crop={x:0,y:0,w:0,h:0}; // in source pixel coords of current frame base
  let zoom=1, rot=0, flipH=false;
  let lastExportedWebp=null, lastExportedMeta=null;
  const MAX_FRAMES=150, MAX_SRC_MB=100, MAX_CLIP_S=10;

  function clamp(v,a,b){return Math.max(a,Math.min(b,v));}
  function hexToRgb(hex){const m=hex.replace('#','');return {r:parseInt(m.slice(0,2),16),g:parseInt(m.slice(2,4),16),b:parseInt(m.slice(4,6),16),a:255};}
  function canvasFromImageBitmap(bm){
    const c=document.createElement('canvas');c.width=bm.displayWidth||bm.width;c.height=bm.displayHeight||bm.height;
    const ctx=c.getContext('2d');ctx.drawImage(bm,0,0);return c;
  }
  async function loadImageFile(file){
    const url=URL.createObjectURL(file);
    try{
      const bm=await createImageBitmap(await fetch(url).then(r=>r.blob()));
      const c=canvasFromImageBitmap(bm);bm.close&&bm.close();
      frames=[{srcCanvas:c,delayMs:80}];frameIdx=0;initCrop();renderPreview();
    }finally{URL.revokeObjectURL(url);}
  }
  async function loadGifFile(file){
    if(typeof ImageDecoder==='undefined'){setStatus('Trình duyệt không hỗ trợ ImageDecoder cho GIF động.',true);return loadImageFile(file);}
    const buf=await file.arrayBuffer();
    try{
      const dec=new ImageDecoder({type:file.type||'image/gif',data:buf});
      await dec.tracks.ready;const track=dec.tracks.selectedTrack;
      const count=track?track.frameCount:1;
      const limit=Math.min(count,MAX_FRAMES);
      frames=[];
      for(let i=0;i<limit;i++){
        const res=await dec.decode({frameIndex:i});
        const bm=res.image;const c=canvasFromImageBitmap(bm);
        const durMs=bm.duration?(bm.duration/1000):80;
        bm.close();
        frames.push({srcCanvas:c,delayMs:Math.max(20,Math.round(durMs||80))});
      }
      dec.close();
      frameIdx=0;initCrop();renderPreview();
      setStatus(`Đã nạp GIF ${frames.length} khung.`); 
    }catch(e){setStatus('Không đọc được GIF: '+(e.message||e),true);}
  }
  async function loadAnimatedWebpFile(file){
    if(typeof ImageDecoder==='undefined'){setStatus('Trình duyệt không hỗ trợ ImageDecoder cho WebP động.',true);return loadImageFile(file);}
    const buf=await file.arrayBuffer();
    try{
      const dec=new ImageDecoder({type:'image/webp',data:buf});
      await dec.tracks.ready;const track=dec.tracks.selectedTrack;
      const count=track?track.frameCount:1;
      const limit=Math.min(count,MAX_FRAMES);
      frames=[];
      for(let i=0;i<limit;i++){
        const res=await dec.decode({frameIndex:i});
        const bm=res.image;const c=canvasFromImageBitmap(bm);
        const durMs=bm.duration?(bm.duration/1000):80;
        bm.close();
        frames.push({srcCanvas:c,delayMs:Math.max(20,Math.round(durMs||80))});
      }
      dec.close();
      frameIdx=0;initCrop();renderPreview();
      setStatus(`Đã nạp WebP động ${frames.length} khung.`);
    }catch(e){setStatus('Không đọc được WebP động: '+(e.message||e),true);}
  }
  // Tua video tới t; bỏ qua nếu đã ở đúng vị trí (không có sự kiện seeked).
  function seekTo(video,t){
    return new Promise(res=>{
      if(Math.abs(video.currentTime-t)<0.001){res();return;}
      video.addEventListener('seeked',res,{once:true});
      video.currentTime=t;
    });
  }
  async function loadVideoFile(file){
    if(file.size>MAX_SRC_MB*1024*1024){setStatus('Video quá lớn (>100 MB).',true);return;}
    const url=URL.createObjectURL(file);
    const video=document.createElement('video');
    video.muted=true;video.playsInline=true;video.preload='auto';video.src=url;
    await new Promise((res,rej)=>{video.onloadedmetadata=res;video.onerror=()=>rej(new Error('Không đọc được video'));});
    // WebM từ MediaRecorder thường có duration = Infinity: tua tới cuối để Chromium tính thời lượng thật.
    if(!isFinite(video.duration)){await seekTo(video,1e101);await seekTo(video,0);}
    const dur=Math.min(video.duration||0,MAX_CLIP_S);
    const fps=clamp(parseInt($('#fps').value,10)||12,8,30);
    const total=Math.min(MAX_FRAMES,Math.max(1,Math.floor(dur*fps)));
    frames=[];setStatus(`Đang trích ${total} khung từ video…`);
    for(let i=0;i<total;i++){
      const t=(dur>0)?(i*dur/Math.max(1,total-1)):0;
      await seekTo(video,Math.min(t,video.duration||t));
      const c=document.createElement('canvas');c.width=video.videoWidth||256;c.height=video.videoHeight||256;
      c.getContext('2d').drawImage(video,0,0,c.width,c.height);
      frames.push({srcCanvas:c,delayMs:Math.round(1000/fps)});
    }
    URL.revokeObjectURL(url);
    frameIdx=0;initCrop();renderPreview();
    setStatus(`Đã trích ${frames.length} khung (≤${MAX_CLIP_S}s, ${fps}fps).`);
  }
  function initCrop(){
    if(!frames.length){crop={x:0,y:0,w:0,h:0};return;}
    const c=frames[frameIdx]?.srcCanvas;if(!c)return;
    const s=Math.min(c.width,c.height);
    crop={x:Math.floor((c.width-s)/2),y:Math.floor((c.height-s)/2),w:s,h:s};
  }
  function currentSrc(){return frames[frameIdx]?.srcCanvas||null;}
  function applyTransformsToCanvas(src){
    let w=src.width,h=src.height;
    // account for rotation 90 steps
    const rotSteps=((rot%360)+360)%360;
    const swap=rotSteps===90||rotSteps===270;
    const dw=swap?h:w,dh=swap?w:h;
    const c=document.createElement('canvas');c.width=dw;c.height=dh;
    const ctx=c.getContext('2d');
    ctx.save();
    ctx.translate(dw/2,dh/2);
    ctx.rotate(rotSteps*Math.PI/180);
    if(flipH)ctx.scale(-1,1);
    ctx.drawImage(src,-w/2,-h/2);
    ctx.restore();
    return c;
  }
  // Vùng hiển thị = vùng cắt thu nhỏ theo zoom (zoom lớn hơn 1 phóng to vùng giữa). Xem trước và xuất dùng chung.
  function visibleRect(transformed){
    const cx=clamp(Math.round(crop.x),0,Math.max(0,transformed.width-1));
    const cy=clamp(Math.round(crop.y),0,Math.max(0,transformed.height-1));
    const cw=Math.max(1,Math.min(crop.w,transformed.width-cx));
    const ch=Math.max(1,Math.min(crop.h,transformed.height-cy));
    const w=Math.min(transformed.width,Math.max(1,Math.round(cw/zoom)));
    const h=Math.min(transformed.height,Math.max(1,Math.round(ch/zoom)));
    return {x:clamp(cx+Math.round((cw-w)/2),0,transformed.width-w),y:clamp(cy+Math.round((ch-h)/2),0,transformed.height-h),w,h};
  }
  function renderPreview(){
    const pCanvas=$('#previewCanvas');
    const ctx=pCanvas.getContext('2d');
    ctx.clearRect(0,0,pCanvas.width,pCanvas.height);
    const src=currentSrc();
    if(!src){$('#frameInfo').textContent='Chưa có khung';return;}
    const transformed=applyTransformsToCanvas(src);
    const r=visibleRect(transformed);
    const scale=Math.min(pCanvas.width/r.w,pCanvas.height/r.h);
    const dw=r.w*scale,dh=r.h*scale;
    const ox=(pCanvas.width-dw)/2,oy=(pCanvas.height-dh)/2;
    ctx.save();
    ctx.imageSmoothingEnabled=true;
    ctx.drawImage(transformed,r.x,r.y,r.w,r.h,ox,oy,dw,dh);
    ctx.restore();
    ctx.strokeStyle='rgba(37,99,235,0.8)';ctx.lineWidth=2;
    ctx.strokeRect(ox,oy,dw,dh);
    $('#frameInfo').textContent=`Khung ${frames.length?frameIdx+1:0}/${frames.length}`;
    if(frames[frameIdx])$('#frameDelay').value=frames[frameIdx].delayMs||80;
  }
  // Kéo trên xem trước để di chuyển vùng cắt; tọa độ CSS được quy đổi sang px canvas.
  let dragCrop=false, dragStart=null;
  const pvCanvas=$('#previewCanvas');
  pvCanvas.addEventListener('pointerdown',e=>{
    if(!frames.length)return;
    dragCrop=true;dragStart={x:e.clientX,y:e.clientY,cx:crop.x,cy:crop.y};
    pvCanvas.setPointerCapture(e.pointerId);
  });
  pvCanvas.addEventListener('pointermove',e=>{
    if(!dragCrop||!frames.length)return;
    const transformed=applyTransformsToCanvas(currentSrc());
    const r=visibleRect(transformed);
    const k=pvCanvas.width/pvCanvas.getBoundingClientRect().width;
    const scale=Math.min(pvCanvas.width/r.w,pvCanvas.height/r.h);
    const dx=(e.clientX-dragStart.x)*k/scale;
    const dy=(e.clientY-dragStart.y)*k/scale;
    crop.x=clamp(Math.round(dragStart.cx-dx),0,Math.max(0,transformed.width-crop.w));
    crop.y=clamp(Math.round(dragStart.cy-dy),0,Math.max(0,transformed.height-crop.h));
    renderPreview();
  });
  pvCanvas.addEventListener('pointerup',e=>{dragCrop=false;try{pvCanvas.releasePointerCapture(e.pointerId);}catch{}});
  pvCanvas.addEventListener('pointercancel',()=>{dragCrop=false;});
  $('#zoom').oninput=e=>{zoom=parseFloat(e.target.value)||1;renderPreview();};
  $('#btnRotate').onclick=()=>{rot=(rot+90)%360;renderPreview();};
  $('#btnFlipH').onclick=()=>{flipH=!flipH;renderPreview();};
  $('#btnPrev').onclick=()=>{if(!frames.length)return;frameIdx=Math.max(0,frameIdx-1);renderPreview();};
  $('#btnNext').onclick=()=>{if(!frames.length)return;frameIdx=Math.min(frames.length-1,frameIdx+1);renderPreview();};
  $('#btnAutoSquare').onclick=()=>{initCrop();renderPreview();};
  $('#speed').oninput=e=>{$('#speedVal').textContent=(parseFloat(e.target.value)||1).toFixed(2)+'x';};
  $('#btnDelFrame').onclick=()=>{
    if(frames.length<=1){setStatus('Cần ít nhất 1 khung.',true);return;}
    frames.splice(frameIdx,1);if(frameIdx>=frames.length)frameIdx=frames.length-1;renderPreview();
  };
  $('#applyDelay').onclick=()=>{
    if(!frames[frameIdx])return;
    frames[frameIdx].delayMs=clamp(parseInt($('#frameDelay').value,10)||80,20,2000);
    setStatus('Đã cập nhật độ trễ khung.');
  };
  function stopPlay(){playing=false;if(playTimer){clearTimeout(playTimer);playTimer=null;} $('#btnPlay').textContent='Phát';}
  function stepPlay(){
    if(!playing||!frames.length)return;
    frameIdx=(frameIdx+1)%frames.length;
    renderPreview();
    const sp=clamp(parseFloat($('#speed').value)||1,0.25,4);
    const d=Math.max(20,Math.round((frames[frameIdx]?.delayMs||80)/sp));
    playTimer=setTimeout(stepPlay,d);
  }
  $('#btnPlay').onclick=()=>{
    if(!frames.length)return;
    if(playing){stopPlay();return;}
    playing=true;$('#btnPlay').textContent='Tạm dừng';stepPlay();
  };
  // File loading
  const dz=$('#dropzone');const fi=$('#fileInput');
  dz.onclick=()=>fi.click();
  dz.onkeydown=e=>{if(e.key==='Enter'||e.key===' ')fi.click();};
  dz.ondragover=e=>{e.preventDefault();dz.classList.add('drag');};
  dz.ondragleave=()=>dz.classList.remove('drag');
  dz.ondrop=async e=>{
    e.preventDefault();dz.classList.remove('drag');
    const f=e.dataTransfer.files&&e.dataTransfer.files[0];if(f)handleFile(f);
  };
  fi.onchange=()=>{const f=fi.files&&fi.files[0];if(f)handleFile(f);fi.value='';};
  function resetExport(){lastExportedWebp=null;lastExportedMeta=null;$('#exportInfo').textContent='';}
  async function handleFile(f){
    stopPlay();resetExport();$('#trimStart').value='0';$('#trimEnd').value='';setStatus('Đang nạp…');
    try{
      if(f.size>MAX_SRC_MB*1024*1024){setStatus('Tệp quá lớn (>100 MB).',true);return;}
      const t=f.type;
      if(t==='image/gif'){await loadGifFile(f);setStatus('Đã nạp '+f.name);return;}
      if(t==='image/webp'){
        // try animated first
        await loadAnimatedWebpFile(f).catch(()=>loadImageFile(f));setStatus('Đã nạp '+f.name);
        return;
      }
      if(t.startsWith('video/')){await loadVideoFile(f);setStatus('Đã nạp '+f.name);return;}
      if(t.startsWith('image/')){await loadImageFile(f);setStatus('Đã nạp '+f.name);return;}
      setStatus('Định dạng không hỗ trợ: '+t,true);
    }catch(e){setStatus('Lỗi nạp tệp: '+(e.message||e),true);console.error(e);}
  }
  function getCroppedTransformedCanvas(src){
    const transformed=applyTransformsToCanvas(src);
    const r=visibleRect(transformed);
    const c=document.createElement('canvas');c.width=r.w;c.height=r.h;
    c.getContext('2d').drawImage(transformed,r.x,r.y,r.w,r.h,0,0,r.w,r.h);
    return c;
  }
  async function buildExportFrames(){
    const outSize=clamp(parseInt($('#outSize').value,10)||512,128,512);
    const outlinePx=Math.max(0,Math.floor(parseInt($('#outline').value,10)||0));
    const outlineCol=hexToRgb($('#outlineColor').value||'#ffffff');
    const cornerPx=clamp(parseInt($('#cornerRadius').value,10)||0,0,256);
    // build timeline
    const baseFrames=frames.map(f=>({delayMs:f.delayMs||80,src:f.srcCanvas}));
    const t=StudioFrames.buildTimeline(baseFrames,{
      trimStart:parseInt($('#trimStart').value,10)||0,
      trimEnd:$('#trimEnd').value?parseInt($('#trimEnd').value,10):null,
      reverse:$('#reverse').checked,
      pingpong:$('#pingpong').checked,
      speed:parseFloat($('#speed').value)||1,
      fps:parseInt($('#fps').value,10)||null
    });
    if(!t.frames.length)throw new Error('Không có khung nào.');
    if(t.frames.length>MAX_FRAMES)throw new Error('Quá 150 khung.');
    const pngs=[],delays=[];
    for(const f of t.frames){
      let c=getCroppedTransformedCanvas(f.src);
      // resize to outSize x outSize (square)
      const sq=document.createElement('canvas');sq.width=outSize;sq.height=outSize;
      const sctx=sq.getContext('2d');
      sctx.clearRect(0,0,outSize,outSize);
      const sc=Math.min(outSize/c.width,outSize/c.height);
      const dw=c.width*sc,dh=c.height*sc;
      sctx.drawImage(c,(outSize-dw)/2,(outSize-dh)/2,dw,dh);
      if(outlinePx>0){
        const id=sctx.getImageData(0,0,outSize,outSize);
        const out=StudioFrames.outlineAlpha(id.data,outSize,outSize,outlinePx,outlineCol);
        sctx.putImageData(new ImageData(out,outSize,outSize),0,0);
      }
      if(cornerPx>0){
        const cd=sctx.getImageData(0,0,outSize,outSize);
        sctx.putImageData(new ImageData(StudioFrames.roundCornerAlpha(cd.data,outSize,outSize,cornerPx),outSize,outSize),0,0);
      }
      // convert to PNG dataURL
      const dataUrl=await new Promise(res=>sq.toBlob(b=>{const r=new FileReader();r.onload=()=>res(r.result);r.readAsDataURL(b);},'image/png'));
      pngs.push(dataUrl);delays.push(f.delayMs);
    }
    return {pngs,delays,animated:pngs.length>1};
  }
  $('#btnExportWebp').onclick=async()=>{
    if(!frames.length){setStatus('Chưa có khung nào.',true);return;}
    setStatus('Đang xuất qua bridge /encode…');
    try{
      const {pngs,delays,animated}=await buildExportFrames();
      const quality=clamp(parseInt($('#webpQ').value,10)||90,10,100);
      const lossless=$('#webpLossless').checked;
      const r=await chrome.runtime.sendMessage({type:'bridge-call',path:'/encode',method:'POST',body:{frames:pngs,delays:animated?delays:[80],quality,lossless,maxBytes:1000000}});
      if(chrome.runtime.lastError)throw new Error(chrome.runtime.lastError.message);
      if(!r||!r.ok)throw new Error((r&&r.error)||'Lỗi encode');
      const data=r.data;
      const bytes=b64ToBytes(data.webp);
      // verify with WebpInfo
      const ab=bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);
      let meta;
      try{meta=WebpInfo.parseWebp(ab);}catch(e){throw new Error('WebP không hợp lệ: '+e.message);}
      lastExportedWebp=bytes;lastExportedMeta={...data,...meta};
      const warn=(data.bytes||bytes.length)>999000?' ⚠ gần/qua 1MB':''; 
      $('#exportInfo').textContent=`Kích thước: ${bytes.length} bytes, animated=${meta.animated}, alpha=${meta.alpha}, frames=${meta.frames||data.frames||pngs.length}, ${data.width}x${data.height}. quality=${data.quality||quality}${warn}`;
      setStatus('Xuất xong. Bạn có thể tải hoặc lưu vào thư viện.');
    }catch(e){setStatus('Lỗi xuất: '+(e.message||e),true);console.error(e);}
  };
  function b64ToBytes(b64){
    const bin=atob(b64);const arr=new Uint8Array(bin.length);
    for(let i=0;i<bin.length;i++)arr[i]=bin.charCodeAt(i);
    return arr;
  }
  $('#btnDownloadWebp').onclick=()=>{
    if(!lastExportedWebp){setStatus('Chưa có WebP để tải. Hãy xuất trước.',true);return;}
    const blob=new Blob([lastExportedWebp],{type:'image/webp'});
    const a=document.createElement('a');a.href=URL.createObjectURL(blob);
    a.download=(($('#stickerName').value||'sticker').replace(/[^a-zA-Z0-9._-]+/g,'_')||'sticker')+'.webp';
    a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  };
  $('#btnSaveLib').onclick=async()=>{
    if(!lastExportedWebp){setStatus('Chưa có WebP. Hãy xuất trước.',true);return;}
    const name=($('#stickerName').value||'Sticker').trim()||'Sticker';
    const packId=$('#packSelect').value||'default';
    try{
      // convert bytes to dataURL
      const blob=new Blob([lastExportedWebp],{type:'image/webp'});
      const dataUrl=await new Promise(res=>{const r=new FileReader();r.onload=()=>res(r.result);r.readAsDataURL(blob);});
      await StickerLibrary.add({name,dataUrl,animated:!!(lastExportedMeta&&lastExportedMeta.animated),w:lastExportedMeta?.width||512,h:lastExportedMeta?.height||512,packId});
      setStatus('Đã lưu vào thư viện.');
      await refreshPacksUI();await renderLibrary();
    }catch(e){setStatus('Lỗi lưu: '+(e.message||e),true);}
  };

  $('#btnImportWebp').onclick=()=>$('#importWebpInput').click();
  $('#importWebpInput').onchange=async e=>{
    const f=e.target.files&&e.target.files[0];if(!f)return;
    try{
      const buf=await f.arrayBuffer();
      const ab=buf.buffer.slice(buf.byteOffset,buf.byteOffset+buf.byteLength);
      const meta=WebpInfo.parseWebp(ab);
      if(meta.width>512||meta.height>512)throw new Error('WebP lớn hơn 512×512.');
      if(buf.byteLength>1000000)throw new Error('WebP lớn hơn 1,000,000 bytes.');
      const dataUrl='data:image/webp;base64,'+btoa(String.fromCharCode(...new Uint8Array(ab)));
      const name=prompt('Tên sticker:',f.name.replace(/\.webp$/i,''))||f.name.replace(/\.webp$/i,'');
      await StickerLibrary.add({name,dataUrl,animated:!!meta.animated,w:meta.width,h:meta.height,packId:$('#packSelect').value||'default'});
      setStatus('Đã thêm WebP vào thư viện.');
      await renderLibrary();
    }catch(e){setStatus('Lỗi nhập WebP: '+(e.message||e),true);}
    e.target.value='';
  };
  // Background removal
  // Gộp cắt/xoay/lật/zoom vào mọi khung rồi đặt lại vùng cắt đầy đủ, để thao tác ảnh sau không áp hình học hai lần.
  function bakeGeometry(){
    for(const f of frames)f.srcCanvas=getCroppedTransformedCanvas(f.srcCanvas);
    rot=0;flipH=false;zoom=1;$('#zoom').value='1';
    initCrop();
  }
  function letterboxSquare(c,outSize){
    const sq=document.createElement('canvas');sq.width=outSize;sq.height=outSize;
    const sctx=sq.getContext('2d');
    const sc=Math.min(outSize/c.width,outSize/c.height),dw=c.width*sc,dh=c.height*sc;
    sctx.drawImage(c,(outSize-dw)/2,(outSize-dh)/2,dw,dh);
    return sq;
  }
  // Tách nền trơn cục bộ, áp cho mọi khung (các khung dùng chung vùng cắt).
  function applyPlainEdgeRemoval(){
    if(!frames.length)throw new Error('Chưa có khung.');
    const outSize=clamp(parseInt($('#outSize').value,10)||512,128,512);
    bakeGeometry();
    for(const f of frames){
      const sq=letterboxSquare(f.srcCanvas,outSize);
      const sctx=sq.getContext('2d');
      const id=sctx.getImageData(0,0,outSize,outSize);
      const out=StickerPixels.removeEdgeBackground(id.data,outSize,outSize,28,{softness:6});
      sctx.putImageData(new ImageData(out,outSize,outSize),0,0);
      f.srcCanvas=sq;
    }
    initCrop();renderPreview();
  }
  $('#btnBgPlain').onclick=()=>{
    if(!frames.length){setStatus('Chưa có khung.',true);return;}
    setStatus('Đang tách nền trơn…');
    try{applyPlainEdgeRemoval();setStatus('Đã tách nền trơn (tất cả khung).');}
    catch(e){setStatus('Lỗi: '+(e.message||e),true);}
  };
  // Trình tách nền thủ công: khung chữ nhật, cọ giữ/xóa, hoàn tác; kết quả xem trước rồi mới áp dụng.
  const SC=StudioCutout;
  const cutDialog=$('#cutoutDialog'),cutStage=$('#cutStage'),cutResult=$('#cutResult'),cutResultWrap=$('#cutResultWrap'),cutCursor=$('#brushCursor');
  let cut=null;
  const cutState=()=>cut.history.current();
  const cutTool=()=>document.querySelector('input[name="cutTool"]:checked').value;
  function cutSetStatus(msg,isErr){const el=$('#cutStatus');el.textContent=msg||'';el.style.color=isErr?'#dc2626':'';}
  function cutUpdateControls(){
    const busy=cut.busy,s=cutState();
    $('#btnUndo').disabled=busy||!cut.history.canUndo();
    $('#btnRedo').disabled=busy||!cut.history.canRedo();
    $('#btnClearStrokes').disabled=busy||!s.strokes.length;
    $('#btnClearRect').disabled=busy||!s.rect;
    $('#btnCutGrab').disabled=busy||!SC.isValidRect(s.rect,cut.W,cut.H);
    $('#btnCutAi').disabled=busy;
    $('#btnCutApply').disabled=busy||!cut.pending;
    $('#btnCutCancel').disabled=busy;
    cutDialog.querySelectorAll('input').forEach(i=>{i.disabled=busy;});
  }
  function cutDrawStage(){
    const ctx=cutStage.getContext('2d');
    ctx.clearRect(0,0,cut.W,cut.H);
    ctx.drawImage(cut.base,0,0);
    const s=cutState();
    const strokes=cut.drag&&cut.drag.kind==='stroke'?[...s.strokes,cut.drag.stroke]:s.strokes;
    ctx.lineCap='round';ctx.lineJoin='round';
    for(const st of strokes){
      ctx.strokeStyle=st.keep?'rgba(34,197,94,0.5)':'rgba(239,68,68,0.5)';
      ctx.fillStyle=ctx.strokeStyle;
      ctx.lineWidth=st.r*2;
      if(st.points.length===1){const p=st.points[0];ctx.beginPath();ctx.arc(p.x+0.5,p.y+0.5,st.r,0,Math.PI*2);ctx.fill();continue;}
      ctx.beginPath();
      st.points.forEach((p,i)=>{if(i)ctx.lineTo(p.x+0.5,p.y+0.5);else ctx.moveTo(p.x+0.5,p.y+0.5);});
      ctx.stroke();
    }
    const rect=cut.drag&&cut.drag.kind==='rect'?SC.rectFromPoints(cut.drag.a,cut.drag.b,cut.W,cut.H):s.rect;
    if(rect){
      ctx.save();ctx.setLineDash([6,4]);ctx.strokeStyle='#facc15';ctx.lineWidth=Math.max(2,cut.W/200);
      ctx.strokeRect(rect.x,rect.y,rect.w,rect.h);ctx.restore();
    }
  }
  function cutDrawResult(){
    const ctx=cutResult.getContext('2d');
    ctx.clearRect(0,0,cut.W,cut.H);
    if(cut.pending)ctx.drawImage(cut.pending,0,0);
    $('#cutHint').textContent=cut.pending?'Đang xem kết quả. Mọi thay đổi vùng sẽ bỏ kết quả này.':'Khung xanh cọ giữ, đỏ cọ xóa, vàng khung chữ nhật.';
  }
  function cutInvalidate(){cut.pending=null;cutDrawResult();cutDrawStage();cutUpdateControls();}
  function cutPush(next){cut.history.push(next);cut.capped=false;cutInvalidate();}
  function cutUndo(){if(!cut.busy&&cut.history.undo())cutInvalidate();}
  function cutRedo(){if(!cut.busy&&cut.history.redo())cutInvalidate();}
  const cutPoint=e=>SC.clientToImage(e.clientX,e.clientY,cutStage.getBoundingClientRect(),cut.W,cut.H);
  function cutMoveCursor(e){
    const tool=cutTool();
    cutCursor.hidden=tool==='rect'||cut.busy;
    if(cutCursor.hidden)return;
    const d=SC.brushScreenRadius(cut.brush,cutStage.getBoundingClientRect(),cut.W)*2;
    cutCursor.style.width=d+'px';cutCursor.style.height=d+'px';
    cutCursor.style.left=(e.clientX-d/2)+'px';cutCursor.style.top=(e.clientY-d/2)+'px';
    cutCursor.style.borderColor=tool==='keep'?'#22c55e':'#ef4444';
  }
  cutStage.addEventListener('pointerdown',e=>{
    if(!cut||cut.busy||e.button!==0)return;
    const p=cutPoint(e),tool=cutTool();
    cut.capped=false;
    cut.drag=tool==='rect'?{kind:'rect',a:p,b:p}:{kind:'stroke',stroke:{keep:tool==='keep',r:cut.brush,points:[SC.pixelOf(p,cut.W,cut.H)]}};
    cutStage.setPointerCapture(e.pointerId);
    cutMoveCursor(e);cutDrawStage();
  });
  cutStage.addEventListener('pointermove',e=>{
    if(!cut)return;
    cutMoveCursor(e);
    if(!cut.drag)return;
    const p=cutPoint(e);
    if(cut.drag.kind==='rect'){cut.drag.b=p;}
    else if(SC.countPoints(cutState().strokes)+cut.drag.stroke.points.length>=SC.MAX_POINTS){
      if(!cut.capped){cut.capped=true;cutSetStatus('Đã đạt 2500 điểm nét. Hoàn tác bớt để vẽ tiếp.',true);}
    }else SC.appendPoint(cut.drag.stroke,SC.pixelOf(p,cut.W,cut.H));
    cutDrawStage();
  });
  function cutRelease(e){
    if(!cut||!cut.drag)return;
    const d=cut.drag;cut.drag=null;
    try{cutStage.releasePointerCapture(e.pointerId);}catch{}
    if(d.kind==='rect'){
      const rect=SC.rectFromPoints(d.a,d.b,cut.W,cut.H);
      if(!SC.isValidRect(rect,cut.W,cut.H)){cutSetStatus('Khung chưa hợp lệ: phải lớn hơn và chừa nền bên ngoài.',true);cutDrawStage();return;}
      cutPush({rect,strokes:cutState().strokes});
    }else if(d.stroke.points.length){
      cutPush({rect:cutState().rect,strokes:[...cutState().strokes,d.stroke]});
    }else cutDrawStage();
  }
  cutStage.addEventListener('pointerup',cutRelease);
  cutStage.addEventListener('pointercancel',cutRelease);
  cutStage.addEventListener('pointerleave',()=>{if(!cut||!cut.drag)cutCursor.hidden=true;});
  document.querySelectorAll('input[name="cutTool"]').forEach(r=>r.addEventListener('change',()=>{cutCursor.hidden=true;cutDrawStage();}));
  document.querySelectorAll('input[name="cutbg"]').forEach(r=>r.addEventListener('change',()=>{cutResultWrap.className='cut-result-wrap bg-'+r.value;}));
  $('#brushSize').addEventListener('input',e=>{cut.brush=SC.clampBrush(e.target.value);$('#brushSizeVal').textContent=cut.brush;});
  $('#btnUndo').onclick=cutUndo;
  $('#btnRedo').onclick=cutRedo;
  $('#btnClearStrokes').onclick=()=>{if(!cut.busy)cutPush({rect:cutState().rect,strokes:[]});};
  $('#btnClearRect').onclick=()=>{if(!cut.busy)cutPush({rect:null,strokes:cutState().strokes});};
  $('#btnCutGrab').onclick=()=>cutRun('grabcut');
  $('#btnCutAi').onclick=()=>cutRun('u2net');
  $('#btnCutApply').onclick=cutApply;
  $('#btnCutCancel').onclick=()=>{if(!cut.busy)cutDialog.close();};
  cutDialog.addEventListener('cancel',e=>{if(cut&&cut.busy)e.preventDefault();});
  cutDialog.addEventListener('close',()=>{cut=null;});
  document.addEventListener('keydown',e=>{
    if(!cut||cut.busy||!cutDialog.open)return;
    const a=SC.historyShortcut(e);if(!a)return;
    e.preventDefault();
    if(a==='undo')cutUndo();else cutRedo();
  });
  function openCutout(){
    if(!frames.length){setStatus('Chưa có khung.',true);return;}
    const outSize=clamp(parseInt($('#outSize').value,10)||512,128,512);
    const base=letterboxSquare(getCroppedTransformedCanvas(currentSrc()),outSize);
    cut={base,W:base.width,H:base.height,history:SC.createHistory({rect:null,strokes:[]}),drag:null,pending:null,busy:false,capped:false,brush:SC.clampBrush($('#brushSize').value)};
    cutStage.width=cut.W;cutStage.height=cut.H;cutResult.width=cut.W;cutResult.height=cut.H;
    $('#cutSize').textContent=`${cut.W}×${cut.H}px`;
    $('#brushSizeVal').textContent=cut.brush;
    cutResultWrap.className='cut-result-wrap bg-'+(document.querySelector('input[name="cutbg"]:checked')?.value||'grid');
    cutDialog.showModal();
    cutDrawStage();cutDrawResult();cutUpdateControls();
    cutSetStatus(frames.length>1?`Nguồn động: kết quả chỉ áp dụng cho khung ${frameIdx+1}/${frames.length}.`:'Vẽ khung quanh chủ thể rồi chạy GrabCut, hoặc tách AI.');
  }
  $('#btnOpenCutout').onclick=openCutout;
  async function cutRun(method){
    const cur=cut;
    if(cur.busy)return;
    cur.busy=true;cutUpdateControls();
    cutSetStatus(method==='grabcut'?'Đang chạy GrabCut qua bridge…':'Đang tách nền AI (u2net)…');
    try{
      const body={image:cur.base.toDataURL('image/png'),method};
      if(method==='grabcut'){const s=cutState();body.rect=[s.rect.x,s.rect.y,s.rect.w,s.rect.h];body.strokes=SC.toBridgeStrokes(s.strokes);}
      const r=await chrome.runtime.sendMessage({type:'bridge-call',path:'/remove-background',method:'POST',body});
      if(chrome.runtime.lastError)throw new Error(chrome.runtime.lastError.message);
      if(!r||!r.ok)throw new Error((r&&r.error)||'Lỗi bridge');
      const img=new Image();
      await new Promise((res,rej)=>{img.onload=res;img.onerror=rej;img.src=r.data.image;});
      const pc=document.createElement('canvas');pc.width=cur.W;pc.height=cur.H;
      pc.getContext('2d').drawImage(img,0,0,cur.W,cur.H);
      cur.pending=pc;
      cutSetStatus('Xem trước kết quả bên phải. Bấm Áp dụng để dùng, hoặc sửa thêm rồi chạy lại.');
    }catch(e){
      cutSetStatus('Lỗi tách nền: '+((e&&e.message)||e),true);
    }finally{
      cur.busy=false;cutDrawResult();cutUpdateControls();
    }
  }
  function cutApply(){
    if(!cut||cut.busy||!cut.pending)return;
    const pending=cut.pending,idx=frameIdx,n=frames.length;
    cutDialog.close();
    bakeGeometry();
    frames[idx].srcCanvas=pending;
    initCrop();renderPreview();resetExport();
    setStatus(n>1?`Đã áp dụng cho khung ${idx+1}/${n}; các khung khác giữ nguyên.`:'Đã áp dụng tách nền thủ công.');
  }
  // Library
  async function refreshPacksUI(){
    const index=await StickerLibrary.load();
    const packs=index.packs||[StickerLibrary.DEFAULT_PACK];
    const opts=packs.map(p=>`<option value="${p.id}">${escapeHtml(p.name||p.id)} ${p.icon||''}</option>`).join('');
    const packSel=$('#packSelect'),filterSel=$('#libPackFilter');
    const packVal=packSel.value,filterVal=filterSel.value;
    packSel.innerHTML=opts||'<option value="default">Của tôi ⭐</option>';
    filterSel.innerHTML='<option value="">Tất cả</option>'+packs.map(p=>`<option value="${p.id}">${escapeHtml(p.name||p.id)} ${p.icon||''}</option>`).join('');
    if([...packSel.options].some(o=>o.value===packVal))packSel.value=packVal;
    if([...filterSel.options].some(o=>o.value===filterVal))filterSel.value=filterVal;
  }
  function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
  let selectedIds=new Set();
  const posterCache=new Map();
  async function posterFor(id,dataUrl){
    if(posterCache.has(id))return posterCache.get(id);
    const img=new Image();
    await new Promise((res,rej)=>{img.onload=res;img.onerror=rej;img.src=dataUrl;});
    const c=document.createElement('canvas');c.width=img.naturalWidth||96;c.height=img.naturalHeight||96;
    c.getContext('2d').drawImage(img,0,0);
    const p=c.toDataURL('image/png');
    posterCache.set(id,p);return p;
  }
  async function renderLibrary(){
    await refreshPacksUI();
    const index=await StickerLibrary.load();
    const q=($('#libSearch').value||'').trim().toLowerCase();
    const packFilter=$('#libPackFilter').value||'';
    let items=index.stickers||[];
    if(packFilter)items=items.filter(s=>s.packId===packFilter);
    if(q)items=items.filter(s=>(s.name||'').toLowerCase().includes(q));
    // load data urls
    const ids=items.map(s=>s.id);
    const dataMap=ids.length?await StickerLibrary.getData(ids):{};
    const grid=$('#libGrid');grid.innerHTML='';
    for(const s of items){
      const dataUrl=dataMap[s.id]||'';
      const div=document.createElement('div');div.className='lib-item'+(selectedIds.has(s.id)?' selected':'');
      div.tabIndex=0;
      div.innerHTML=`<img src="" alt="" loading="lazy"><div class="name" title="${escapeHtml(s.name)}">${escapeHtml(s.name)}</div><div class="badge">${s.animated?'GIF/WebP động':'Tĩnh'}${s.favorite?' ★':''}</div>`;
      const img=div.querySelector('img');
      if(s.animated && dataUrl){
        posterFor(s.id,dataUrl).then(p=>{ if(img.src!==dataUrl) img.src=p; }).catch(()=>{ img.src=dataUrl; });
        const play=()=>{ img.src=dataUrl; };
        const stop=()=>{ const p=posterCache.get(s.id); if(p) img.src=p; };
        div.addEventListener('mouseenter',play);
        div.addEventListener('mouseleave',stop);
        div.addEventListener('focusin',play);
        div.addEventListener('focusout',stop);
      }else{
        img.src=dataUrl;
      }
      div.onclick=()=>{if(selectedIds.has(s.id))selectedIds.delete(s.id);else selectedIds.add(s.id);renderLibrary();};
      div.ondblclick=async()=>{await exportStickerWebp(s.id,dataUrl);};
      div.onkeydown=(e)=>{ if(e.key==='Enter'||e.key===' '){ e.preventDefault(); div.click(); } };
      grid.appendChild(div);
    }
    const total=index.stickers.reduce((n,s)=>n+(s.bytes||0),0);
    $('#storageInfo').textContent=`Đã dùng ~${(total/1024/1024).toFixed(2)} MB / 200 MB · ${index.stickers.length} sticker`;
  }
  $('#libSearch').oninput=renderLibrary;
  $('#libPackFilter').onchange=renderLibrary;
  async function exportStickerWebp(id,dataUrl){
    if(!dataUrl)return;
    const a=document.createElement('a');a.href=dataUrl;a.download='sticker-'+id.slice(0,8)+'.webp';a.click();
  }
  $('#btnExportPack').onclick=async()=>{
    const packFilter=$('#libPackFilter').value;
    if(!packFilter){setStatus('Chọn một bộ để xuất.',true);return;}
    const all=await StickerLibrary.exportAll();
    const filtered={version:all.version||2,exportedAt:all.exportedAt,packs:(all.packs||[]).filter(p=>p.id===packFilter),stickers:(all.stickers||[]).filter(s=>s.packId===packFilter)};
    const blob=new Blob([JSON.stringify(filtered)],{type:'application/json'});
    const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='sticker-pack-'+packFilter+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  };
  $('#btnExportAll').onclick=async()=>{
    const all=await StickerLibrary.exportAll();
    const blob=new Blob([JSON.stringify(all)],{type:'application/json'});
    const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='sticker-library-backup.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  };
  $('#btnBackup').onclick=()=>$('#btnExportAll').click();
  $('#btnImportJson').onclick=()=>$('#libImportFile').click();
  $('#btnRestore').onclick=()=>$('#libImportFile').click();
  $('#libImportFile').onchange=async e=>{
    const f=e.target.files&&e.target.files[0];if(!f)return;
    try{
      const text=await f.text();const json=JSON.parse(text);
      const replace=confirm('Nhấn OK để THAY THẾ toàn bộ thư viện bằng tệp này. Nhấn Cancel để GỘP (thêm vào).');
      const count=await StickerLibrary.importAll(json,{replace});
      setStatus(`Đã nhập ${count} sticker.`);
      selectedIds.clear();await renderLibrary();
    }catch(err){setStatus('Lỗi nhập: '+(err.message||err),true);}
    e.target.value='';
  };
  $('#btnNewPack').onclick=async()=>{
    const name=prompt('Tên bộ mới:');if(!name)return;
    const icon=prompt('Biểu tượng (emoji, tuỳ chọn):','📦')||'';
    try{await StickerLibrary.addPack(name.trim(),icon.trim());await renderLibrary();setStatus('Đã tạo bộ.');}
    catch(e){setStatus(e.message,true);}
  };
  $('#btnRenamePack').onclick=async()=>{
    const id=$('#libPackFilter').value;if(!id){setStatus('Chọn bộ cần đổi tên (không phải Tất cả).',true);return;}
    const name=prompt('Tên mới:');if(!name)return;
    try{await StickerLibrary.updatePack(id,{name:name.trim()});await renderLibrary();setStatus('Đã đổi tên bộ.');}
    catch(e){setStatus(e.message,true);}
  };
  $('#btnDeletePack').onclick=async()=>{
    const id=$('#libPackFilter').value;if(!id){setStatus('Chọn bộ cần xoá (không phải Tất cả).',true);return;}
    if(!confirm('Xoá bộ này? Sticker sẽ chuyển về "Của tôi".'))return;
    try{await StickerLibrary.removePack(id);await renderLibrary();setStatus('Đã xoá bộ.');}
    catch(e){setStatus(e.message,true);}
  };
  // Selection actions: rename/move/delete/fav/export
  document.addEventListener('keydown',async e=>{
    if(e.key!=='Delete')return;
    if(selectedIds.size===0)return;
    if(!confirm(`Xoá ${selectedIds.size} sticker đã chọn?`))return;
    for(const id of [...selectedIds]){try{await StickerLibrary.remove(id);}catch{}}
    selectedIds.clear();await renderLibrary();setStatus('Đã xoá.');
  });
  // Right-click/context menu simple: add buttons via prompt? easier: add quick actions row
  const libCard=$('#panel-lib .card');
  const actionsRow=document.createElement('div');actionsRow.className='row wrap';actionsRow.style.marginTop='8px';
  actionsRow.innerHTML=`<button id="actRename" type="button">Đổi tên</button><button id="actMove" type="button">Chuyển bộ</button><button id="actFav" type="button">Yêu thích / Bỏ</button><button id="actExportSel" type="button">Xuất .webp</button><button id="actDelSel" type="button">Xoá đã chọn</button>`;
  libCard.insertBefore(actionsRow,libCard.querySelector('.storage-info'));
  $('#actRename').onclick=async()=>{
    if(selectedIds.size!==1){setStatus('Chọn đúng 1 sticker để đổi tên.',true);return;}
    const id=[...selectedIds][0];const name=prompt('Tên mới:');if(!name)return;
    try{await StickerLibrary.update(id,{name:name.trim()});await renderLibrary();setStatus('Đã đổi tên.');}
    catch(e){setStatus(e.message,true);}
  };
  $('#actMove').onclick=async()=>{
    if(selectedIds.size===0){setStatus('Chưa chọn sticker nào.',true);return;}
    const index=await StickerLibrary.load();const packs=index.packs||[StickerLibrary.DEFAULT_PACK];
    const choice=prompt('Nhập ID bộ đích:\n'+packs.map(p=>p.id+': '+p.name).join('\n'));
    if(!choice)return;
    for(const id of [...selectedIds]){try{await StickerLibrary.update(id,{packId:choice.trim()});}catch(e){setStatus(e.message,true);return;}}
    await renderLibrary();setStatus('Đã chuyển bộ.');
  };
  $('#actFav').onclick=async()=>{
    for(const id of [...selectedIds]){try{await StickerLibrary.toggleFavorite(id);}catch{}}
    await renderLibrary();setStatus('Đã cập nhật yêu thích.');
  };
  $('#actExportSel').onclick=async()=>{
    if(selectedIds.size===0){setStatus('Chưa chọn.',true);return;}
    const dataMap=await StickerLibrary.getData([...selectedIds]);
    for(const [id,dataUrl] of Object.entries(dataMap)){
      const a=document.createElement('a');a.href=dataUrl;a.download='sticker-'+id.slice(0,8)+'.webp';a.click();
    }
  };
  $('#actDelSel').onclick=async()=>{
    if(selectedIds.size===0){setStatus('Chưa chọn.',true);return;}
    if(!confirm(`Xoá ${selectedIds.size} sticker?`))return;
    for(const id of [...selectedIds]){try{await StickerLibrary.remove(id);}catch{}}
    selectedIds.clear();await renderLibrary();setStatus('Đã xoá.');
  };
  // initial
  refreshPacksUI().then(()=>renderLibrary()).catch(()=>{});
})();
