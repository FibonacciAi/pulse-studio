import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import { SQLiteStore } from './node-storage.mjs';
import { handle } from './http.mjs';
import { LocalMediaStore } from './node-media.mjs';
import { renderWorker } from './render-worker.mjs';
const store=new SQLiteStore(process.env.PULSE_DB||fileURLToPath(new URL('../.data/pulse.sqlite',import.meta.url)));
const mediaStore=new LocalMediaStore(fileURLToPath(new URL('../.data/media',import.meta.url))),renderer=renderWorker(fileURLToPath(new URL('../',import.meta.url)),process.env);
const input=readline.createInterface({input:process.stdin,crlfDelay:Infinity});
for await(const line of input){if(Buffer.byteLength(line)>100000){process.stdout.write(JSON.stringify({jsonrpc:'2.0',id:null,error:{code:-32600,message:'Input too large'}})+'\n');continue;}try{const request=new Request('http://localhost/mcp',{method:'POST',headers:{'Content-Type':'application/json'},body:line});const response=await handle(request,{store,owner:'local-owner',env:process.env,mediaStore,renderer});if(response.status!==202)process.stdout.write(await response.text()+'\n');}catch{process.stdout.write(JSON.stringify({jsonrpc:'2.0',id:null,error:{code:-32700,message:'Parse error'}})+'\n');}}
store.close();
