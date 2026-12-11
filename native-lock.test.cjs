const test=require('node:test'),assert=require('node:assert/strict');
const {mkdtempSync,mkdirSync,writeFileSync,readFileSync}=require('node:fs');
const {tmpdir}=require('node:os'),{join}=require('node:path'),{createHash}=require('node:crypto'),{spawnSync}=require('node:child_process');
const sha=b=>createHash('sha256').update(b).digest('hex');
function layout({cache,current}){
  const dir=mkdtempSync(join(tmpdir(),'native-'));mkdirSync(join(dir,'node_modules','meta-messenger.js','build'),{recursive:true});mkdirSync(join(dir,'native'));
  writeFileSync(join(dir,'native-lock.json'),JSON.stringify({patched:{sha256:sha('PATCHED'),build:'build-native.ps1'},originalSha256:sha('ORIGINAL')}));
  writeFileSync(join(dir,'node_modules','meta-messenger.js','build','messagix.dll'),current);
  if(cache)writeFileSync(join(dir,'native','messagix-patched.dll'),cache);
  return dir;
}
const run=(dir,...args)=>spawnSync(process.execPath,[join(__dirname,'scripts','native','ensure-native.mjs'),...args],{env:{...process.env,STICKER_BRIDGE_DIR:dir},encoding:'utf8'});
test('npm overwriting the patched DLL with the original is repaired from the cache',()=>{
  const dir=layout({cache:'PATCHED',current:'ORIGINAL'});const r=run(dir);
  assert.equal(r.status,0);assert.equal(readFileSync(join(dir,'node_modules','meta-messenger.js','build','messagix.dll'),'utf8'),'PATCHED');
});
test('wrong DLL and no valid cache fails loudly (exit 1) but only warns in --soft mode',()=>{
  const dir=layout({cache:'TAMPERED',current:'ORIGINAL'});
  const hard=run(dir);assert.equal(hard.status,1);assert.match(hard.stdout,/KHÔNG phải bản đã vá/);
  assert.equal(run(dir,'--soft').status,0);
});
