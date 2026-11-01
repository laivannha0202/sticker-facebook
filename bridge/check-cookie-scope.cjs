// Isolated browser experiment. Uses only synthetic cookies, never an existing profile.
const {chromium}=require(process.env.STICKER_PLAYWRIGHT);
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
(async()=>{
 for(const scope of ['https://www.facebook.com/*','https://*.facebook.com/*']){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'sticker-cookie-scope-'));
  const extension=path.join(root,'extension');fs.mkdirSync(extension);
  fs.writeFileSync(path.join(extension,'manifest.json'),JSON.stringify({manifest_version:3,name:'Synthetic cookie scope experiment',version:'1.0',permissions:['cookies'],host_permissions:[scope],background:{service_worker:'worker.js'}}));
  fs.writeFileSync(path.join(extension,'worker.js'),'globalThis.scopeExperiment=true;');
  const context=await chromium.launchPersistentContext(path.join(root,'profile'),{headless:true,executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',args:['--disable-extensions-except='+extension,'--load-extension='+extension]});
  try{
   const worker=context.serviceWorkers()[0]||await context.waitForEvent('serviceworker',{timeout:15000});
   await context.addCookies([{name:'c_user',value:'synthetic-user',domain:'.facebook.com',path:'/',secure:true,httpOnly:true},{name:'xs',value:'synthetic-session',domain:'.facebook.com',path:'/',secure:true,httpOnly:true}]);
   const names=await worker.evaluate(async()=> (await chrome.cookies.getAll({url:'https://www.facebook.com/'})).map(c=>c.name));
   console.log(JSON.stringify({scope,names}));
  }finally{await context.close();}
 }
})().catch(error=>{console.error(error.message);process.exitCode=1;});
