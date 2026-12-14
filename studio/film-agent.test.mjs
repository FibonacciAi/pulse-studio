import {test} from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {call,rpc,tools} from './film-agent.mjs'

// All Films traffic goes through the mock. No running Studio or external service.
const ref={id:'film-1',version:3,revision:7}
const project={
  mode:'demo',title:'Private draft',voice:'af_heart',speed:1,aspect:'wide',music:false,
  source:'',date:'',notes:'Private notes',demo:{url:'sample',steps:[{scene:'First'}]},
  lines:[{heading:'First',text:'Private script',detail:'',visual:'title'}]
}
function mock() {
  const library={
    projects:[{id:ref.id,title:project.title,mode:project.mode,updated:90,p:project}],
    revision:7,voices:{kokoro:true,mac:true},dictionary:{abc:'Private pronunciation'},
    archive:[{script:'Private archive',title:'Private title',source:'https://example.org/test'}]
  }
  const row={id:ref.id,p:structuredClone(project),version:3,ready:false,captured:false,clips:[{spoken:'Private script',key:'example'}]}
  const posts=[]
  const http=async (url,opts)=>{
    const u=new URL(url)
    if(u.origin!=='http://127.0.0.1:48961'||u.pathname!=='/films/api'||opts.redirect!=='error') throw Error('Wrong endpoint')
    if(!opts.method) {
      if(u.searchParams.has('status')) return Response.json({busy:false,phase:'',extra:library})
      return Response.json(u.searchParams.has('id')?row:library)
    }
    if(opts.method!=='POST'||opts.headers.Origin!==u.origin||opts.headers['Content-Type']!=='application/json')throw Error('Headers')
    const body=JSON.parse(opts.body)
    posts.push(body)
    if(body.version===99) return Response.json({error:'Reload this project.'},{status:409})
    if(body.action==='record')return Response.json({...row,captured:true})
    if(body.action==='render')return Response.json({...row,ready:true})
    if(body.action==='save')return Response.json({...row,version:4})
    if(body.action==='retake')return Response.json({...row,generated:1})
    return Response.json(body)
  }
  return {http,library,row,posts}
}

test('list and status omit archive, dictionary, titles and project content until selected',async()=>{
  const {http,library}=mock()
  const list=await call('list',{},http)
  const status=await call('status',{},http)
  assert.doesNotMatch(JSON.stringify([list,status]),/Private|https:/)
  assert.equal(list.projects[0].id,ref.id)
  assert.equal((await call('list',{titles:true},http)).projects[0].title,project.title)
  const selected=list.archive[0]
  assert.equal((await call('archive',selected,http)).script,'Private archive')
  library.archive[0].script='Changed'
  await assert.rejects(call('archive',selected,http),/selection changed/)
})

test('versions, pronunciation and retakes forward exact requests and return local links',async()=>{
  const {http,posts}=mock()
  const row=await call('get',{id:ref.id},http)
  assert.equal(row.revision,7)
  assert.equal(row.links.editor,'http://127.0.0.1:48961/films?id=film-1')
  assert.match(row.clips[0].listen,/media=line&i=0&key=example/)
  assert.ok(!row.links.export)
  assert.equal((await call('save',{id:ref.id,version:3,p:row.p},http)).version,4)
  assert.equal((await call('save',{version:0,p:row.p},http)).version,4)
  await assert.rejects(call('save',{version:1,p:row.p},http),/version 0/)
  assert.equal((await call('dictionary',{},http)).revision,7)
  await assert.rejects(call('dictionary',{revision:7},http),/Supply both/)
  await call('dictionary',{revision:7,dictionary:{abc:'A, B, C'}},http)
  assert.equal((await call('retake',{...ref,index:0},http)).generated,1)
  assert.deepEqual(posts.at(-1),{action:'retake',...ref,index:0})
  await assert.rejects(call('retake',{...ref,index:-1},http),/index/)
  const made=await call('render',ref,http)
  assert.match(made.links.preview,/media=video/)
  assert.match(made.links.export,/media=zip/)
  await assert.rejects(call('render',{...ref,version:99},http),/Reload/)
})

test('sample recording only and no arbitrary action or consent forwarding',async()=>{
  const {http,posts,row}=mock()
  assert.match((await call('record',ref,http)).links.capture,/media=capture/)
  assert.deepEqual(posts,[{action:'record',...ref}])
  row.p.demo.url='http://localhost:3000'
  await assert.rejects(call('record',ref,http),/built-in sample/)
  await assert.rejects(call('record',{...ref,consent:true},http),/Unexpected field/)
  await assert.rejects(call('discover',{action:'record'},http),/Unexpected field/)
  await assert.rejects(call('publish',{},http),/Unknown/)
  assert.equal(posts.length,1)
})

test('discovery, public reading, and drafting are explicit loopback actions',async()=>{
  const {http,posts}=mock()
  await call('discover',{},http)
  await call('read',{source:'https://example.org/test'},http)
  await call('draft',ref,http)
  assert.deepEqual(posts,[{action:'discover'},{action:'read',source:'https://example.org/test'},{action:'draft',...ref}])
  await assert.rejects(call('list',{},async()=>{throw Error('offline')}),/Start Pulse Studio/)
})

test('MCP stdio framing, notifications and errors',async()=>{
  const {http,posts}=mock()
  const request={jsonrpc:'2.0',method:'tools/call',params:{name:'film_render',arguments:ref}}
  assert.equal(await rpc(request,http),undefined)
  assert.equal(posts.length,0)
  const out=await rpc({...request,id:0},http)
  assert.equal(JSON.parse(out.result.content[0].text).ready,true)
  const invalid=await rpc({...request,id:1,params:{name:'film_render',arguments:{}}},http)
  assert.equal(invalid.result.isError,true)
  const lines=['{',...[
    {method:'initialize',params:{protocolVersion:'2025-06-18'},id:1},
    {method:'notifications/initialized'},
    {method:'tools/list',id:2},
    {method:'tools/call',params:{name:'film_publish'},id:3},
    {method:'ping',id:4}
  ].map(x=>JSON.stringify({jsonrpc:'2.0',...x}))]
  const run=spawnSync(process.execPath,[fileURLToPath(new URL('./film-agent.mjs',import.meta.url))],{input:lines.join('\n')+'\n',encoding:'utf8'})
  assert.equal(run.status,0,run.stderr)
  const results=run.stdout.trim().split('\n').map(JSON.parse)
  assert.equal(results.length,5)
  assert.equal(results[0].error.code,-32700)
  assert.equal(results[1].result.protocolVersion,'2025-06-18')
  assert.deepEqual(results[2].result.tools,tools)
  assert.equal(results[3].error.code,-32602)
  assert.deepEqual(results[4].result,{})
})
