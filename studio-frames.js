/* Pure frame timeline helpers for Sticker Studio. UMD. */
(function(root){
  function clamp(n,a,b){return Math.max(a,Math.min(b,n));}
function cropRect(srcW,srcH,box){
  // box {x,y,w,h} in source coords
  const x=clamp(Math.round(box.x||0),0,srcW-1);
  const y=clamp(Math.round(box.y||0),0,srcH-1);
  const w=clamp(Math.round(box.w||srcW-x),1,srcW-x);
  const h=clamp(Math.round(box.h||srcH-y),1,srcH-y);
  return {x,y,w,h};
}
  // frames: [{delayMs}] or numbers (ms). Returns new delay array.
  function applySpeed(delays,speed){
    speed=clamp(Number(speed)||1,0.25,4);
    return delays.map(d=>Math.max(1,Math.round((Number(d)||80)/speed)));
  }
  function reverseFrames(arr){return arr.slice().reverse();}
  function pingpongFrames(arr){
    if(!arr.length)return [];
    const out=arr.slice();
    for(let i=arr.length-2;i>=1;i--)out.push(arr[i]);
    return out;
  }
  function trimFrames(frames,start,end){
    start=Math.max(0,Math.floor(Number(start)||0));
    end=end==null?frames.length:Math.min(frames.length,Math.floor(Number(end)));
    if(end<=start)return [];
    return frames.slice(start,end);
  }
  // Resample to target fps by duplicating/removing frames (simple). Returns indices in source order.
  function resampleIndices(n,targetFps,srcFps){
    n=Math.floor(n);targetFps=clamp(Number(targetFps)||15,8,30);
    srcFps=srcFps?clamp(Number(srcFps)||targetFps,1,120):targetFps;
    if(n<=0)return [];
    if(targetFps>=srcFps){
      // keep all
      return Array.from({length:n},(_,i)=>i);
    }
    const keep=Math.max(1,Math.round(n*(targetFps/srcFps)));
    const out=[];
    for(let i=0;i<keep;i++)out.push(Math.min(n-1,Math.floor(i*n/keep)));
    return out;
  }
  function buildTimeline(frames,opts={}){
    let out=frames.slice();
    const s0=opts.trimStart|0,s1=opts.trimEnd==null?out.length:(opts.trimEnd|0);
    out=trimFrames(out,s0,s1);
    if(opts.reverse)out=reverseFrames(out);
    if(opts.pingpong)out=pingpongFrames(out);
    const speed=opts.speed==null?1:opts.speed;
    const delays=out.map(f=>typeof f==='number'?f:(f.delayMs||80));
    const newDelays=applySpeed(delays,speed);
    const fps=opts.fps;
    if(fps){
      const srcFps=opts.srcFps||null;
      const idxs=resampleIndices(out.length,fps,srcFps);
      const resFrames=idxs.map(i=>({...(typeof out[i]==='object'?out[i]:{data:out[i]}),delayMs:newDelays[i]}));
      return {frames:resFrames,delays:resFrames.map(f=>f.delayMs)};
    }
    const resFrames=out.map((f,i)=>({...(typeof f==='object'?f:{data:f}),delayMs:newDelays[i]}));
    return {frames:resFrames,delays:resFrames.map(f=>f.delayMs)};
  }
  // Outline (dilation) on alpha channel: returns new Uint8ClampedArray. Keeps RGB of original inside; outside becomes outlineColor.
  function outlineAlpha(rgba,w,h,thickness,color={r:0,g:0,b:0,a:255}){
    thickness=Math.max(0,Math.floor(Number(thickness)||0));
    if(thickness<=0)return new Uint8ClampedArray(rgba);
    const src=new Uint8ClampedArray(rgba),out=new Uint8ClampedArray(rgba);
    // build distance-like mask: any pixel with alpha>8 within thickness (Manhattan is fine)
    const alpha=new Uint8Array(w*h);
    for(let i=0;i<w*h;i++)alpha[i]=src[i*4+3];
    const isSolid=i=>alpha[i]>8;
    for(let y=0;y<h;y++){
      for(let x=0;x<w;x++){
        const i=y*w+x;
        if(isSolid(i))continue;
        // check neighborhood
        let near=false;
        for(let dy=-thickness;dy<=thickness&&!near;dy++){
          for(let dx=-thickness;dx<=thickness&&!near;dx++){
            const nx=x+dx,ny=y+dy;
            if(nx>=0&&nx<w&&ny>=0&&ny<h&&isSolid(ny*w+nx))near=true;
          }
        }
        if(near){
          out[i*4]=color.r;out[i*4+1]=color.g;out[i*4+2]=color.b;out[i*4+3]=color.a;
        }else{
          out[i*4+3]=0;
        }
      }
    }
    // copy original solid pixels
    for(let i=0;i<w*h;i++){
      if(isSolid(i)){out[i*4]=src[i*4];out[i*4+1]=src[i*4+1];out[i*4+2]=src[i*4+2];out[i*4+3]=src[i*4+3];}
    }
    return out;
  }
  // Bo góc trong suốt: nhân alpha với độ phủ của hình chữ nhật bo góc bán kính r (anti-alias 1px). Trả về mảng mới.
  function roundCornerAlpha(rgba,w,h,radius){
    const r=Math.min(Math.max(0,Math.floor(Number(radius)||0)),Math.floor(Math.min(w,h)/2));
    const out=new Uint8ClampedArray(rgba);
    if(r<=0)return out;
    const corner=(px,py,cx,cy)=>{const d=Math.hypot(px-cx,py-cy);return Math.min(1,Math.max(0,r-d+0.5));};
    for(let y=0;y<h;y++){
      for(let x=0;x<w;x++){
        const px=x+0.5,py=y+0.5;
        const cxLeft=x<r?r:(x>=w-r?w-r:null),cyTop=y<r?r:(y>=h-r?h-r:null);
        if(cxLeft===null||cyTop===null)continue;
        const f=corner(px,py,cxLeft,cyTop);
        const i=(y*w+x)*4+3;
        out[i]=Math.round(out[i]*f);
      }
    }
    return out;
  }
  const api={clamp,applySpeed,reverseFrames,pingpongFrames,trimFrames,resampleIndices,buildTimeline,outlineAlpha,roundCornerAlpha,cropRect};
  if(typeof module!=='undefined')module.exports=api;else root.StudioFrames=api;
})(typeof globalThis!=='undefined'?globalThis:this);
