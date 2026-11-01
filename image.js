/* Shared pixel helpers, also exercised by node:test. */
(function(root){
  function removeEdgeBackground(data,w,h,tolerance,options={}){
    const out=new Uint8ClampedArray(data);
    if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||data.length!==w*h*4)throw Error('Invalid image dimensions');
    tolerance=Math.max(0,Math.min(441,Number(tolerance)||0));
    const softness=Math.max(0,Math.min(50,Number(options.softness)||0));
    // Find the dominant opaque border color, rather than treating all four
    // corners as background (a subject can occupy one of those corners).
    const histogram=new Uint32Array(512),samples=[];
    const sample=i=>{
      const p=i*4;if(data[p+3]<250)return;
      const bucket=((data[p]>>5)<<6)|((data[p+1]>>5)<<3)|(data[p+2]>>5);
      histogram[bucket]++;samples.push(i);
    };
    for(let x=0;x<w;x++){sample(x);if(h>1)sample((h-1)*w+x);}
    for(let y=1;y<h-1;y++){sample(y*w);if(w>1)sample(y*w+w-1);}
    const perimeter=h===1?w:w===1?h:2*w+2*h-4;
    if(!samples.length||samples.length<perimeter*.25)return out;
    let peak=0;for(let i=1;i<histogram.length;i++)if(histogram[i]>histogram[peak])peak=i;
    let r=0,g=0,b=0,count=0;
    for(const i of samples){const p=i*4,bucket=((data[p]>>5)<<6)|((data[p+1]>>5)<<3)|(data[p+2]>>5);if(bucket===peak){r+=data[p];g+=data[p+1];b+=data[p+2];count++;}}
    r/=count;g/=count;b/=count;
    const inner=tolerance*tolerance,outer=(tolerance+softness)**2;
    const seen=new Uint8Array(w*h), queue=new Int32Array(w*h);
    let head=0,tail=0;
    function visit(i){
      if(seen[i])return;
      seen[i]=1;
      const p=i*4;
      const dr=data[p]-r,dg=data[p+1]-g,db=data[p+2]-b,distance=dr*dr+dg*dg+db*db;
      if(data[p+3]===0||distance<=inner){
        out[p+3]=0;queue[tail++]=i;
      }else if(softness&&distance<outer){
        const alpha=(Math.sqrt(distance)-tolerance)/softness;
        out[p+3]=Math.round(data[p+3]*alpha);
        // Remove background color contamination from partially covered edges.
        if(alpha>.05){out[p]=(data[p]-r*(1-alpha))/alpha;out[p+1]=(data[p+1]-g*(1-alpha))/alpha;out[p+2]=(data[p+2]-b*(1-alpha))/alpha;}
      }
    }
    for(let x=0;x<w;x++){visit(x);visit((h-1)*w+x);}
    for(let y=0;y<h;y++){visit(y*w);visit(y*w+w-1);}
    while(head<tail){const i=queue[head++],x=i%w,y=Math.floor(i/w);
      if(x)visit(i-1);if(x<w-1)visit(i+1);if(y)visit(i-w);if(y<h-1)visit(i+w);
    }
    return out;
  }
  root.StickerPixels={removeEdgeBackground};
  if(typeof module!=="undefined")module.exports=root.StickerPixels;
})(globalThis);
