// Hình học và lịch sử hoàn tác cho trình tách nền thủ công. Mọi tọa độ là pixel của ảnh làm việc.
(function(root){
  const MAX_POINTS=2500,BRUSH_MIN=1,BRUSH_MAX=60,BRUSH_DEFAULT=4,MIN_RECT=2,HISTORY_LIMIT=200;
  const clamp=(v,lo,hi)=>Math.min(hi,Math.max(lo,v));
  const clampBrush=r=>{const n=Number(r);return Number.isFinite(n)?clamp(Math.round(n),BRUSH_MIN,BRUSH_MAX):BRUSH_DEFAULT;};
  // Điểm trên màn hình (clientX/Y) → tọa độ thực của ảnh làm việc, box là getBoundingClientRect() của canvas.
  function clientToImage(clientX,clientY,box,imgW,imgH){
    return {
      x:clamp((clientX-box.left)*imgW/box.width,0,imgW),
      y:clamp((clientY-box.top)*imgH/box.height,0,imgH),
    };
  }
  // Pixel chứa một điểm thực (floor, giới hạn trong ảnh).
  const pixelOf=(p,w,h)=>({x:clamp(Math.floor(p.x),0,w-1),y:clamp(Math.floor(p.y),0,h-1)});
  // Hai điểm kéo chuột → khung pixel [x,y,w,h] đã kẹp trong ảnh; null nếu quá nhỏ.
  function rectFromPoints(a,b,imgW,imgH){
    const x0=clamp(Math.floor(Math.min(a.x,b.x)),0,imgW),y0=clamp(Math.floor(Math.min(a.y,b.y)),0,imgH);
    const x1=clamp(Math.ceil(Math.max(a.x,b.x)),0,imgW),y1=clamp(Math.ceil(Math.max(a.y,b.y)),0,imgH);
    const rect={x:x0,y:y0,w:x1-x0,h:y1-y0};
    return rect.w>=MIN_RECT&&rect.h>=MIN_RECT?rect:null;
  }
  // Cùng quy tắc với worker: khung phải nằm trong ảnh và chừa nền bên ngoài.
  function isValidRect(rect,imgW,imgH){
    return !!rect&&rect.x>=0&&rect.y>=0&&rect.w>=MIN_RECT&&rect.h>=MIN_RECT
      &&rect.x+rect.w<=imgW&&rect.y+rect.h<=imgH&&rect.w*rect.h<imgW*imgH;
  }
  // Nét là {keep,r,points:[{x,y}]}. Điểm trùng điểm cuối bị bỏ qua.
  function appendPoint(stroke,p){
    const last=stroke.points[stroke.points.length-1];
    if(last&&last.x===p.x&&last.y===p.y)return false;
    stroke.points.push({x:p.x,y:p.y});
    return true;
  }
  const countPoints=strokes=>strokes.reduce((n,s)=>n+s.points.length,0);
  // Chuyển nét sang danh sách phẳng cho bridge; điểm đầu mỗi nét có new:true để không nối với nét trước.
  function toBridgeStrokes(strokes){
    const out=[];
    for(const s of strokes)s.points.forEach((p,i)=>out.push({x:p.x,y:p.y,keep:s.keep,r:s.r,...(i===0?{new:true}:{})}));
    return out;
  }
  // Lịch sử hoàn tác: mỗi trạng thái là bất biến; push xóa nhánh làm lại.
  function createHistory(initial,limit=HISTORY_LIMIT){
    let past=[],present=initial,future=[];
    return {
      current:()=>present,
      push(next){past.push(present);if(past.length>limit)past.shift();present=next;future=[];},
      undo(){if(!past.length)return false;future.push(present);present=past.pop();return true;},
      redo(){if(!future.length)return false;past.push(present);present=future.pop();return true;},
      canUndo:()=>past.length>0,
      canRedo:()=>future.length>0,
    };
  }
  // Phím tắt hoàn tác: Ctrl/⌘+Z = hoàn tác, Ctrl/⌘+Y hoặc Ctrl/⌘+Shift+Z = làm lại.
  function historyShortcut(e){
    if(!(e.ctrlKey||e.metaKey))return null;
    const key=String(e.key).toLowerCase();
    if(key==='z')return e.shiftKey?'redo':'undo';
    if(key==='y')return 'redo';
    return null;
  }
  // Bán kính vẽ trên màn hình (CSS px) của một điểm cọ r pixel ảnh.
  const brushScreenRadius=(r,box,imgW)=>r*box.width/imgW;
  const api={MAX_POINTS,BRUSH_MIN,BRUSH_MAX,BRUSH_DEFAULT,clampBrush,clientToImage,pixelOf,rectFromPoints,isValidRect,appendPoint,countPoints,toBridgeStrokes,createHistory,historyShortcut,brushScreenRadius};
  if(typeof module!=='undefined')module.exports=api;else root.StudioCutout=api;
})(typeof globalThis!=='undefined'?globalThis:this);
