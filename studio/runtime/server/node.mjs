import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { timingSafeEqual } from 'node:crypto';
import { SQLiteStore } from './node-storage.mjs';
import { handle,respond } from './http.mjs';
import { scheduler } from './core.mjs';
import { LocalMediaStore } from './node-media.mjs';
import { renderWorker } from './render-worker.mjs';
import {ownerLibraryImporter} from './owner-library.mjs';
const root=fileURLToPath(new URL('../',import.meta.url)),port=Number(process.env.PORT||8787),bind=process.env.PULSE_BIND||'127.0.0.1';
if(!['127.0.0.1','0.0.0.0'].includes(bind)||bind!=='127.0.0.1'&&(!process.env.PULSE_ACCESS_TOKEN||process.env.PULSE_LOCAL_MODE==='true'))throw new Error('External binding requires an access token and local mode disabled.');
if(process.env.PULSE_SELF_HOSTED==='true'&&(bind!=='127.0.0.1'||process.env.PULSE_LOCAL_MODE!=='true'))throw new Error('Owner direct billing requires loopback local mode.');
const stateRoot=resolve(process.env.PULSE_STATE_ROOT||resolve(root,'.data'));
const store=new SQLiteStore(process.env.PULSE_DB||resolve(stateRoot,'pulse.sqlite'));
const mediaStore=new LocalMediaStore(resolve(stateRoot,'media')),renderer=renderWorker(root,process.env);
const ownerImporter=ownerLibraryImporter({root,source:process.env.PULSE_OWNER_SOURCE,stateRoot,localMode:process.env.PULSE_LOCAL_MODE,bind});
function authenticated(req){if(process.env.PULSE_LOCAL_MODE==='true')return 'local-owner';const auth=req.headers.authorization||'',expected=process.env.PULSE_ACCESS_TOKEN?`Bearer ${process.env.PULSE_ACCESS_TOKEN}`:'';if(!expected||auth.length!==expected.length)return null;return timingSafeEqual(Buffer.from(auth),Buffer.from(expected))?'local-owner':null;}
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.svg':'image/svg+xml'};
async function assets(path){const files={'/':'index.html','/studio':'index.html','/style.css':'style.css','/app.js':'app.js','/desk.js':'desk.js','/agents.js':'agents.js','/card-art.js':'card-art.js','/library.js':'library.js','/zip.js':'zip.js','/privacy':'privacy.html','/terms':'terms.html','/support':'support.html','/favicon.svg':'favicon.svg','/demo-preview.mp4':'demo-preview.mp4','/download/pulse-studio.zip':'pulse-studio.zip'};const file=files[path];if(!file)return respond({error:'Not found'},404);try{const data=await readFile(resolve(root,'public',file)),ext=file.slice(file.lastIndexOf('.'));return new Response(data,{headers:{'Content-Type':types[ext]||(ext==='.mp4'?'video/mp4':'application/zip'),'X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; connect-src 'self'; media-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'self'"}});}catch{return respond({error:'Asset unavailable'},404);}}
const server=http.createServer(async(req,res)=>{try{const headers=new Headers();for(const [k,v]of Object.entries(req.headers)){if(typeof v==='string')headers.set(k,v);}const body=['GET','HEAD'].includes(req.method)?undefined:req;const request=new Request(`http://127.0.0.1:${port}${req.url}`,{method:req.method,headers,body,duplex:'half'});const result=await handle(request,{store,owner:authenticated(req),env:{...process.env,PUBLIC_ORIGIN:process.env.PUBLIC_ORIGIN||`http://127.0.0.1:${port}`},assets,mediaStore,renderer,ownerImporter});res.writeHead(result.status,Object.fromEntries(result.headers));res.end(Buffer.from(await result.arrayBuffer()));}catch{res.writeHead(503,{'Content-Type':'application/json'});res.end('{"error":"Service unavailable"}');}});
server.on('error',()=>{process.stderr.write('Studio could not bind its configured interface and port.\n');store.close();process.exit(1);});
server.listen(port,bind,()=>process.stderr.write(`Pulse Studio listening on ${bind}:${port}\nScheduler ${process.env.PULSE_SCHEDULER==='true'?'enabled':'disabled'}; existing host automations untouched.\n`));
let timer;if(process.env.PULSE_SCHEDULER==='true')timer=setInterval(()=>store.mutate('local-owner',s=>scheduler(s)).catch(()=>process.stderr.write('Scheduler could not persist a slot.\n')),30000);
for(const sig of ['SIGTERM','SIGINT'])process.on(sig,()=>{clearInterval(timer);server.close(()=>{store.close();process.exit(0);});});
