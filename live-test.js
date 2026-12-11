// Trình hướng dẫn kiểm thử gửi sticker thật: mọi bước gửi đều do người dùng bấm và xác nhận.
(()=>{
  const $=id=>document.getElementById(id),status=t=>{$('lt-status').textContent=t;};
  const call=(path,method,body)=>chrome.runtime.sendMessage({type:'bridge-call',path,method,body}).then(r=>{if(!r?.ok)throw Error(r?.error||'Extension không phản hồi.');return r.data;});
  const ask=message=>chrome.runtime.sendMessage(message).then(r=>{if(!r?.ok)throw Error(r?.error||'Extension không phản hồi.');return r.data;});
  let account=null,recipient=null,webp=null,plan=null,sticker=null,sent=null,builtin=false;
  async function checkAccount(){
    try{
      const data=await call('/account');
      if(!data.ready){$('lt-account').textContent='E2EE chưa sẵn sàng. Kết nối ở phía trên rồi bấm lại.';return;}
      account=data;$('lt-account').textContent='Tài khoản đang kết nối: '+(data.name||'(chưa lấy được tên)')+' — ID '+data.accountId;
    }catch(e){$('lt-account').textContent='Không đọc được tài khoản: '+e.message;}
  }
  $('lt-allow').onchange=async()=>{
    if(!$('lt-allow').checked){$('lt-step2').disabled=$('lt-step3').disabled=true;return;}
    await checkAccount();
    if(!account){$('lt-allow').checked=false;return;}
    $('lt-step2').disabled=false;
    const lib=await StickerLibrary.load();
    $('lt-sticker').replaceChildren(...lib.stickers.filter(s=>!s.animated).map(s=>Object.assign(document.createElement('option'),{value:s.id,textContent:s.name+' ('+s.mime+')'})));
  };
  function pick(route){recipient=route;$('lt-step3').disabled=false;status('Người nhận đã chọn: '+route.name+' (ID '+route.recipientId+').');}
  async function search(query){
    const data=await ask({type:'bridge-search',query});
    const list=$('lt-recipients');list.replaceChildren(...data.routes.map(r=>Object.assign(document.createElement('option'),{value:r.recipientId,textContent:r.name+' — ID '+r.recipientId})));
    list.onchange=()=>{const r=data.routes.find(x=>x.recipientId===list.value);if(r)pick(r);};
    return data.routes;
  }
  $('lt-self').onclick=async()=>{
    try{const routes=await search(account.accountId);const me=routes.find(r=>r.recipientId===account.accountId);if(!me)throw Error('Không tra cứu được chính tài khoản.');pick(me);$('lt-recipients').value=me.recipientId;}
    catch(e){status('Chưa chọn được chính mình: '+e.message+'. Hãy chọn một người nhận khác.');}
  };
  $('lt-search').onclick=async()=>{try{const r=await search($('lt-query').value.trim());status(r.length?'Chọn đúng người trong danh sách.':'Không có kết quả.');}catch(e){status(e.message);}};
  function load(src){return new Promise((res,rej)=>{const i=new Image();i.onload=()=>res(i);i.onerror=()=>rej(Error('Ảnh không hợp lệ.'));i.src=src;});}
  async function toWebp(src){
    const img=await load(src),c=document.createElement('canvas');c.width=c.height=512;
    const k=Math.min(480/img.width,480/img.height);c.getContext('2d').drawImage(img,(512-img.width*k)/2,(512-img.height*k)/2,img.width*k,img.height*k);
    const url=c.toDataURL('image/webp',1);if(!url.startsWith('data:image/webp;base64,'))throw Error('Trình duyệt chưa xuất được WebP.');return url.split(',')[1];
  }
  function builtinImage(){
    const c=document.createElement('canvas');c.width=c.height=256;const x=c.getContext('2d');
    x.fillStyle='#ffcc33';x.beginPath();x.arc(128,128,100,0,7);x.fill();x.lineWidth=8;x.strokeStyle='#cc8800';x.stroke();
    x.fillStyle='#222';x.beginPath();x.arc(96,105,12,0,7);x.arc(160,105,12,0,7);x.fill();
    x.beginPath();x.arc(128,140,50,0.15*Math.PI,0.85*Math.PI);x.lineWidth=9;x.strokeStyle='#222';x.stroke();
    return c.toDataURL('image/png');
  }
  $('lt-builtin').onclick=()=>{builtin=true;sticker={name:'Sticker thử tự tạo',data:builtinImage()};status('Đã chọn sticker thử tự tạo.');};
  $('lt-sticker').onchange=()=>{builtin=false;sticker=null;};
  $('lt-prepare').onclick=async()=>{
    try{
      $('lt-review').hidden=true;$('lt-confirm').checked=false;$('lt-send').disabled=true;
      if(!builtin&&!sticker){const id=$('lt-sticker').value;if(!id)throw Error('Chưa chọn sticker.');const data=(await StickerLibrary.getData([id]))[id];if(!data)throw Error('Không đọc được sticker.');sticker={name:$('lt-sticker').selectedOptions[0].textContent,data};}
      webp=await toWebp(sticker.data);
      plan=await call('/live-test/prepare','POST',{recipientId:recipient.recipientId,threadId:recipient.recipientId,webp});
      const rows=[['Tài khoản gửi',plan.account.name+' — ID '+plan.account.id],['Người nhận',(plan.recipient.name||'(chưa lấy được tên)')+' — ID '+plan.recipient.id+(plan.recipient.isSelf?' (chính bạn)':'')+(plan.recipient.group?' (nhóm)':'')],['Sticker',sticker.name],['Định dạng',(plan.sticker.animated?'WebP động':'WebP tĩnh')+', '+plan.sticker.width+'×'+plan.sticker.height+', '+plan.sticker.bytes+' byte, '+(plan.sticker.alpha?'có kênh trong suốt':'KHÔNG có kênh trong suốt')],['Dấu vân tay',plan.sticker.sha256]];
      $('lt-table').replaceChildren(...rows.map(([k,v])=>{const tr=document.createElement('tr'),a=document.createElement('th'),b=document.createElement('td');a.textContent=k;b.textContent=v;a.style.textAlign='left';tr.append(a,b);return tr;}));
      $('lt-image').src='data:image/webp;base64,'+webp;$('lt-review').hidden=false;
      status('Chưa gửi gì. Mã xác nhận hết hạn sau 2 phút.');
    }catch(e){status('Không chuẩn bị được: '+e.message);}
  };
  $('lt-confirm').onchange=()=>{$('lt-send').disabled=!$('lt-confirm').checked||!plan;};
  $('lt-send').onclick=async()=>{
    if(!plan||!$('lt-confirm').checked)return;
    $('lt-send').disabled=true;const token=plan.token;plan=null;
    try{
      status('Đang gửi…');sent=await call('/live-test/send','POST',{token});
      $('lt-review').hidden=true;$('lt-verify').hidden=false;
      $('lt-sent-info').textContent='Máy chủ Meta/thư viện đã nhận lệnh gửi (mã tin '+sent.messageId+'). Điều này CHƯA chứng minh sticker hiển thị đúng. Hãy mở cuộc trò chuyện trên trình duyệt và điện thoại rồi trả lời:';
      const questions=[['inHistory','Sticker xuất hiện trong lịch sử cuộc trò chuyện'],['nativeSticker','Hiển thị là sticker gốc (không có khung ảnh đính kèm, không bấm mở xem ảnh được)'],['animates','Sticker động có chuyển động (bỏ qua nếu là sticker tĩnh)'],['transparent','Nền trong suốt (không có nền trắng/đen)'],['browser','Đã kiểm tra trên trình duyệt'],['phone','Đã kiểm tra trên điện thoại (ứng dụng Messenger)']];
      $('lt-questions').replaceChildren(...questions.map(([key,text])=>{
        const p=document.createElement('p');p.append(text+': ');
        for(const [value,label] of [['yes','Có'],['no','Không'],['na','Chưa kiểm tra']]){const l=document.createElement('label'),r=document.createElement('input');r.type='radio';r.name='q-'+key;r.value=value;if(value==='na')r.checked=true;l.append(r,' '+label+' ');p.append(l);}
        return p;
      }));
      status('Đã gửi một sticker. Không gửi lại; hãy kiểm tra chat.');
    }catch(e){status('Chưa xác nhận gửi: '+e.message+'. Kiểm tra cuộc trò chuyện trước khi thử lại để tránh gửi trùng.');}
  };
  $('lt-record').onclick=async()=>{
    const answers={};for(const key of ['inHistory','nativeSticker','animates','transparent','browser','phone'])answers[key]=document.querySelector('input[name="q-'+key+'"]:checked')?.value||'na';
    try{await call('/live-test/verify','POST',{testId:sent.testId,answers});status('Đã ghi vào bridge/private/live-test-log.json: '+JSON.stringify(answers));}catch(e){status(e.message);}
  };
})();
