// Chuẩn bị dữ liệu sticker để gửi: dùng chung cho Sticker Picker (content.js) và trang gửi thử (live-test.js).
// Quy tắc: WebP đã hợp lệ (tĩnh 512×512 hoặc động) giữ NGUYÊN byte; GIF động đi qua bộ mã hóa của bridge
// thành WebP động; chỉ ảnh tĩnh khác mới được vẽ lại thành WebP 512×512.
// Giới hạn 512×512 / 1 MB là giới hạn NỘI BỘ của dự án, chưa được Meta xác minh chính thức.
(root=>{
  const SIZE=512,FIT=480,MAX_BYTES=1_000_000,MAX_GIF_FRAMES=100;
  const parseUrl=url=>{const m=/^data:(image\/(?:png|webp|gif));base64,([A-Za-z0-9+/=]+)$/.exec(String(url||''));return m?{mime:m[1],base64:m[2]}:null;};
  const toBytes=b64=>{const bin=atob(b64),out=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)out[i]=bin.charCodeAt(i);return out;};
  const sizeOf=b64=>Math.floor(b64.length*3/4)-(b64.endsWith('==')?2:b64.endsWith('=')?1:0);
  const webpInfo=bytes=>{try{return root.WebpInfo.parseWebp(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));}catch{return null;}};

  // Quyết định thuần túy (không dùng DOM) để dễ kiểm thử.
  function decide({mime,info,bytes}){
    if(mime==='image/webp'&&info){
      if(info.animated){
        if(bytes>MAX_BYTES)return {action:'reject',reason:'WebP động '+(bytes/1e6).toFixed(2)+' MB vượt giới hạn 1 MB. Mở Studio và xuất lại với chất lượng thấp hơn.'};
        if(info.width>SIZE||info.height>SIZE)return {action:'reject',reason:'WebP động '+info.width+'×'+info.height+' lớn hơn 512×512. Mở Studio và xuất lại.'};
        return {action:'keep'};
      }
      if(info.width===SIZE&&info.height===SIZE&&bytes<=MAX_BYTES)return {action:'keep'};
    }
    if(mime==='image/gif')return {action:'gif'};
    return {action:'raster'};
  }

  // Trạng thái hỗ trợ gửi theo siêu dữ liệu thư viện (không cần đọc ảnh). Không ẩn sticker, chỉ nêu lý do.
  function support(s){
    if(s.mime==='image/webp'&&s.animated){
      if(s.bytes>MAX_BYTES)return {ok:false,label:'WebP động',reason:'Vượt 1 MB ('+(s.bytes/1e6).toFixed(2)+' MB) — xuất lại trong Studio'};
      return {ok:true,label:'WebP động',reason:'Gửi nguyên bản WebP động (giữ khung hình)'};
    }
    if(s.mime==='image/webp')return {ok:true,label:'WebP tĩnh',reason:s.w===SIZE&&s.h===SIZE?'Gửi nguyên bản':'Chuẩn hóa về 512×512'};
    if(s.mime==='image/gif')return {ok:true,label:s.animated?'GIF động':'GIF',reason:'Chuyển thành WebP động qua cầu nối khi gửi'};
    return {ok:true,label:'Ảnh tĩnh',reason:'Chuyển thành WebP tĩnh 512×512 khi gửi'};
  }

  function drawFit(ctx,source,w,h){const k=Math.min(FIT/w,FIT/h);ctx.drawImage(source,(SIZE-w*k)/2,(SIZE-h*k)/2,w*k,h*k);}
  const newCanvas=()=>{const c=root.document.createElement('canvas');c.width=c.height=SIZE;return c;};

  async function rasterize(bytes,mime){
    const bmp=await root.createImageBitmap(new Blob([bytes],{type:mime})),c=newCanvas();
    drawFit(c.getContext('2d'),bmp,bmp.width,bmp.height);bmp.close();
    const out=parseUrl(c.toDataURL('image/webp',1));
    if(!out)throw Error('Trình duyệt không xuất được WebP.');
    return out.base64;
  }

  async function gifToAnimatedWebp(bytes,encode){
    if(typeof root.ImageDecoder==='undefined')throw Error('Trình duyệt không hỗ trợ ImageDecoder nên không chuyển được GIF động.');
    const dec=new root.ImageDecoder({type:'image/gif',data:bytes});
    try{
      await dec.tracks.ready;
      const count=dec.tracks.selectedTrack.frameCount;
      if(count<2)return null;
      if(count>MAX_GIF_FRAMES)throw Error('GIF có '+count+' khung, tối đa '+MAX_GIF_FRAMES+'. Hãy dùng Studio để giảm FPS.');
      const frames=[],delays=[];
      for(let i=0;i<count;i++){
        const {image}=await dec.decode({frameIndex:i}),c=newCanvas();
        drawFit(c.getContext('2d'),image,image.displayWidth,image.displayHeight);
        delays.push(Math.max(20,Math.round((image.duration||80000)/1000)));image.close();
        frames.push(c.toDataURL('image/png'));
      }
      const r=await encode(frames,delays);
      if(!r?.webp)throw Error('Cầu nối không trả về WebP động.');
      return r.webp;
    }finally{dec.close();}
  }

  // deps.encode(frames:string[], delays:number[]) => Promise<{webp:base64}>
  async function prepare(dataUrl,deps={}){
    const p=parseUrl(dataUrl);
    if(!p)throw Error('Định dạng sticker không hỗ trợ.');
    const bytes=toBytes(p.base64),total=sizeOf(p.base64),info=p.mime==='image/webp'?webpInfo(bytes):null;
    if(p.mime==='image/webp'&&!info)throw Error('Tệp WebP không hợp lệ.');
    const d=decide({mime:p.mime,info,bytes:total});
    if(d.action==='reject')throw Error(d.reason);
    if(d.action==='keep')return {base64:p.base64,kind:'kept',animated:!!info.animated,frames:info.frames,bytes:total};
    let base64=null,kind='rasterized',animated=false;
    if(d.action==='gif'){
      base64=await gifToAnimatedWebp(bytes,deps.encode);
      if(base64){kind='converted';animated=true;}
    }
    if(!base64)base64=await rasterize(bytes,p.mime);
    const out=sizeOf(base64);
    if(out>MAX_BYTES)throw Error('Kết quả '+(out/1e6).toFixed(2)+' MB vượt giới hạn 1 MB.');
    return {base64,kind,animated,bytes:out};
  }

  const api={prepare,decide,support,MAX_BYTES,SIZE};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.StickerPrep=api;
})(typeof globalThis!=='undefined'?globalThis:this);
