// Gom đúng các tệp extension cần thiết (theo manifest + trang HTML) vào dist/extension và nén ZIP.
// bridge-config.js (khóa ghép cặp riêng của máy) KHÔNG được đưa vào gói.
import {readFileSync,mkdirSync,rmSync,copyFileSync,existsSync,statSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {join,dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
export function extensionFiles(dir=root){
  const manifest=JSON.parse(readFileSync(join(dir,'manifest.json'),'utf8'));
  const files=new Set(['manifest.json']);
  for(const script of manifest.content_scripts||[])for(const f of [...(script.js||[]),...(script.css||[])])files.add(f);
  if(manifest.background?.service_worker)files.add(manifest.background.service_worker);
  for(const f of [manifest.options_page,manifest.action?.default_popup].filter(Boolean))files.add(f);
  for(const icon of Object.values(manifest.icons||{}))files.add(icon);
  for(const entry of Object.values(manifest.web_accessible_resources||{}).flatMap(r=>r.resources||[]))files.add(entry);
  const queue=[...files].filter(f=>f.endsWith('.html'));
  if(existsSync(join(dir,'studio.html'))&&!files.has('studio.html')){files.add('studio.html');queue.push('studio.html');}
  while(queue.length){
    const html=readFileSync(join(dir,queue.pop()),'utf8');
    for(const m of html.matchAll(/(?:src|href)="([^":#?]+\.(?:js|css|png|svg|webp))"/g))files.add(m[1]);
  }
  // Service worker nạp importScripts('...').
  const worker=manifest.background?.service_worker&&readFileSync(join(dir,manifest.background.service_worker),'utf8');
  for(const m of worker?.matchAll(/importScripts\('([^']+)'\)/g)||[])files.add(m[1]);
  files.delete('bridge-config.js');
  return [...files].sort();
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  const missing=extensionFiles().filter(f=>!existsSync(join(root,f)));
  if(missing.length)throw Error('Thiếu tệp extension: '+missing.join(', '));
  const out=join(root,'dist','extension');
  rmSync(out,{recursive:true,force:true});mkdirSync(out,{recursive:true});
  const files=extensionFiles();
  for(const f of files){mkdirSync(dirname(join(out,f)),{recursive:true});copyFileSync(join(root,f),join(out,f));}
  const version=JSON.parse(readFileSync(join(root,'manifest.json'),'utf8')).version;
  const zip=join(root,'dist','sticker-nha-lam-extension-'+version+'.zip');
  rmSync(zip,{force:true});
  execFileSync('tar',['-a','-c','-f',zip,'-C',out,'.'],{stdio:'inherit'});
  console.log('Đã đóng gói '+files.length+' tệp ('+Math.round(statSync(zip).size/1024)+' KB): '+zip);
  console.log('Lưu ý: gói không chứa bridge-config.js. Chạy install.bat trên máy dùng để tạo khóa ghép cặp riêng và đặt vào thư mục extension.');
}
