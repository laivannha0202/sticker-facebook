// Gửi sticker E2EE bằng lời gọi native CHẠY NGOÀI luồng chính (koffi .async).
// Nguyên nhân gốc lỗi timeout: meta-messenger.js gọi hàm native đồng bộ trong setTimeout(0), nên khi
// MxSendE2EESticker chờ mạng/Meta, toàn bộ vòng lặp sự kiện Node (kể cả HTTP /status) bị treo.
import koffi from 'koffi';
import JSONBig from 'yumi-json-bigint';
const J=JSONBig({useNativeBigInt:true,parseAsBigInt32:true});
export function createNativeCaller(libFile){
  const lib=koffi.load(libFile),fns=new Map();
  return (name,payload)=>new Promise((resolve,reject)=>{
    let fn=fns.get(name);if(!fn){fn=lib.func(name,'str',['str']);fns.set(name,fn);}
    fn.async(J.stringify(payload),(error,out)=>{
      if(error)return reject(error);
      let parsed;try{parsed=J.parse(out);}catch{return reject(Error('Native trả dữ liệu không hợp lệ.'));}
      if(!parsed.ok)return reject(Error(parsed.error||'Unknown error'));
      resolve(parsed.data);
    });
  });
}
export const sendStickerAsync=(call,handle,chatJid,data,mimeType='image/webp')=>call('MxSendE2EESticker',{handle,options:{chatJid,data:Array.from(data),mimeType}});
