import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
const files=execFileSync('git',['diff','--cached','--name-only','--diff-filter=ACMR'],{encoding:'utf8'}).trim().split(/\r?\n/).filter(Boolean);
let localKey='';try{localKey=readFileSync('bridge/private/pairing-key','utf8').trim();}catch{}
const blocked=[];
for(const file of files){
  if(file==='bridge-config.js'||/^bridge\/(private|models|node_modules|\.venv|test-artifacts)\//.test(file)||/edge-.*\.png$/.test(file)){blocked.push(file);continue;}
  const content=execFileSync('git',['show',':'+file],{encoding:'utf8',maxBuffer:5_000_000});
  if((localKey&&content.includes(localKey))||/ghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----/.test(content))blocked.push(file);
}
if(blocked.length)throw Error('Release blocked; inspect these files locally: '+blocked.join(', '));
console.log('Staged release check passed: '+files.length+' source files; no local pairing key, session files, screenshots or model binaries.');
