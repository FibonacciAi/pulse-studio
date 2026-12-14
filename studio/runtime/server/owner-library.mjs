import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {resolve} from 'node:path';
const run=promisify(execFile);

export function ownerLibraryImporter({root,source,stateRoot,localMode,bind}) {
 if(!source||localMode!=='true'||bind!=='127.0.0.1')return null;
 let active=null;
 return ()=>{
  if(active)return active;
  active=run(process.execPath,[resolve(root,'scripts/import-owner.mjs'),'--source',resolve(source),'--state-root',resolve(stateRoot)],{cwd:root,timeout:120000,maxBuffer:100000}).then(({stdout})=>JSON.parse(stdout)).finally(()=>{active=null;});
  return active;
 };
}
