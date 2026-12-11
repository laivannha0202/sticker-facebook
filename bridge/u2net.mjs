import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {fileURLToPath} from 'node:url';
import {existsSync} from 'node:fs';
let child=null,active=null,id=0,idleTimer=null;
export function stopU2net(){
  clearTimeout(idleTimer);
  const owned=child;child=null;
  if(active){clearTimeout(active.timer);active.reject(Error('Tách nền bị gián đoạn. Ảnh gốc vẫn được giữ.'));active=null;}
  owned?.kill();
}
function start(){
  const venv=fileURLToPath(new URL('./.venv/Scripts/python.exe',import.meta.url));
  const portable=process.env.STICKER_IMAGE_WORKER;
  const python=portable||(existsSync(venv)?venv:'py');
  const args=portable?['--image-worker']:['-u',fileURLToPath(new URL('./u2net-worker.py',import.meta.url))];
  const owned=spawn(python,args,{windowsHide:true,stdio:['pipe','pipe','pipe']});
  child=owned;
  const lines=createInterface({input:owned.stdout});
  owned.stderr.on('data',()=>{}); // No image data or session material in logs.
  lines.on('line',line=>{
    if(child!==owned||!active)return;
    try{
      const result=JSON.parse(line);if(result.id!==active.id)return;
      const pending=active;active=null;clearTimeout(pending.timer);
      if(result.ok)pending.resolve(result);else pending.reject(Error('Tách nền: '+result.error));
      idleTimer=setTimeout(stopU2net,120000);idleTimer.unref();
    }catch{stopU2net();}
  });
  const failed=()=>{if(child===owned)stopU2net();};
  owned.on('error',failed);owned.on('exit',failed);owned.stdin.on('error',failed);
}
function requestRemoval(image,details={}){
  if(typeof image!=='string'||image.length>1_500_000||!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(image))return Promise.reject(Error('Ảnh PNG không hợp lệ.'));
  if(active)return Promise.reject(Error('Đang tách một ảnh khác, hãy đợi hoàn tất.'));
  clearTimeout(idleTimer);if(!child)start();
  return new Promise((resolve,reject)=>{
    active={id:++id,resolve,reject,timer:setTimeout(stopU2net,90000)};
    child.stdin.write(JSON.stringify({id:active.id,image:image.split(',')[1],...details})+'\n');
  });
}
export function removeWithU2net(image){return requestRemoval(image);}
const MAX_STROKE_POINTS=2500,MAX_BRUSH_RADIUS=60,DEFAULT_BRUSH_RADIUS=4;
// Chuẩn hóa từng điểm nét; worker Python kiểm tra lại giới hạn theo kích thước ảnh.
function cleanStroke(s){
  const valid=s&&typeof s==='object'&&Number.isInteger(s.x)&&Number.isInteger(s.y)&&typeof s.keep==='boolean'
    &&(s.r===undefined||(Number.isInteger(s.r)&&s.r>=1&&s.r<=MAX_BRUSH_RADIUS))
    &&(s.new===undefined||typeof s.new==='boolean');
  if(!valid)return null;
  return {x:s.x,y:s.y,keep:s.keep,r:s.r??DEFAULT_BRUSH_RADIUS,new:s.new===true};
}
export function removeWithGrabcut(image,rect,strokes=[]){
  if(!Array.isArray(rect)||rect.length!==4||!rect.every(Number.isInteger))return Promise.reject(Error('Hãy vẽ khung chữ nhật quanh chủ thể trước.'));
  if(!Array.isArray(strokes)||strokes.length>MAX_STROKE_POINTS)return Promise.reject(Error('Quá nhiều nét chỉnh sửa (tối đa 2500 điểm).'));
  const clean=strokes.map(cleanStroke);
  if(clean.includes(null))return Promise.reject(Error('Nét chỉnh sửa không hợp lệ.'));
  return requestRemoval(image,{method:'grabcut',rect,strokes:clean});
}
process.once('exit',()=>child?.kill());
