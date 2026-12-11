// Trình hướng dẫn kiểm thử gửi sticker thật: mọi bước gửi đều do người dùng bấm và xác nhận.
// Chuẩn bị ảnh dùng chung StickerPrep với Sticker Picker (WebP động giữ nguyên byte, GIF động -> WebP động).
(()=>{
  const $=id=>document.getElementById(id),status=t=>{$('lt-status').textContent=t;};
  const ask=message=>chrome.runtime.sendMessage(message).then(r=>{if(!r?.ok)throw Object.assign(Error(r?.error||'Extension không phản hồi.'),{code:r?.code});return r.data;});
  const call=(path,method,body)=>ask({type:'bridge-call',path,method,body});
  const BUILTIN='builtin';
  let account=null,recipient=null,plan=null,sent=null,selectedId=null,lib=null,builtinUrl=null;
  const ACTIVE=new Set(['preparing','pending','sending']);
  const sleep=ms=>new Promise(r=>setTimeout(r,ms));

  function cancelPlan(){plan=null;$('lt-review').hidden=true;$('lt-confirm').checked=false;$('lt-send').disabled=true;}
  async function checkAccount(){
    try{
      const data=await call('/account');
      if(!data.ready){$('lt-account').textContent='E2EE chưa sẵn sàng. Kết nối ở phía trên rồi bấm lại.';return null;}
      if(account&&account.accountId!==data.accountId){recipient=null;cancelPlan();$('lt-step3').disabled=true;status('Tài khoản đã thay đổi: chọn lại người nhận và xác nhận lại.');}
      account=data;$('lt-account').textContent='Tài khoản đang kết nối: '+(data.name||'(chưa lấy được tên)')+' — ID '+data.accountId;return data;
    }catch(e){$('lt-account').textContent='Không đọc được tài khoản: '+e.message;return null;}
  }

  // ---- Danh sách sticker: hiển thị toàn bộ, kể cả sticker động; không âm thầm ẩn ----
  const fmt=n=>n>=1e6?(n/1e6).toFixed(2)+' MB':Math.max(1,Math.round(n/1e3))+' KB';
  function card(value,name,thumb,detail,support){
    const label=document.createElement('label');label.style.cssText='display:flex;flex-direction:column;gap:4px;padding:6px;border:1px solid var(--border,#888);border-radius:8px;'+(support.ok?'cursor:pointer':'opacity:.6');
    const input=Object.assign(document.createElement('input'),{type:'radio',name:'lt-pick',value,disabled:!support.ok});
    input.onchange=()=>{selectedId=value;cancelPlan();status('Đã chọn sticker: '+name+'.');};
    const img=Object.assign(document.createElement('img'),{alt:name,width:96,height:96});img.style.cssText='object-fit:contain;align-self:center;background:repeating-conic-gradient(#ccc 0 25%,#fff 0 50%) 0 0/12px 12px';if(thumb)img.src=thumb;
    const title=document.createElement('strong');title.textContent=name;
    const meta=document.createElement('small');meta.textContent=detail;
    const why=document.createElement('small');why.textContent=(support.ok?'✔ ':'✖ ')+support.label+' — '+support.reason;
    label.append(input,img,title,meta,why);if(selectedId===value)input.checked=true;return label;
  }
  async function renderStickers(index){
    lib=index||await StickerLibrary.load();
    const list=$('lt-sticker-list'),cards=[];
    $('lt-sticker-empty').hidden=lib.stickers.length>0;
    const packName=id=>lib.packs.find(p=>p.id===id)?.name||'';
    const thumbs={};
    for(let i=0;i<lib.stickers.length;i+=20)Object.assign(thumbs,await StickerLibrary.getData(lib.stickers.slice(i,i+20).map(s=>s.id)));
    for(const s of lib.stickers){
      const detail=packName(s.packId)+' · '+(s.animated?'động':'tĩnh')+' · '+(s.w&&s.h?s.w+'×'+s.h+' · ':'')+fmt(s.bytes);
      const support=thumbs[s.id]?StickerPrep.support(s):{ok:false,label:'Thiếu dữ liệu',reason:'Có siêu dữ liệu nhưng không còn dữ liệu ảnh'};
      cards.push(card(s.id,s.name,thumbs[s.id],detail,support));
    }
    list.replaceChildren(...cards);
  }
  async function enterStep(){
    $('lt-step2').disabled=false;
    await renderStickers();
  }
  $('lt-allow').onchange=async()=>{
    cancelPlan();
    if(!$('lt-allow').checked){$('lt-step2').disabled=$('lt-step3').disabled=true;return;}
    await checkAccount();
    if(!account){$('lt-allow').checked=false;return;}
    await enterStep();
  };
  StickerLibrary.watch();
  StickerLibrary.onChange(index=>{if(!$('lt-step2').disabled)renderStickers(index).catch(e=>status('Không làm mới được danh sách sticker: '+e.message));});

  function pick(route){recipient=route;cancelPlan();$('lt-step3').disabled=false;status('Người nhận đã chọn: '+route.name+' (ID '+route.recipientId+').');}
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
  function builtinImage(){
    const c=document.createElement('canvas');c.width=c.height=256;const x=c.getContext('2d');
    x.fillStyle='#ffcc33';x.beginPath();x.arc(128,128,100,0,7);x.fill();x.lineWidth=8;x.strokeStyle='#cc8800';x.stroke();
    x.fillStyle='#222';x.beginPath();x.arc(96,105,12,0,7);x.arc(160,105,12,0,7);x.fill();
    x.beginPath();x.arc(128,140,50,0.15*Math.PI,0.85*Math.PI);x.lineWidth=9;x.strokeStyle='#222';x.stroke();
    return c.toDataURL('image/png');
  }
  $('lt-builtin').onclick=()=>{selectedId=BUILTIN;builtinUrl=builtinImage();for(const r of document.querySelectorAll('input[name="lt-pick"]'))r.checked=false;cancelPlan();status('Đã chọn sticker thử tự tạo.');};

  const KIND={kept:'Giữ nguyên byte WebP từ thư viện',converted:'GIF động đã chuyển thành WebP động',rasterized:'Đã chuẩn hóa thành WebP tĩnh 512×512'};
  $('lt-prepare').onclick=async()=>{
    try{
      cancelPlan();
      if(!recipient)throw Error('Chưa chọn người nhận.');
      if(!selectedId)throw Error('Chưa chọn sticker.');
      const checked=await checkAccount();if(!checked)throw Error('Chưa đọc được tài khoản đang kết nối.');
      let name='Sticker thử tự tạo',url=builtinUrl;
      if(selectedId!==BUILTIN){
        const meta=(await StickerLibrary.load()).stickers.find(s=>s.id===selectedId);if(!meta)throw Error('Sticker không còn trong thư viện.');
        url=(await StickerLibrary.getData([selectedId]))[selectedId];if(!url)throw Error('Không đọc được dữ liệu ảnh của sticker.');name=meta.name;
      }
      status('Đang chuẩn bị dữ liệu sticker…');
      const prepared=await StickerPrep.prepare(url,{encode:(frames,delays)=>ask({type:'bridge-encode',frames,delays})});
      const data=await call('/live-test/prepare','POST',{recipientId:recipient.recipientId,threadId:recipient.recipientId,webp:prepared.base64});
      plan={...data,accountId:checked.accountId};
      const rows=[['Tài khoản gửi',data.account.name+' — ID '+data.account.id],['Người nhận',(data.recipient.name||'(chưa lấy được tên)')+' — ID '+data.recipient.id+(data.recipient.isSelf?' (chính bạn)':'')+(data.recipient.group?' (nhóm)':'')],['Sticker',name],['Chuẩn bị',KIND[prepared.kind]],['Định dạng',(data.sticker.animated?'WebP động, '+data.sticker.frames+' khung':'WebP tĩnh')+', '+data.sticker.width+'×'+data.sticker.height+', '+data.sticker.bytes+' byte, '+(data.sticker.alpha?'có kênh trong suốt':'KHÔNG có kênh trong suốt')],['Dấu vân tay',data.sticker.sha256]];
      if(data.warnings?.length)rows.push(['Cảnh báo',data.warnings.join(' | ')]);
      $('lt-table').replaceChildren(...rows.map(([k,v])=>{const tr=document.createElement('tr'),a=document.createElement('th'),b=document.createElement('td');a.textContent=k;b.textContent=v;a.style.textAlign='left';tr.append(a,b);return tr;}));
      $('lt-image').src='data:image/webp;base64,'+prepared.base64;$('lt-review').hidden=false;
      status((data.warnings?.length?'Chưa xác minh hỗ trợ: '+data.warnings.map(w=>w.split(':')[0]).join(', ')+'. ':'')+'Chưa gửi gì. Mã xác nhận hết hạn sau 2 phút và chỉ dùng được cho đúng tài khoản này.');
    }catch(e){status('Không chuẩn bị được: '+e.message);}
  };
  $('lt-confirm').onchange=()=>{$('lt-send').disabled=!$('lt-confirm').checked||!plan;};

  const STAGE_TEXT={preparing:'Đang chuẩn bị…',pending:'Đang xếp hàng…',sending:'Đang gửi (đợi phản hồi từ Meta)…'};
  function showResolve(show){$('lt-resolve').hidden=!show;}
  function showQuestions(){
    const questions=[['inHistory','Sticker xuất hiện trong lịch sử cuộc trò chuyện'],['nativeSticker','Hiển thị là sticker gốc (không có khung ảnh đính kèm, không bấm mở xem ảnh được)'],['animates','Sticker động có chuyển động (bỏ qua nếu là sticker tĩnh)'],['transparent','Nền trong suốt (không có nền trắng/đen)'],['browser','Đã kiểm tra trên trình duyệt'],['phone','Đã kiểm tra trên điện thoại (ứng dụng Messenger)']];
    $('lt-questions').replaceChildren(...questions.map(([key,text])=>{
      const p=document.createElement('p');p.append(text+': ');
      for(const [value,label] of [['yes','Có'],['no','Không'],['na','Chưa kiểm tra']]){const l=document.createElement('label'),r=document.createElement('input');r.type='radio';r.name='q-'+key;r.value=value;if(value==='na')r.checked=true;l.append(r,' '+label+' ');p.append(l);}
      return p;
    }));
  }
  // Hiển thị đúng trạng thái job; 'submitted' KHÔNG được mô tả là đã giao/đã xác minh.
  function render(job){
    sent={...sent,...job};$('lt-review').hidden=true;$('lt-verify').hidden=false;showResolve(false);$('lt-questions').replaceChildren();
    const id=' (mã '+String(job.requestId).slice(0,8)+')';
    if(job.stage==='submitted'||job.stage==='verified'){
      $('lt-sent-info').textContent='Thư viện native báo đã gửi lệnh lên Meta'+(job.messageId?' (mã tin '+job.messageId+')':'')+'. Điều này CHƯA chứng minh sticker hiển thị đúng. Hãy mở cuộc trò chuyện trên trình duyệt và điện thoại rồi trả lời:';
      showQuestions();status('Đã gửi một lệnh gửi'+id+'. Không gửi lại; hãy kiểm tra chat.');
    }else if(job.stage==='unknown'){
      $('lt-sent-info').textContent=(job.message||'Kết quả gửi chưa xác định.')+id;showResolve(true);status('Kết quả chưa xác định'+id+'. KHÔNG gửi lại cho tới khi bạn kiểm tra chat và xác nhận.');
    }else if(job.stage==='failed'){
      $('lt-sent-info').textContent='Gửi thất bại'+id+': '+(job.message||job.code||'')+(job.hint?' '+job.hint:'');status('Gửi thất bại ['+(job.code||'?')+']. Kiểm tra chat trước khi thử lại.');
    }else{
      $('lt-sent-info').textContent=(STAGE_TEXT[job.stage]||job.stage)+id;showResolve(true);status('Chưa có kết quả'+id+'. Bấm "Kiểm tra lại trạng thái" hoặc xem chat; đừng gửi lại.');
    }
  }
  async function follow(job){
    const end=Date.now()+60000;
    while(ACTIVE.has(job.stage)&&Date.now()<end){
      status((STAGE_TEXT[job.stage]||job.stage)+' (mã '+job.requestId.slice(0,8)+')');await sleep(1500);
      try{job=await ask({type:'bridge-send-status',requestId:job.requestId});}catch(e){status('Mất liên lạc khi hỏi trạng thái: '+e.message);break;}
    }
    return job;
  }
  $('lt-send').onclick=async()=>{
    if(!plan||!$('lt-confirm').checked)return;
    $('lt-send').disabled=true;const current=plan;plan=null;
    try{
      const now=await call('/account');
      if(!now.ready||now.accountId!==current.accountId){cancelPlan();status('Tài khoản đã thay đổi hoặc chưa sẵn sàng. Chưa gửi gì; chuẩn bị lại.');return;}
      const requestId=crypto.randomUUID();
      sent={requestId,testId:null};
      status('Đang gửi…');
      let job;
      try{job=await call('/live-test/send','POST',{token:current.token,requestId});}
      catch(e){
        if(e.code==='SEND_RESPONSE_TIMEOUT'){
          // Giữ nguyên requestId và chỉ hỏi trạng thái; tuyệt đối không gửi mới.
          try{job=await ask({type:'bridge-send-status',requestId});}catch(e2){job={requestId,stage:'unknown',message:e2.code==='SEND_JOB_NOT_FOUND'?'Cầu nối không có requestId này trong kho job. Chưa thể kết luận lệnh chưa được nhận (bridge có thể đã khởi động lại, kho job lỗi ghi, hoặc lệnh đến muộn). Kiểm tra cuộc trò chuyện.':'Không hỏi được trạng thái từ cầu nối ('+(e2.code||'?')+'): chưa rõ lệnh gửi đã được thực hiện hay chưa.'};}
        }else throw e;
      }
      sent.testId=job.testId||sent.testId;
      job=await follow(job);render(job);
    }catch(e){status('Chưa xác nhận gửi: '+e.message+'. Kiểm tra cuộc trò chuyện trước khi thử lại để tránh gửi trùng.');}
  };
  async function resolve(outcome){
    try{const job=await call('/send-resolve','POST',{requestId:sent.requestId,outcome});render(job);}catch(e){status(e.message);}
  }
  $('lt-seen').onclick=()=>resolve('seen');
  $('lt-not-seen').onclick=()=>resolve('not-seen');
  $('lt-refresh').onclick=async()=>{try{render(await follow(await ask({type:'bridge-send-status',requestId:sent.requestId})));}catch(e){status('Không tra được trạng thái: '+e.message);}};
  $('lt-record').onclick=async()=>{
    const answers={};for(const key of ['inHistory','nativeSticker','animates','transparent','browser','phone'])answers[key]=document.querySelector('input[name="q-'+key+'"]:checked')?.value||'na';
    try{
      if(!sent?.testId){status('KHÔNG lưu được: lần gửi này không có bản ghi kiểm thử (testId) trong bridge. Kết quả của bạn chưa được ghi ở đâu cả.');return;}
      if(sent.requestId&&sent.stage==='submitted'&&answers.inHistory==='yes')await call('/send-resolve','POST',{requestId:sent.requestId,outcome:'seen'});
      await call('/live-test/verify','POST',{testId:sent.testId,answers});
      status('Đã ghi vào bridge/private/live-test-log.json: '+JSON.stringify(answers));
    }catch(e){status('Chưa lưu được kết quả: '+e.message);}
  };
})();
