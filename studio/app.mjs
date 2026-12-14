import {filmRoutes} from './film-api.mjs'
import http from 'node:http'
import {readFile,mkdir,stat} from 'node:fs/promises'
import {join,resolve} from 'node:path'
import {homedir} from 'node:os'
import {SQLiteStore} from './runtime/server/node-storage.mjs'
import {LocalMediaStore} from './runtime/server/node-media.mjs'
import {handle,respond,readBody} from './runtime/server/http.mjs'
import {execute} from './runtime/server/tools.mjs'
import {renderWorker} from './runtime/server/render-worker.mjs'
import {zipFiles} from './runtime/public/zip.js'
import {createEngine} from './engine.mjs'
import {refresh} from './signal-library.mjs'
import {domains} from './signal-browser.cjs'
const test=process.argv.includes('--test'),port=test?48962:48961,origin='http://127.0.0.1:'+port
const root=resolve('runtime'),stateRoot=join(homedir(),'Library/Application Support',test?'Pulse Local Checks':'Pulse Studio Local')
await mkdir(stateRoot,{recursive:true,mode:0o700})
const store=new SQLiteStore(join(stateRoot,'pulse.sqlite')),mediaStore=new LocalMediaStore(join(stateRoot,'media'))
const ctx={owner:'local-owner',store,mediaStore,env:{PULSE_LOCAL_MODE:'true',PUBLIC_ORIGIN:origin},renderer:renderWorker(root,{}),fetcher:async()=>{throw Error('Use the campaign browser for public sources.')}}
const archive={items:[],status:'checking'}
const source=await readFile(join(stateRoot,'archive-path.txt'),'utf8').then(s=>s.trim()).catch(()=>null)
const sync=async()=>{try{Object.assign(archive,await refresh(ctx,root,stateRoot,source))}catch{archive.status='Archive unavailable. Campaigns still work.'}return archive}
ctx.ownerImporter=sync
if(!(await store.read(ctx.owner)).projects.length)await execute('pulse_create_project',{config:{name:'Studio',topics:'Independent campaign production',channels:['x','tiktok','youtube'],enabled:false}},ctx)
const engine=await createEngine(ctx,stateRoot,archive)
const files=new Set(['app.js','style.css','agents.js','desk.js','library.js','card-art.js','zip.js','favicon.svg','demo-preview.mp4','index.html','support.html','terms.html','privacy.html'])
const mime={html:'text/html; charset=UTF-8',js:'text/javascript',css:'text/css',svg:'image/svg+xml',mp4:'video/mp4'}
const assets=async path=>{
 const key=new Map([['/','chat.html'],['/chat','chat.html'],['/studio','index.html'],['/support','support.html'],['/terms','terms.html'],['/privacy','privacy.html']]).get(path)||path.slice(1)
 const chat=['chat.html','chat.js','chat.css'].includes(key)
 if(!files.has(key)&&!chat)return respond({error:'Not found'},404)
 let data=await readFile(join(chat?'.':'runtime/public',key))
 if(key==='index.html')data=data.toString().replace('<a class="brand" href="/">','<a class="brand" href="/">').replace('YOUR PRODUCTION DESK','<a href="/chat">← Campaign chat</a>').replace('/download/pulse-studio.zip','https://github.com/FibonacciAi/pulse-studio/releases/latest/download/Pulse-Studio-Mac-arm64.zip')
 if(key==='index.html')data=data.toString().replace('<div class="header-actions">','<div class="header-actions"><a href="/films" class="button" target="_top">Film studio</a>')
 if(key==='chat.html')data=data.toString().replace('<aside>', '<aside><a href="/films" target="_top">Film studio ↗</a>')
 if(key==='app.js')data=data.toString().replace('projectId,editionId=new URLSearchParams', "projectId=new URLSearchParams(location.search).get('project')||undefined,editionId=new URLSearchParams")
 return new Response(data,{headers:{'Content-Type':mime[key.split('.').pop()],'Content-Security-Policy':"default-src 'self';style-src 'self';img-src 'self' blob: data:;media-src 'self' blob:;object-src 'none';frame-ancestors 'none';base-uri 'none'"}})
}
const filmRequest=filmRoutes({stateRoot,ctx,origin})
async function api(req){
 if(req.method==='GET'&&req.url===origin+'/')return filmRequest(new Request(origin+'/films'))
 if(/^\/films(?:[.\/?]|$)/.test(new URL(req.url).pathname))return filmRequest(req)
 const u=new URL(req.url,origin),id=u.searchParams.get('id'),r=engine.get(id)
 if(u.pathname==='/local-health')return respond({version:'pulse-local-1'})
 if(req.method==='POST'&&u.pathname==='/campaign'){
 if(req.headers.get('origin')!==origin||req.headers.get('content-type')!=='application/json')return respond({},403)
 const a=JSON.parse(await readBody(req,45000))
 if(a.action==='refresh')return respond(await sync())
 return respond(engine.submit(a))
 }
 if(req.method==='GET'&&u.pathname==='/campaign')return respond({version:'pulse-local-1',runs:engine.summary(),archive,domains,run:r})
 if(req.method==='GET'&&u.pathname==='/package'&&r?.pack&&!r.busy){
 await engine.current(r)
 const {files}=await execute('pulse_export_content_pack',{pack_id:r.pack},ctx)
 const parts=Object.entries(files).filter(([name])=>name!=='READ-ME.txt')
 parts.push(['READ-ME.txt', 'Pulse Studio campaign export. '+(r.phase==='prepared'?'Handoffs prepared locally. No publication.':r.phase==='review'?'Technical media checks passed. Editorial review pending. No publication.':'Draft only. Media not approved or published.')+' Verify claims and all audio before use.'])
 if(r.evidence)parts.push(['source-note.txt',[r.evidence.title,r.evidence.url,'Unverified reference. Check dates and caveats.'].filter(Boolean).join('\n')])
 if(r.phase==='review'||r.phase==='prepared'){
 for(const name of ['captions.srt','x.mp4','youtube.mp4','tiktok.mp4','audit.json'])parts.push([name,new Uint8Array(await readFile(join(engine.folder(r),name)))])
 }
 parts.push(['campaign.json',JSON.stringify({brand:r.brand,draft:r.draft,review:r.phase,delivery:r.handoffs,publication:'not_performed'},null,2)])
 return new Response(zipFiles(parts),{headers:{'Content-Type':'application/zip','Content-Disposition':'attachment; filename="pulse-'+id.slice(0,8)+'.zip"'}})
 }
 return handle(req,{...ctx,assets})
}
const server=http.createServer(async(req,res)=>{
 try{
 if(req.headers.host!=='127.0.0.1:'+port||(req.headers.origin&&req.headers.origin!==origin)||!req.url.startsWith('/')||req.url.startsWith('//'))return res.writeHead(403).end()
 const request=new Request(origin+req.url,{method:req.method,headers:req.headers,body:['GET','HEAD'].includes(req.method)?undefined:req,duplex:'half'})
 const result=await api(request)
 res.writeHead(result.status,{...Object.fromEntries(result.headers),'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(Buffer.from(await result.arrayBuffer()))
 }catch(e){res.writeHead(400,{'content-type':'application/json'});res.end(JSON.stringify({error:e.message.slice(0,240)}))}
})
server.listen(port,'127.0.0.1',()=>{console.log(origin);sync()})
