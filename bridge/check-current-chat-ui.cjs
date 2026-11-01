// Isolated UI smoke check: mocked Messenger, mocked bridge, no real messages.
const {chromium}=require(process.env.STICKER_PLAYWRIGHT);
const path=require('node:path');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'});
 try{
  const page=await browser.newPage();
  await page.route('**/*',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><title>Mock chat</title><div role="textbox" contenteditable="true"></div>'}));
  await page.goto('https://www.messenger.com/e2ee/t/90001');
  await page.evaluate(()=>{
   const attach=Element.prototype.attachShadow;Element.prototype.attachShadow=function(options){return attach.call(this,{...options,mode:'open'});};
   const canvas=document.createElement('canvas');canvas.width=2;canvas.height=2;
   window.testSends=[];window.testRoutes=0;window.testWebP=0;window.testAIRequests=0;window.testGrabcutRequests=[];
   const encode=HTMLCanvasElement.prototype.toDataURL;HTMLCanvasElement.prototype.toDataURL=function(...args){if(args[0]==='image/webp')window.testWebP++;return encode.apply(this,args);};
   const data={stickers:[{id:'mock',name:'Mock sticker',data:canvas.toDataURL()}],routeBindings:{}};
   window.chrome={storage:{local:{get:async defaults=>({...defaults,...data}),set:async next=>Object.assign(data,next)},onChanged:{addListener(fn){window.testStorageChange=fn;}}},runtime:{
    sendMessage:async msg=>{
     if(msg.type==='bridge-resolve-chat')return {ok:true,data:{recipientId:msg.identity.userId,name:'New mock person'}};
     if(msg.type==='remove-background'){if(msg.method==='grabcut')window.testGrabcutRequests.push(msg);else window.testAIRequests++;return {ok:true,data:{image:canvas.toDataURL(),elapsedMs:10}};}
     if(msg.type==='bridge-routes'){window.testRoutes++;return {ok:true,data:{ready:true,routes:[{recipientId:'10001',name:'Mock recipient'}]}};}
     if(msg.type==='bridge-sticker'){window.testSends.push(msg);return {ok:true,data:{messageId:'mock-message'}};}
     return {ok:true,data:{ready:true,phase:'ready'}};
    }
   }};
  });
  await page.addScriptTag({path:path.resolve(__dirname,'../image.js')});
  await page.addScriptTag({path:path.resolve(__dirname,'../chat-recipient.js')});
  await page.addScriptTag({path:path.resolve(__dirname,'../content.js')});
  await page.getByRole('button',{name:'✦ Sticker của tôi',exact:true}).click();
  await page.locator('.choose').click();
  const send=page.getByRole('button',{name:'Chọn người nhận trước khi gửi',exact:true});
  await send.waitFor();assert.equal(await send.isDisabled(),true);
  await page.getByLabel('Người nhận E2EE').selectOption('10001');
  assert.equal(await page.getByRole('button',{name:'Gửi vào chat hiện tại',exact:true}).isEnabled(),true);
  let dialogs=0;page.on('dialog',dialog=>{dialogs++;dialog.dismiss();});
  await page.getByRole('button',{name:'Gửi vào chat hiện tại',exact:true}).click();
  await page.waitForFunction(()=>window.testSends.length===1);
  await page.waitForFunction(()=>document.querySelector('#homemade-stickers-host').shadowRoot.querySelector('#send-feedback').textContent==='');
  await page.locator('.choose').click();
  await page.waitForFunction(()=>window.testSends.length===2);
  assert.equal(await page.evaluate(()=>window.testRoutes),1);
  assert.equal(await page.evaluate(()=>window.testWebP),1);
  assert.equal(dialogs,0);
  await page.evaluate(()=>history.pushState({},'', '/e2ee/t/90002'));
  await page.waitForFunction(()=>document.querySelector('#homemade-stickers-host').shadowRoot.querySelector('#fallback select').value==='');
  assert.equal(await page.getByRole('button',{name:'Chọn người nhận trước khi gửi',exact:true}).isDisabled(),true);
  assert.equal(await page.evaluate(()=>window.testSends.length),2);
  const fixture=await page.evaluate(()=>{
   const c=document.createElement('canvas');c.width=20;c.height=20;const ctx=c.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,20,20);ctx.fillStyle='blue';ctx.fillRect(5,5,10,10);return c.toDataURL();
  });
  const libraryWidth=await page.locator('.panel').evaluate(p=>p.getBoundingClientRect().width);
  await page.locator('#files').setInputFiles({name:'preview.png',mimeType:'image/png',buffer:Buffer.from(fixture.split(',')[1],'base64')});
  await page.locator('#editor-preview').waitFor({state:'visible'});
  assert.ok(await page.locator('.panel').evaluate(p=>p.getBoundingClientRect().width)>libraryWidth);
  assert.ok(await page.locator('#editor-preview').evaluate(p=>p.getBoundingClientRect().height)>180);
  await page.waitForFunction(()=>document.querySelector('#homemade-stickers-host').shadowRoot.querySelector('#editor-preview').naturalWidth===20);
  assert.equal(await page.locator('#inspect').isVisible(),false);
  const before=await page.locator('#editor-preview').getAttribute('src');
  const coords=await page.locator('#grab-overlay').evaluate(c=>{const r=c.getBoundingClientRect(),s=Math.min(r.width/c.width,r.height/c.height),x=r.x+(r.width-c.width*s)/2,y=r.y+(r.height-c.height*s)/2;return {x1:x+2*s,y1:y+2*s,x2:x+17*s,y2:y+17*s};});
  await page.mouse.move(coords.x1,coords.y1);await page.mouse.down();await page.mouse.move(coords.x2,coords.y2,{steps:8});await page.mouse.up();
  assert.equal(await page.getByRole('button',{name:'GrabCut',exact:true}).isEnabled(),true);
  await page.getByRole('button',{name:'GrabCut',exact:true}).click();
  await page.waitForFunction(()=>window.testGrabcutRequests.length===1);
  const grabRequest=await page.evaluate(()=>window.testGrabcutRequests[0]);assert.deepEqual(grabRequest.rect,[2,2,16,16]);
  await page.getByRole('button',{name:'Ảnh gốc',exact:true}).click();
  await page.getByRole('button',{name:'Tách nền trơn',exact:true}).click();
  await page.waitForFunction(before=>document.querySelector('#homemade-stickers-host').shadowRoot.querySelector('#editor-preview').src!==before,before);
  await page.getByRole('button',{name:'Ảnh gốc',exact:true}).click();
  assert.equal(await page.locator('#editor-preview').getAttribute('src'),before);
  await page.getByRole('button',{name:'Tách nền AI',exact:true}).click();
  await page.waitForFunction(before=>document.querySelector('#homemade-stickers-host').shadowRoot.querySelector('#editor-preview').src!==before,before);
  assert.equal(await page.evaluate(()=>window.testAIRequests),1);
  await page.getByRole('button',{name:'Ảnh gốc',exact:true}).click();
  assert.equal(await page.locator('#editor-preview').getAttribute('src'),before);
  await page.getByRole('button',{name:'Hủy',exact:true}).click();
  assert.equal(await page.locator('.panel').evaluate(p=>p.getBoundingClientRect().width),libraryWidth);
  await page.locator('#files').setInputFiles({name:'preview-save.png',mimeType:'image/png',buffer:Buffer.from(fixture.split(',')[1],'base64')});
  await page.locator('#editor-preview').waitFor({state:'visible'});
  await page.getByRole('button',{name:'Lưu sticker',exact:true}).click();
  await page.locator('#library').waitFor({state:'visible'});
  assert.equal(await page.locator('.panel').evaluate(p=>p.getBoundingClientRect().width),libraryWidth);
  await page.evaluate(fixture=>{
   window.testStorageChange({stickers:{newValue:Array.from({length:30},(_,i)=>({id:String(i),name:'VeryLongStickerName'.repeat(12)+i,data:fixture}))}},'local');
  },fixture);
  const dimensions=await page.locator('.grid').evaluate(grid=>({vertical:grid.scrollHeight>grid.clientHeight,noHorizontal:grid.scrollWidth<=grid.clientWidth,columns:getComputedStyle(grid).gridTemplateColumns.split(' ').length}));
  assert.equal(dimensions.vertical,true);assert.equal(dimensions.noHorizontal,true);assert.equal(dimensions.columns,3);
  await page.evaluate(()=>{
    const main=document.createElement('main');main.setAttribute('role','main');main.innerHTML='<a href="https://www.facebook.com/profile.php?id=100000000000002">New mock person</a>';document.body.prepend(main);
    history.pushState({},'', '/e2ee/t/90003');
  });
  await page.locator('.choose').first().click();
  await page.waitForFunction(()=>window.testSends.length===3);
  assert.equal(await page.evaluate(()=>window.testSends[2].recipientId),'100000000000002');
  assert.equal(dialogs,0);
  console.log('PASS: send flow, preview edits, 30 long-name stickers wrap into 3 columns with vertical scroll and no horizontal overflow. No real messages sent.');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
