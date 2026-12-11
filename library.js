// Thư viện sticker dùng chung cho content script, Sticker Studio và trang cài đặt.
// Mô hình v2: lib:index (siêu dữ liệu nhỏ) + lib:data:<id> (ảnh dạng data URL, nạp khi cần).
// Bản v1 cũ (khóa "stickers": mảng {id,name,data}) được chuyển tự động, không xóa dữ liệu cũ
// cho tới khi bản v2 ghi thành công.
(root=>{
  const INDEX='lib:index',DATA='lib:data:',LEGACY='stickers';
  const MAX_TOTAL_BYTES=200_000_000,MAX_ITEM_BYTES=2_000_000;
  const DEFAULT_PACK={id:'default',name:'Của tôi',icon:'⭐'};
  let store=null,cache=null,queue=Promise.resolve();
  const listeners=new Set();
  const uid=()=>(root.crypto?.randomUUID?root.crypto.randomUUID():'id'+Date.now().toString(36)+Math.random().toString(36).slice(2,10));
  function area(){return store||(store=root.chrome.storage.local);}
  function use(fakeArea){store=fakeArea;cache=null;}
  // Hàng đợi tuần tự trong từng ngữ cảnh + khóa Web Locks giữa các trang extension; mỗi lần ghi đọc lại index mới nhất từ kho.
  const locked=job=>root.navigator?.locks?.request?root.navigator.locks.request('sticker-library',job):job();
  function serial(job){const run=queue.then(()=>locked(job),()=>locked(job));queue=run.catch(()=>{});return run;}
  async function fresh(){cache=null;return structuredClone(await load());}
  const emit=()=>{for(const cb of listeners){try{cb(cache);}catch{}}};
  const dataBytes=url=>Math.floor((url.length-url.indexOf(',')-1)*3/4);
  function validDataUrl(url){return typeof url==='string'&&/^data:image\/(png|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(url);}
  function normalizeIndex(raw){
    const index={version:2,packs:[],stickers:[]};
    const packs=Array.isArray(raw?.packs)?raw.packs:[];
    for(const p of packs){if(p&&typeof p.id==='string'&&typeof p.name==='string'&&!index.packs.some(x=>x.id===p.id))index.packs.push({id:p.id,name:p.name.slice(0,60),icon:typeof p.icon==='string'?p.icon.slice(0,300000):''});}
    if(!index.packs.some(p=>p.id===DEFAULT_PACK.id))index.packs.unshift({...DEFAULT_PACK});
    const list=Array.isArray(raw?.stickers)?raw.stickers:[];
    for(const s of list){
      if(!s||typeof s.id!=='string'||index.stickers.some(x=>x.id===s.id))continue;
      index.stickers.push({
        id:s.id,name:String(s.name||'Sticker').slice(0,80),
        packId:index.packs.some(p=>p.id===s.packId)?s.packId:DEFAULT_PACK.id,
        mime:s.mime==='image/webp'||s.mime==='image/gif'?s.mime:'image/png',
        animated:s.animated===true,w:Number(s.w)||0,h:Number(s.h)||0,bytes:Number(s.bytes)||0,
        favorite:s.favorite===true,lastUsed:Number(s.lastUsed)||0,createdAt:Number(s.createdAt)||0,
        tags:Array.isArray(s.tags)?s.tags.filter(t=>typeof t==='string').slice(0,20):[]
      });
    }
    return index;
  }
  async function load(){
    if(cache)return cache;
    const stored=await area().get([INDEX,LEGACY]);
    if(stored[INDEX]){cache=normalizeIndex(stored[INDEX]);return cache;}
    const legacy=Array.isArray(stored[LEGACY])?stored[LEGACY]:[];
    const index=normalizeIndex({packs:[],stickers:[]});
    const items={};
    for(const s of legacy){
      if(!s||typeof s.id!=='string'||!validDataUrl(s.data))continue;
      items[DATA+s.id]=s.data;
      index.stickers.push({id:s.id,name:String(s.name||'Sticker').slice(0,80),packId:DEFAULT_PACK.id,mime:'image/png',animated:false,w:0,h:0,bytes:dataBytes(s.data),favorite:false,lastUsed:0,createdAt:0,tags:[]});
    }
    await area().set({...items,[INDEX]:index});
    if(legacy.length)await area().remove(LEGACY);
    cache=index;return cache;
  }
  async function save(index){await area().set({[INDEX]:index});cache=index;emit();}
  const totalBytes=index=>index.stickers.reduce((n,s)=>n+s.bytes,0);
  function add(item){
    return serial(async()=>{
      const index=await fresh();
      if(!validDataUrl(item.dataUrl))throw Error('Ảnh sticker không hợp lệ (cần PNG/WebP/GIF).');
      const bytes=dataBytes(item.dataUrl);
      if(bytes>MAX_ITEM_BYTES)throw Error('Sticker quá lớn (tối đa 2 MB).');
      if(totalBytes(index)+bytes>MAX_TOTAL_BYTES)throw Error('Thư viện đã đầy (200 MB). Hãy sao lưu và xóa bớt.');
      const mime=item.dataUrl.slice(5,item.dataUrl.indexOf(';'));
      const sticker={id:uid(),name:String(item.name||'Sticker').trim().slice(0,80)||'Sticker',packId:index.packs.some(p=>p.id===item.packId)?item.packId:DEFAULT_PACK.id,mime,animated:item.animated===true,w:Number(item.w)||0,h:Number(item.h)||0,bytes,favorite:false,lastUsed:0,createdAt:Date.now(),tags:[]};
      await area().set({[DATA+sticker.id]:item.dataUrl});
      index.stickers.push(sticker);
      await save(index);return sticker;
    });
  }
  function remove(id){
    return serial(async()=>{
      const index=await fresh();
      index.stickers=index.stickers.filter(s=>s.id!==id);
      await save(index);await area().remove(DATA+id);
    });
  }
  function update(id,patch){
    return serial(async()=>{
      const index=await fresh();
      const s=index.stickers.find(x=>x.id===id);if(!s)throw Error('Không tìm thấy sticker.');
      if(typeof patch.name==='string')s.name=patch.name.trim().slice(0,80)||s.name;
      if(typeof patch.packId==='string'&&index.packs.some(p=>p.id===patch.packId))s.packId=patch.packId;
      if(typeof patch.favorite==='boolean')s.favorite=patch.favorite;
      if(Array.isArray(patch.tags))s.tags=patch.tags.filter(t=>typeof t==='string').slice(0,20);
      await save(index);return s;
    });
  }
  const markUsed=id=>serial(async()=>{
    const index=await fresh();
    const s=index.stickers.find(x=>x.id===id);if(!s)return;
    s.lastUsed=Date.now();await save(index);
  });
  const toggleFavorite=async id=>{const s=(await load()).stickers.find(x=>x.id===id);if(!s)throw Error('Không tìm thấy sticker.');return update(id,{favorite:!s.favorite});};
  function addPack(name,icon=''){
    return serial(async()=>{
      const index=await fresh();
      const pack={id:uid(),name:String(name||'').trim().slice(0,60),icon:String(icon).slice(0,300000)};
      if(!pack.name)throw Error('Tên bộ sticker không được để trống.');
      index.packs.push(pack);await save(index);return pack;
    });
  }
  function updatePack(id,patch){
    return serial(async()=>{
      const index=await fresh();
      const pack=index.packs.find(p=>p.id===id);if(!pack)throw Error('Không tìm thấy bộ sticker.');
      if(typeof patch.name==='string'&&patch.name.trim())pack.name=patch.name.trim().slice(0,60);
      if(typeof patch.icon==='string')pack.icon=patch.icon.slice(0,300000);
      await save(index);return pack;
    });
  }
  // Xóa bộ: sticker chuyển về bộ mặc định, không xóa ảnh.
  function removePack(id){
    return serial(async()=>{
      if(id===DEFAULT_PACK.id)throw Error('Không thể xóa bộ mặc định.');
      const index=await fresh();
      index.packs=index.packs.filter(p=>p.id!==id);
      for(const s of index.stickers)if(s.packId===id)s.packId=DEFAULT_PACK.id;
      await save(index);
    });
  }
  async function getData(ids){
    const keys=ids.map(id=>DATA+id),got=await area().get(keys);
    const out={};for(const id of ids)if(got[DATA+id])out[id]=got[DATA+id];return out;
  }
  // Sao lưu đầy đủ (kể cả ảnh) ở định dạng v2; restore chấp nhận cả v1 cũ.
  async function exportAll(){
    const index=await load(),data=await getData(index.stickers.map(s=>s.id));
    return {version:2,packs:index.packs,stickers:index.stickers.filter(s=>data[s.id]).map(s=>({...s,data:data[s.id]}))};
  }
  async function importAll(pack,{replace=false}={}){
    if(!pack||![1,2].includes(pack.version)||!Array.isArray(pack.stickers)||pack.stickers.length>2000)throw Error('Sai định dạng sao lưu.');
    const packMap=new Map();
    // Kiểm tra toàn bộ trước khi xóa bất cứ thứ gì: import lỗi không được làm mất thư viện hiện có.
    let incoming=0;
    for(const s of pack.stickers){
      if(!s||!validDataUrl(s.data))throw Error('Sticker trong bản sao lưu không hợp lệ.');
      const n=dataBytes(s.data);if(n>MAX_ITEM_BYTES)throw Error('Sticker trong bản sao lưu quá lớn (tối đa 2 MB).');incoming+=n;
    }
    if(incoming>MAX_TOTAL_BYTES)throw Error('Bản sao lưu vượt giới hạn 200 MB.');
    if(replace){
      const old=await load();await serial(async()=>{await area().remove(old.stickers.map(s=>DATA+s.id));await save(normalizeIndex({packs:[],stickers:[]}));});
    }
    if(pack.version===2)for(const p of pack.packs||[]){
      if(!p||typeof p.name!=='string')continue;
      if(p.id===DEFAULT_PACK.id){packMap.set(p.id,p.id);continue;}
      const existing=(await load()).packs.find(x=>x.name===p.name);
      packMap.set(p.id,(existing||await addPack(p.name,p.icon||'')).id);
    }
    let count=0;
    for(const s of pack.stickers){
      if(!s||!validDataUrl(s.data))throw Error('Sticker trong bản sao lưu không hợp lệ.');
      await add({name:s.name,dataUrl:s.data,animated:s.animated===true,w:s.w,h:s.h,packId:packMap.get(s.packId)||DEFAULT_PACK.id});count++;
    }
    return count;
  }
  function onChange(cb){
    listeners.add(cb);
    return ()=>listeners.delete(cb);
  }
  // Chỉ nghe thay đổi từ ngữ cảnh khác (tab/Studio khác); thay đổi cục bộ đã emit trực tiếp.
  function watch(){
    root.chrome?.storage?.onChanged?.addListener((changes,areaName)=>{
      if(areaName==='local'&&changes[INDEX]){cache=changes[INDEX].newValue?normalizeIndex(changes[INDEX].newValue):null;load().then(emit,()=>{});}
    });
  }
  const api={load,add,remove,update,markUsed,toggleFavorite,addPack,updatePack,removePack,getData,exportAll,importAll,onChange,watch,use,DEFAULT_PACK,normalizeIndex,validDataUrl};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.StickerLibrary=api;
})(typeof globalThis!=='undefined'?globalThis:this);
