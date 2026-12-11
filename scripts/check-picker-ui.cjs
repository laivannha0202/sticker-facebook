// Kiểm thử giao diện picker trên TRANG DOM GIẢ LẬP (không phải Facebook/Messenger thật).
// chrome.* là shim chỉ dùng trong script này; không gửi gì ra mạng. Ảnh chụp ghi vào OUT (mặc định thư mục tạm).
const {chromium}=require(process.env.STICKER_PLAYWRIGHT||'C:/Users/Lai Van Nha/AppData/Roaming/npm/node_modules/@playwright/cli/node_modules/playwright-core');
const sharp=require('../bridge/node_modules/sharp');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const root=path.resolve(__dirname,'..'),OUT=process.env.OUT||fs.mkdtempSync(path.join(os.tmpdir(),'picker-'));
const files=['chat-recipient.js','library.js','picker-logic.js','picker-ui.js','webp-info.js','sticker-prep.js','content.js'];
async function seed(){
  const colors=['#ff5a5f','#ffb400','#00a699','#7b0051','#0866ff','#e41e3f','#42b72a','#a033ff','#ff7a00','#14b8a6','#6366f1','#f43f5e','#84cc16','#06b6d4'];
  const mk=async(c,shape)=>{const svg=shape==='sq'?`<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect x="40" y="40" width="176" height="176" rx="40" fill="${c}"/></svg>`:`<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><circle cx="128" cy="128" r="96" fill="${c}"/><circle cx="96" cy="108" r="12"/><circle cx="160" cy="108" r="12"/></svg>`;return 'data:image/png;base64,'+(await sharp(Buffer.from(svg)).png().toBuffer()).toString('base64');};
  const frames=[];for(let i=0;i<4;i++){frames.push(await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128"><circle cx="${30+i*22}" cy="64" r="24" fill="#0866ff"/></svg>`)).ensureAlpha().raw().toBuffer());}
  const anim=await sharp(Buffer.concat(frames),{raw:{width:128,height:128*4,channels:4,pageHeight:128}}).webp({delay:[150,150,150,150],loop:0}).toBuffer();
  const packs=[{id:'default',name:'Của tôi',icon:'⭐'},{id:'p2',name:'Vui',icon:'😀'},{id:'p3',name:'Mèo',icon:'🐱'}];
  const stickers=[],data={};let n=0;
  for(const c of colors){const id='s'+(n++);data['lib:data:'+id]=await mk(c,n%2?'sq':'c');stickers.push({id,name:'Sticker '+n,packId:n%3?'default':'p2',mime:'image/png',animated:false,w:256,h:256,bytes:3000,favorite:n%4===0,lastUsed:n%5===0?Date.now()-n*1000:0,createdAt:n,tags:[]});}
  for(let i=0;i<2;i++){const id='a'+i;data['lib:data:'+id]='data:image/webp;base64,'+anim.toString('base64');stickers.push({id,name:'Động '+(i+1),packId:'p3',mime:'image/webp',animated:true,w:128,h:128,bytes:anim.length,favorite:false,lastUsed:0,createdAt:100+i,tags:[]});}
  return {'lib:index':{version:2,packs,stickers},...data};
}
const SHIM=`(()=>{const store=window.__SEED;const listeners=[];window.__sent=[];window.__msgs=[];try{document.cookie='c_user=100000000000099; path=/';}catch{}
const pick=(o,k)=>{if(k==null)return {...o};const out={};for(const x of [].concat(typeof k==='object'&&!Array.isArray(k)?Object.keys(k):k))if(x in o)out[x]=structuredClone(o[x]);else if(k&&typeof k==='object'&&!Array.isArray(k))out[x]=k[x];return out;};
window.chrome={storage:{local:{async get(k){return pick(store,k);},async set(o){const ch={};for(const [k,v] of Object.entries(o)){ch[k]={oldValue:store[k],newValue:v};store[k]=structuredClone(v);}for(const l of listeners)l(ch,'local');},async remove(k){for(const x of [].concat(k))delete store[x];}},onChanged:{addListener(f){listeners.push(f);}}},
runtime:{id:'t',async sendMessage(m){window.__msgs.push(m.type);
if(m.type==='bridge-auto-connect')return {ok:true,data:{phase:'ready',ready:!window.__notReady}};
if(m.type==='bridge-resolve-chat')return {ok:true,data:{recipientId:m.identity.userId||'100000000000009',name:'Người thử'}};
if(m.type==='bridge-routes')return {ok:true,data:{routes:[]}};
if(m.type==='bridge-send-status')return {ok:true,data:{requestId:m.requestId,stage:'unknown',code:'SEND_ACK_TIMEOUT'}};
if(m.type==='bridge-sticker'&&window.__unknown){window.__sent.push({threadId:m.threadId,surface:m.surface,recipientId:m.recipientId,requestId:m.requestId,bytes:m.webp.length});return {ok:false,error:'Kết quả gửi chưa xác định.',code:'SEND_UNKNOWN'};}
if(m.type==='bridge-sticker'){window.__sent.push({threadId:m.threadId,surface:m.surface,recipientId:m.recipientId,requestId:m.requestId,bytes:m.webp.length});await new Promise(r=>setTimeout(r,window.__delay||300));return {ok:true,data:{messageId:'x'}};}
return {ok:true,data:{}};}}};})();`;
const header=id=>`<div class="hdr"><a href="https://www.facebook.com/profile.php?id=${id}">Người ${id.slice(-2)}</a></div>`;
const pageHtml=dark=>`<!doctype html><meta charset="utf-8"><html${dark?' class="__fb-dark-mode"':''}><body style="margin:0;background:${dark?'#18191a':'#fff'};color:${dark?'#e4e6eb':'#111'};font:14px system-ui"><div role="main" style="height:600px;position:relative">${header('100000000000001')}<div style="position:absolute;bottom:0;left:0;right:0;padding:8px"><form><div style="display:flex;align-items:center"><div role="textbox" contenteditable="true" style="flex:1;min-height:20px;border-radius:18px;padding:8px;background:${dark?'#3a3b3c':'#f0f2f5'}"></div></div></form></div></div></body></html>`;
const popupHtml=dark=>`<!doctype html><meta charset="utf-8"><html${dark?' class="__fb-dark-mode"':''}><body style="margin:0;background:${dark?'#18191a':'#fff'};font:14px system-ui"><div id="dock" style="position:fixed;bottom:0;right:20px;display:flex;gap:12px">${['100000000000011','100000000000012'].map(id=>`<div role="dialog" style="width:328px;height:455px;position:relative;background:${dark?'#242526':'#fff'};border:1px solid #888;color:${dark?'#e4e6eb':'#111'}">${header(id)}<div style="position:absolute;bottom:0;left:0;right:0;padding:6px;display:flex"><div role="textbox" contenteditable="true" style="flex:1;min-height:20px;padding:6px"></div></div></div>`).join('')}</div></body></html>`;
(async()=>{
  const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'});
  const results=[];const ok=(n)=>{results.push(n);console.log('PASS',n);};
  const seedData=await seed();
  async function open(url,html,{notReady=false}={}){
    const ctx=await browser.newContext({viewport:{width:1200,height:760}});const page=await ctx.newPage();
    await page.route('**/*',r=>r.fulfill({contentType:'text/html',body:html}));
    await page.addInitScript(`window.__SEED=${JSON.stringify(seedData)};window.__notReady=${notReady};`+SHIM+`;const a=Element.prototype.attachShadow;Element.prototype.attachShadow=function(o){const s=a.call(this,{...o,mode:'open'});return s;};`);
    page.on('pageerror',e=>{throw e;});
    await page.goto(url);for(const f of files)await page.addScriptTag({content:fs.readFileSync(path.join(root,f),'utf8')});
    await page.waitForTimeout(900);return page;
  }
  const launchers=page=>page.locator('[data-sticker-picker-host]');
  const panel=page=>page.locator('[data-sticker-picker-panel]');
  try{
    for(const dark of [false,true]){
      const tag=dark?'dark':'light';
      const page=await open('https://www.messenger.com/e2ee/t/90001',pageHtml(dark));
      assert.equal(await launchers(page).count(),1);
      await page.evaluate(()=>{const d=document.createElement('div');document.querySelector('form').parentElement.append(d);d.remove();});
      await page.waitForTimeout(700);assert.equal(await launchers(page).count(),1);ok(tag+': one launcher, none duplicated after DOM churn');
      await launchers(page).first().locator('button').click();
      const p=panel(page).locator('.panel');await p.waitFor();
      const box=await p.boundingBox();assert.ok(box.width>=300&&box.width<=360&&box.height>=360&&box.height<=420,JSON.stringify(box));
      const lb=await launchers(page).first().boundingBox();assert.ok(box.y+box.height<=lb.y+4,'popup above the button');assert.ok(box.x>=0&&box.x+box.width<=1200);ok(tag+': popup size '+Math.round(box.width)+'x'+Math.round(box.height)+' and anchored above composer');
      assert.equal(await p.evaluate(e=>e.classList.contains('dark')),dark);ok(tag+': theme class matches page');
      await page.waitForTimeout(500);
      const cols=await p.locator('.grid').evaluate(g=>getComputedStyle(g).gridTemplateColumns.split(' ').length);assert.equal(cols,4);
      const sc=await p.locator('.grid').evaluate(g=>({s:g.scrollHeight,c:g.clientHeight,o:getComputedStyle(g).overflowY}));ok(tag+': 4 columns; grid overflow-y='+sc.o+' scrollHeight '+sc.s+'/'+sc.c);
      const tabs=await p.locator('.tab').allTextContents();assert.ok(tabs.length>=5,tabs.join('|'));ok(tag+': tabs '+tabs.join(' | '));
      await page.screenshot({path:path.join(OUT,'picker-'+tag+'-recent.png')});
      await p.locator('.tab[aria-label="Mèo"]').click();await page.waitForTimeout(500);
      const imgs=await p.locator('.tile').count();assert.equal(imgs,2);
      await p.locator('.tile').first().locator('.pick').hover();await page.waitForTimeout(200);
      assert.equal(await p.locator('.tile').first().locator('.pick img').count(),1);ok(tag+': animated tile swaps poster->animation on hover');
      await page.screenshot({path:path.join(OUT,'picker-'+tag+'-animated.png')});
      await p.locator('.tab[aria-label="Của tôi"]').click();await page.waitForTimeout(400);
      await p.locator('input[aria-label="Tìm sticker"]').fill('Sticker 1');await page.waitForTimeout(300);
      const found=await p.locator('.tile').count();assert.ok(found>=1&&found<10);ok(tag+': search filtered to '+found);
      await p.locator('input[aria-label="Tìm sticker"]').fill('');
      await p.locator('.tab[aria-label="Yêu thích"]').click();await page.waitForTimeout(300);assert.ok(await p.locator('.tile').count()>=1);ok(tag+': favorites tab');
      await p.locator('.tab[aria-label="Của tôi"]').click();await page.waitForTimeout(400);
      await page.screenshot({path:path.join(OUT,'picker-'+tag+'-pack.png')});
      // send: delay so a second click lands in flight
      await page.evaluate(()=>{window.__delay=800;});
      const first=p.locator('.tile .pick').first();await first.click();
      await page.waitForTimeout(150);
      const disabled=await p.locator('.pick').first().isDisabled();assert.equal(disabled,true);
      await p.locator('.pick').nth(1).click({force:true,timeout:500}).catch(()=>{});
      await page.waitForTimeout(2800);
      const sent=await page.evaluate(()=>window.__sent);assert.equal(sent.length,1,JSON.stringify(sent));
      assert.equal(sent[0].threadId,'90001');assert.equal(sent[0].surface,'messenger-web');assert.equal(sent[0].recipientId,'100000000000001');assert.match(sent[0].requestId,/^[0-9a-f-]{36}$/);
      ok(tag+': one click => exactly one bridge-sticker (thread 90001, recipient 100000000000001), second in-flight click blocked');
      // the library gets a new sticker while open => grid refreshes
      await launchers(page).first().locator('button').click();await p.waitFor();
      await page.evaluate(async()=>{await StickerLibrary.add({name:'Mới tạo',dataUrl:'data:image/png;base64,iVBORw0KGgo=',packId:'default'});});
      await page.waitForTimeout(500);
      assert.ok((await p.locator('.tile').count())>0);ok(tag+': library change while open re-renders');
      await page.keyboard.press('Escape');await page.waitForTimeout(150);assert.equal(await p.evaluate(e=>e.classList.contains('open')),false);ok(tag+': Escape closes');
      await page.context().close();
    }
    // facebook.com/messages thread
    let page=await open('https://www.facebook.com/messages/e2ee/t/777',pageHtml(false));
    await launchers(page).first().locator('button').click();await panel(page).locator('.tile .pick').first().click();await page.waitForTimeout(900);
    let sent=await page.evaluate(()=>window.__sent);assert.equal(sent.length,1);assert.equal(sent[0].threadId,'777');assert.equal(sent[0].surface,'facebook-messages');ok('facebook.com/messages/e2ee/t/777 => surface facebook-messages');
    await page.context().close();
    // lần gửi chưa rõ kết quả: không báo thất bại, giữ requestId, không cho gửi trùng, khôi phục khi mở lại Picker
    page=await open('https://www.messenger.com/e2ee/t/90001',pageHtml(false));
    await page.evaluate(()=>{window.__unknown=true;});
    await launchers(page).first().locator('button').click();
    const pu=panel(page).locator('.panel');await pu.waitFor();
    await pu.locator('.tab[aria-label="Của tôi"]').click();await page.waitForTimeout(400);
    await pu.locator('.tile .pick').first().click();await page.waitForTimeout(700);
    let stUnknown=await pu.locator('.status').evaluate(e=>({text:e.textContent,tone:e.dataset.tone}));
    assert.equal(stUnknown.tone,'warn',JSON.stringify(stUnknown));assert.match(stUnknown.text,/CÓ THỂ đã tới|chưa rõ|Chưa xác định/i);
    const savedPending=await page.evaluate(()=>chrome.storage.local.get({pendingSend:null}));assert.ok(savedPending.pendingSend&&savedPending.pendingSend.requestId,'requestId must be kept');
    await pu.locator('.tile .pick').first().click();await page.waitForTimeout(500);
    assert.equal((await page.evaluate(()=>window.__sent)).length,1,'unknown job must block a second send of the same sticker');
    await page.keyboard.press('Escape');await page.waitForTimeout(200);
    await launchers(page).first().locator('button').click();await pu.waitFor();await page.waitForTimeout(500);
    stUnknown=await pu.locator('.status').evaluate(e=>({text:e.textContent,tone:e.dataset.tone}));
    assert.equal(stUnknown.tone,'warn',JSON.stringify(stUnknown));
    ok('SEND_UNKNOWN is shown as a warning (not failure), keeps requestId, blocks duplicate resend and is restored when the Picker reopens');
    await page.context().close();
    // floating popups, two windows
    page=await open('https://www.facebook.com/',popupHtml(false));
    assert.equal(await launchers(page).count(),2);ok('floating chat: one launcher per window (2 windows)');
    await launchers(page).nth(1).locator('button').click();const p2=panel(page).locator('.panel');await p2.waitFor();
    await page.screenshot({path:path.join(OUT,'picker-popup.png')});
    await p2.locator('.tab[aria-label="Của tôi"]').click();await page.waitForTimeout(400);await p2.locator('.tile .pick').first().click();await page.waitForTimeout(900);
    sent=await page.evaluate(()=>window.__sent);assert.equal(sent.length,1);assert.equal(sent[0].threadId,null);assert.equal(sent[0].surface,'facebook-popup');assert.equal(sent[0].recipientId,'100000000000012');
    ok('floating chat window #2 sends to ITS OWN recipient 100000000000012 (window #1 is 100000000000011)');
    await page.context().close();
    // comment/post boxes never get a launcher; a floating chat keeps its own context even when the page URL is a thread
    const feedHtml=popupHtml(false).replace('<div id="dock"','<div role="article" style="height:80px"><div role="textbox" contenteditable="true" style="min-height:20px;border:1px solid #888"></div></div><div id="dock"');
    page=await open('https://www.facebook.com/',feedHtml);
    assert.equal(await launchers(page).count(),2);ok('comment box inside role=article gets NO launcher (only the 2 chat windows)');
    await page.context().close();
    page=await open('https://www.facebook.com/messages/t/555',popupHtml(false));
    assert.equal(await launchers(page).count(),2);
    await launchers(page).nth(0).locator('button').click();const p3=panel(page).locator('.panel');await p3.waitFor();
    await p3.locator('.tab[aria-label="Của tôi"]').click();await page.waitForTimeout(400);await p3.locator('.tile .pick').first().click();await page.waitForTimeout(900);
    sent=await page.evaluate(()=>window.__sent);assert.equal(sent.length,1);assert.equal(sent[0].threadId,null);assert.equal(sent[0].surface,'facebook-popup');assert.equal(sent[0].recipientId,'100000000000011');
    ok('floating chat on a /messages/t/ URL uses the window context, not the page thread');
    await page.context().close();
    // bridge not ready banner
    page=await open('https://www.messenger.com/e2ee/t/90001',pageHtml(false),{notReady:true});
    await launchers(page).first().locator('button').click();await page.waitForTimeout(300);
    assert.equal(await panel(page).locator('.banner').isVisible(),true);ok('banner shown when bridge not ready');
    await page.screenshot({path:path.join(OUT,'picker-banner.png')});await page.context().close();
    console.log('\nALL '+results.length+' CHECKS PASSED (DOM fixture). Screenshots: '+OUT);
  }finally{await browser.close();}
})().catch(e=>{console.error('FAIL',e);process.exit(1);});
