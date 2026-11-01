import {mkdir,readFile,writeFile,access,rename} from 'node:fs/promises';
import {randomBytes,createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
const root=new URL('../',import.meta.url);
const local=path=>new URL(path,root);
await mkdir(local('bridge/private/'),{recursive:true});
const keyPath=local('bridge/private/pairing-key');
let key;
try{key=(await readFile(keyPath,'utf8')).trim();}catch(error){if(error.code!=='ENOENT')throw error;key=randomBytes(32).toString('hex');await writeFile(keyPath,key,{mode:0o600});}
if(!/^[a-f0-9]{64}$/.test(key))throw Error('Invalid local pairing key. Preserve private data and investigate before replacing.');
await writeFile(local('bridge-config.js'),'// Generated locally. Do not publish.\nconst STICKER_BRIDGE_KEY = '+JSON.stringify(key)+';\n');
if(!process.argv.includes('--skip-model')){
  await mkdir(local('bridge/models/'),{recursive:true});
  const model=local('bridge/models/u2netp.onnx'),expected='8e83ca70e441ab06c318d82300c84806';
  let valid=false;
  try{valid=createHash('md5').update(await readFile(model)).digest('hex')===expected;}catch(error){if(error.code!=='ENOENT')throw error;}
  if(!valid){
    console.log('Downloading u2netp (~4.6 MB)...');
    const response=await fetch('https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2netp.onnx',{signal:AbortSignal.timeout(120000)});
    if(!response.ok)throw Error('Model download failed: HTTP '+response.status);
    const bytes=Buffer.from(await response.arrayBuffer());
    if(createHash('md5').update(bytes).digest('hex')!==expected)throw Error('Model checksum mismatch');
    const temp=new URL('bridge/models/u2netp.onnx.download',root);await writeFile(temp,bytes);await rename(temp,model);
  }
}
await access(local('bridge-config.js'));
console.log('Local pairing configured. No credentials were printed.');
console.log('Start bridge with: npm start');
