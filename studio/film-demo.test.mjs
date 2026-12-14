import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtemp,rm,stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { recordDemo } from './film-demo.mjs'

const dir=await mkdtemp(join(tmpdir(),'demo-tests-'))
const demo=(url,steps,lines=1)=>recordDemo({demo:{url,steps,settle:0,viewport:[960,540]},lines:Array(lines).fill({text:'Narration'})},dir)
const first={scene:'Intro',wait:500}
const server=async fn=>{let s=createServer(fn);s.listen(0,'127.0.0.1');await once(s,'listening');return [s,'http://127.0.0.1:'+s.address().port]}
let crossed=false
const [trap,other]=await server((_,res)=>{crossed=true;res.end('Unexpected')})
const [local,url]=await server((req,res)=>{
 if(req.url==='/remote'){res.setHeader('Content-Type','text/html');return res.end('<img src="'+other+'/pixel">')}
 if(req.url==='/leave'){res.writeHead(302,{Location:other});return res.end()}
 if(req.url==='/bounce'){res.writeHead(302,{Location:'/'});return res.end()}
 res.setHeader('Content-Type','text/html')
 res.end('<button id="ok">Test</button>')
})
try {
 await assert.rejects(demo('https://example.org',[first]),/loopback/)
 await assert.rejects(demo('http://localhost:48961/',[first]),/loopback/)
 await assert.rejects(demo(url,[first,{goto:other}]),/loopback/)
 await assert.rejects(demo(url,[first],2),/scene label/)
 const starts=await demo('sample',[first,{scene:'Filter',click:'#priority',after:500},{scene:'Resolve',click:'#resolve',after:500}],3)
 console.log(starts)
 assert.equal(starts[0],0);assert(starts[1]>=.45&&starts[2]-starts[1]>.5)
 const dest=join(dir,'rec.mp4')
 const {streams:[v]}=JSON.parse(execFileSync('ffprobe',['-v','error','-show_streams','-of','json',dest]))
 assert.equal(v.width,960);assert.equal(v.height,540);assert.equal(v.color_range,'tv');assert.equal(v.pix_fmt,'yuv420p')
 assert(Number(v.duration)-starts[2]>.8)
 const size=(await stat(dest)).size
 await assert.rejects(demo(url+'/leave',[first]),/origin/)
 await assert.rejects(demo(url+'/remote',[first]),/origin/)
 assert(!crossed)
 await assert.rejects(demo('sample',[{scene:'X',press:'InvalidKey'}]),/step 1/)
 assert.equal((await stat(dest)).size,size)
 await demo(url+'/bounce',[first,{click:'#ok',after:150}])
 assert(!crossed)
 console.log('Demo checks passed')
}finally{trap.close();local.close();await rm(dir,{force:true,recursive:true})}
