/* Parse RIFF/WEBP header for animated/alpha/size. UMD. */
(function(root){
  function readU32LE(dv,off){return dv.getUint32(off,true);}
  function parseWebp(buf){
    if(!(buf instanceof ArrayBuffer))throw Error('ArrayBuffer required');
    const dv=new DataView(buf),u8=new Uint8Array(buf);
    if(u8.length<12)throw Error('Not a WebP');
    const riff=String.fromCharCode(u8[0],u8[1],u8[2],u8[3]);
    const webp=String.fromCharCode(u8[8],u8[9],u8[10],u8[11]);
    if(riff!=='RIFF'||webp!=='WEBP')throw Error('Not a WebP');
    let off=12,hasVpx=false,hasVp8=false,hasVp8l=false,animated=false,alpha=false,width=0,height=0,anmfCount=0;
    while(off+8<=u8.length){
      const four=String.fromCharCode(u8[off],u8[off+1],u8[off+2],u8[off+3]);
      const size=readU32LE(dv,off+4);
      const dataOff=off+8;
      if(four==='VP8X'&&dataOff+10<=u8.length){
        hasVpx=true;
        const flags=u8[dataOff];
        animated=!!(flags&0x02);
        alpha=!!(flags&0x10);
        width=1+(u8[dataOff+4]|(u8[dataOff+5]<<8)|((u8[dataOff+6]&0x3F)<<16));
        height=1+(u8[dataOff+7]|(u8[dataOff+8]<<8)|((u8[dataOff+9]&0x3F)<<16));
      }
      if(four==='VP8 '&&dataOff+10<=u8.length){
        hasVp8=true;
        try{
          const p=dataOff+3;
          if(p+7<=u8.length && u8[p]===0x9d && u8[p+1]===0x01 && u8[p+2]===0x2a){
            width=(u8[p+3]|(u8[p+4]<<8))&0x3fff;
            height=(u8[p+5]|(u8[p+6]<<8))&0x3fff;
          }
        }catch{}
      }
      if(four==='VP8L'&&dataOff+5<=u8.length){
        hasVp8l=true;
        alpha=true;
        const bits=dv.getUint32(dataOff,true);
        width=(bits&0x3FFF)+1;
        height=((bits>>14)&0x3FFF)+1;
      }
      if(four==='ANMF')anmfCount++;
      off=dataOff+size+(size&1);
    }
    if(!hasVpx&&!hasVp8&&!hasVp8l)throw Error('No VP8 chunk');
    const frames=animated?(anmfCount||1):1;
    return {width,height,animated,alpha,frames,hasVp8x:hasVpx,hasVp8l};
  }
  root.WebpInfo={parseWebp};
  if(typeof module!=='undefined')module.exports=root.WebpInfo;
})(typeof globalThis!=='undefined'?globalThis:this);
