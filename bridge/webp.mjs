import sharp from 'sharp';
export const MAX_STICKER_BYTES=1_000_000;
// Đọc cấu trúc RIFF/WebP không giải mã ảnh. Trả null nếu tệp không hợp lệ.
export function inspectWebP(data){
  if(!Buffer.isBuffer(data)||data.length<20||data.toString('ascii',0,4)!=='RIFF'||data.toString('ascii',8,12)!=='WEBP'||data.readUInt32LE(4)!==data.length-8)return null;
  let offset=12,animated=false,alpha=false,width=0,height=0,frames=0,sawImage=false;
  while(offset+8<=data.length){
    const tag=data.toString('ascii',offset,offset+4),size=data.readUInt32LE(offset+4),body=offset+8;
    if(body+size>data.length)return null;
    if(tag==='VP8X'&&size>=10){const flags=data[body];animated=!!(flags&0x02);alpha=!!(flags&0x10);width=1+(data.readUIntLE(body+4,3));height=1+(data.readUIntLE(body+7,3));}
    else if(tag==='ANMF')frames++;
    else if(tag==='VP8 '&&size>=10){sawImage=true;if(!width){width=data.readUInt16LE(body+6)&0x3fff;height=data.readUInt16LE(body+8)&0x3fff;}}
    else if(tag==='VP8L'&&size>=5){sawImage=true;alpha=alpha||!!((data[body+4]>>4)&1);if(!width){const bits=data.readUInt32LE(body+1);width=(bits&0x3fff)+1;height=((bits>>14)&0x3fff)+1;}}
    offset=body+size+(size&1);
  }
  if(animated&&frames<2)return null;
  if(!animated&&!sawImage)return null;
  return {animated,alpha,width,height,frames:animated?frames:1,bytes:data.length};
}
function pngFrame(dataUrl){
  const m=/^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if(!m)throw Error('Khung hình phải là PNG.');
  return Buffer.from(m[1],'base64');
}
// Ghép các khung PNG (RGBA, cùng kích thước) thành WebP tĩnh/động; giảm chất lượng đến khi <= maxBytes.
export async function encodeWebP({frames,delays,quality=80,lossless=false,maxBytes=MAX_STICKER_BYTES,loop=0}){
  if(!Array.isArray(frames)||frames.length<1||frames.length>150)throw Error('Cần từ 1 đến 150 khung hình.');
  const buffers=frames.map(pngFrame);
  const first=await sharp(buffers[0]).metadata();
  const {width,height}=first;
  if(!width||!height||width>512||height>512)throw Error('Khung hình tối đa 512×512.');
  const raws=[];
  for(const buf of buffers){
    const {data,info}=await sharp(buf).ensureAlpha().raw().toBuffer({resolveWithObject:true});
    if(info.width!==width||info.height!==height)throw Error('Mọi khung hình phải cùng kích thước.');
    raws.push(data);
  }
  const animated=raws.length>1;
  const delayList=animated?raws.map((_,i)=>Math.max(20,Math.min(10000,Math.round(Number(Array.isArray(delays)?delays[i]:delays)||60)))):undefined;
  const joined=Buffer.concat(raws);
  let q=Math.max(10,Math.min(100,Math.round(quality)));
  for(;;){
    const options={quality:q,effort:4,loop,alphaQuality:100,smartSubsample:true,...(lossless&&q>=100?{lossless:true}:{}),...(animated?{delay:delayList}:{})};
    const out=await sharp(joined,{raw:{width,height:height*raws.length,channels:4,pageHeight:height}}).webp(options).toBuffer();
    if(out.length<=maxBytes||q<=15){
      if(out.length>maxBytes)throw Error('Không nén được dưới '+Math.round(maxBytes/1000)+' KB. Giảm số khung, kích thước hoặc thời lượng.');
      const info=inspectWebP(out);if(!info)throw Error('Bộ mã hóa WebP trả về tệp không hợp lệ.');
      return {webp:out,quality:q,...info};
    }
    q-=10;
  }
}
