// Local, isolated product demos. Only the chosen loopback origin can supply content.
import { createRequire } from 'node:module'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdtemp, mkdir, writeFile, rename, rm, readFile, link, unlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { performance } from 'node:perf_hooks'

const run = promisify(execFile)
const delay = ms => new Promise(done => setTimeout(done, ms))
const reserved = ['48961','48962','5099','5102','5111']
const actions = ['goto','hover','click','clickIf','clickAll','show','scrollTop','type','press','mouse']
const check = (ok, reason) => { if (!ok) throw new Error(reason) }
const string = value => typeof value === 'string' && value.trim().length && value.length <= 1200
const time = value => Number.isInteger(value) && value >= 0 && value <= 30000

function checkedURL(raw, root) {
  const error = 'Use a local demo server on a single loopback origin, outside Pulse Studio and Whitespace.'
  let u
  try { u = new URL(raw,root) } catch { throw Error(error) }
  check(['http:','https:'].includes(u.protocol) && ['localhost','127.0.0.1','[::1]'].includes(u.hostname)
    && !reserved.includes(u.port) && !u.username && !u.password && (!root || u.origin === root.origin), error)
  return u
}

function validate({demo,lines}) {
  check(demo && string(demo.url),'Choose a demo URL or use sample.')
  const root = demo.url === 'sample' ? new URL('http://127.0.0.1:51995/') : checkedURL(demo.url)
  const {steps,viewport = [1920,1080]} = demo
  check(Array.isArray(steps) && steps.length && steps.length <= 150, 'Add between 1 and 150 demo steps.')
  check(Array.isArray(lines) && lines.length && steps.filter(s => s?.scene).length === lines.length,
    'Add one scene label for each narration line, in order.')
  check(Array.isArray(viewport) && viewport.length===2 && viewport.every(v=>Number.isInteger(v) && v>=320 && v<=1920 && v%2===0),
    'Use two even viewport dimensions between 320 and 1920.')
  check(time(demo.settle ?? 0),'Check demo start delay.')
  for(const [i,s] of steps.entries()) {
    const reason = 'Check demo step '+(i+1)+'. Use one supported action and delays in milliseconds.'
    check(s && typeof s==='object' && !Array.isArray(s),reason)
    const keys=Object.keys(s)
    check(keys.every(key=>[...actions,'scene','after','wait','each','max'].includes(key)),reason)
    const verbs=keys.filter(key=>actions.includes(key)), k=verbs[0]
    check(verbs.length<=1 && (k || 'wait' in s || s.scene) && (!('scene' in s)||string(s.scene)),reason)
    for(const key of ['wait','each','after']) if(key in s) check(time(s[key]),reason)
    if('max' in s) check(Number.isInteger(s.max) && s.max>0 && s.max<=20,reason)
    if(k==='type') check(Array.isArray(s.type)&&s.type.length===2&&string(s.type[0])&&string(s.type[1]),reason)
    else if(k==='mouse') check(Array.isArray(s.mouse)&&s.mouse.length===2&&s.mouse.every((v,j)=>Number.isFinite(v)&&v>=0&&v<=viewport[j]),reason)
    else if(k) check(string(s[k]),reason)
    if(s.goto) checkedURL(s.goto,root)
  }
  return {root,viewport}
}

// A link creates the shared Voiceover lock atomically with its PID already readable.
async function lockRecording(temp) {
  const lock=join(tmpdir(),'voiceover-record.lock'), owner=join(temp,'owner')
  await writeFile(owner,String(process.pid))
  try { await link(owner,lock) }
  catch(e) {
    if(e.code!=='EEXIST') throw e
    throw Error('A recording lock exists. Finish the other recording first. After an interrupted session, check the voiceover-record.lock file in the temporary folder.')
  }
  return async()=>{ if(await readFile(lock,'utf8').catch(()=>null)===String(process.pid)) await unlink(lock) }
}

// No app server or test data needed for the starter film.
const sample = `<!doctype html><meta charset="utf-8"><title>Support inbox</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#0c1824;color:#eaf1f6;font:1.5vw Arial;display:grid;place-items:center;height:100vh}
main{width:80vw;min-height:39vw}header,article{display:flex;align-items:center;gap:1.4vw}
header{font-weight:700;letter-spacing:.12em;color:#87e6d5;font-size:1.2vw}
header:before{content:"";width:1.5vw;height:1.5vw;border-radius:40% 40% 40% 0;background:#87e6d5}
h1{font-size:4.1vw;letter-spacing:-.055em;margin:2vw 0}em{color:#87a2b4;font-style:normal}
button{background:#223549;color:white;border:0;padding:.85vw 1.5vw;border-radius:2vw;font:bold 1.4vw Arial;transition:background .2s}
button.on,#resolve{background:#87e6d5;color:#0a2022}
button:hover{box-shadow:0 0 0 .28vw #f4ca8c}
section{margin-top:1.5vw}article{border-radius:1vw;background:#192a3a;margin:.65vw 0;padding:1.1vw 1.7vw;height:6.5vw;font-size:1.8vw}
article b{font-size:1.3vw;letter-spacing:.03em;color:#83a5be;width:6vw}
article strong{margin-left:auto;font-size:1.4vw;color:#ffbd87}
[hidden]{display:none}#message{margin:0 0 1vw;color:#87e6d5;font-weight:bold}
@keyframes open{from{opacity:.2;transform:translateY(.8vw)}}.move{animation:open .35s ease-out}
</style><main><header>SIGNAL SUPPORT</header><h1>Inbox <em>3</em></h1>
<button class="on" id="all">All requests</button> <button id="priority">Priority · 1</button>
<section><p id="message" hidden>✓ Resolved · Checkout is back online</p>
<article><b>1042</b>Update billing address</article>
<article><b>1043</b>Checkout is back online<strong>Priority</strong><button id="resolve" hidden>Resolve</button></article>
<article><b>1044</b>Send a copy of the invoice</article></section></main>
<script>
const $=s=>document.querySelector(s),rows=document.querySelectorAll('article')
function redraw(filtered,done){
  rows.forEach((row,i)=>row.hidden=i===1?done:filtered)
  $('#all').classList.toggle('on',!filtered);$('#priority').classList.toggle('on',filtered)
  $('#resolve').hidden=!filtered;$('#message').hidden=!done
  $('em').textContent=done?2:filtered?1:3
  if(done){$('#priority').textContent='Priority · 0';$('#priority').disabled=true}
  $('section').className='';void $('section').offsetWidth;$('section').className='move'
}
$('#priority').onclick=()=>redraw(true,false);$('#resolve').onclick=()=>redraw(false,true)
$('#all').onclick=()=>redraw(false,$('#priority').disabled)
</script>`

async function perform(page,s,root) {
  const target = a=>page.locator(a).first()
  const hover = async el=>{await el.scrollIntoViewIfNeeded();await el.hover({force:true})}
  const click = async el=>{await hover(el);await delay(240);await el.click({force:true})}
  if(s.goto) await page.goto(checkedURL(s.goto,root).href)
  if(s.hover) await hover(target(s.hover))
  if(s.click) await click(target(s.click))
  if(s.clickIf && await target(s.clickIf).isVisible()) await click(target(s.clickIf))
  if(s.clickAll){
    const matches=await page.locator(s.clickAll).elementHandles()
    let n=0
    for(const el of matches){
      if(!await el.isVisible()) continue
      await click(el);await delay(s.each??3000)
      if(++n >= (s.max??4)) break
    }
    check(n>0,'No visible matches.')
  }
  if(s.show) await target(s.show).evaluate(e=>e.scrollIntoView({block:'center',behavior:'smooth'}))
  if(s.scrollTop) await target(s.scrollTop).evaluate(e=>e.scrollTo({top:0,behavior:'smooth'}))
  if(s.type){const el=target(s.type[0]);await el.fill('');await el.pressSequentially(s.type[1],{delay:55})}
  if(s.press) await page.keyboard.press(s.press)
  if(s.mouse) await page.mouse.move(...s.mouse)
  await delay((s.wait??0)+(s.after??(s.wait?0:900)))
}

export async function recordDemo(project,dir) {
  const {root,viewport:[width,height]}=validate(project)
  const demo=project.demo, isSample=demo.url==='sample'
  const {chromium}=createRequire(import.meta.url)('playwright')
  const temp=await mkdtemp(join(tmpdir(),'pulse-demo-'))
  const frames=[],starts=[]
  let unlock,browser,deadline,fail='',capturing=true,chain=Promise.resolve(),size=0
  const health=()=>check(!fail,fail)
  try {
    unlock=await lockRecording(temp)
    // A closed proxy is a second boundary. Only the explicit, checked fetch below
    // reaches a server, including on each hop of an HTTP redirect.
    browser=await chromium.launch({channel:'chrome',headless:true,args:[
      '--proxy-server=http://127.0.0.1:1','--proxy-bypass-list=<-loopback>',
      '--disable-background-networking','--force-webrtc-ip-handling-policy=disable_non_proxied_udp'
    ]}).catch(()=>{throw Error('Cannot launch Chrome. Install Google Chrome and retry.')})
    deadline=setTimeout(()=>{fail='Demo exceeded three minutes. Shorten the recording.';browser?.close().catch(()=>{})},180000)
    const context=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,serviceWorkers:'block',acceptDownloads:false})
    await context.routeWebSocket('**/*',ws=>ws.close())
    await context.route('**/*',async route=>{
      try {
        const u=checkedURL(route.request().url(),root)
        if(isSample) {
          await route.fulfill(u.pathname==='/'?{contentType:'text/html',body:sample}:{status:204})
          return
        }
        // Playwright routes only the first hop. Never hand Chrome a 3xx that
        // would follow without interception. Fetch same-origin GET hops here.
        let next=u
        for(let hops=0;hops<=5;hops++){
          const response=await route.fetch({url:next.href,maxRedirects:0,timeout:8000})
          const location=response.headers().location
          if(!location||![301,302,303,307,308].includes(response.status())){
            await route.fulfill({response})
            return
          }
          check(route.request().method()==='GET','A demo redirect must use GET.')
          next=checkedURL(new URL(location,next).href,root)
        }
        throw Error('Redirect loop')
      } catch {
        fail='Demo request failed or left the selected local origin. Check the app, redirects and dependencies.'
        await route.abort().catch(()=>{})
      }
    })
    const page=await context.newPage()
    page.setDefaultTimeout(8000)
    context.on('page',p=>{fail='A popup interrupted recording. Use a single tab.';p.close().catch(()=>{})})
    page.on('pageerror',()=>{fail='The demo app reported a script error. Check the app before recording.'})
    page.on('dialog',dlg=>{fail='A browser dialog interrupted the demo.';dlg.dismiss().catch(()=>{})})
    page.on('response',r=>{if(!r.ok()&&r.status()>=400&&r.request().isNavigationRequest())fail='Demo navigation failed. Check the page URL.'})
    const cdp=await context.newCDPSession(page)
    cdp.on('Page.screencastFrame',f=>{
      if(!capturing||fail) return
      const stamp=f.metadata.timestamp, data=Buffer.from(f.data,'base64')
      size+=data.length
      if(size>600*1024*1024){fail='Demo frames exceeded 600 MB. Shorten the recording.';return}
      const name='frame'+frames.length+'.jpg'
      frames.push({name,stamp})
      chain=chain.then(()=>writeFile(join(temp,name),data)).catch(()=>{fail='Unable to store demo frames. Check free space.'})
      cdp.send('Page.screencastFrameAck',{sessionId:f.sessionId}).catch(()=>{})
    })
    await page.goto(root.href).catch(()=>{throw Error(fail||'Could not load demo. Start the local app and check its URL.')})
    await delay(demo.settle??(isSample?150:1200))
    health()
    await cdp.send('Page.startScreencast',{format:'jpeg',quality:92,maxWidth:width,maxHeight:height,everyNthFrame:1})
    for(let i=0;!frames.length&&i<80;i++) await delay(25)
    check(Number.isFinite(frames[0]?.stamp),'Chrome returned no frames.')
    // A static screen emits no new frames, so use elapsed time, not the previous frame, for beats.
    const time=()=>Math.max(0, (performance.timeOrigin+performance.now())/1000-frames[0].stamp)
    for(const [i,s] of demo.steps.entries()){
      health()
      if(s.scene) starts.push(starts.length?Number(time().toFixed(3)):0)
      try {await perform(page,s,root)}
      catch {throw Error(fail||'Demo step '+(i+1)+' failed. Check the selector, action or page state.')}
    }
    await delay(450)
    health()
    const end=time()
    check(starts.every((t,i)=>(starts[i+1]??end)-t>=.1),'Give each recorded scene at least 100 ms on screen.')
    await cdp.send('Page.stopScreencast')
    capturing=false
    clearTimeout(deadline)
    await browser.close();browser=null
    await chain
    health()
    const list=frames.map(({name,stamp},i)=>{
      const next=frames[i+1]?.stamp??(frames[0].stamp+end)
      return 'file '+name+'\nduration '+Math.max(.001,next-stamp).toFixed(6)
    })
    list.push('file '+frames.at(-1).name)
    await writeFile(join(temp,'frames.txt'),list.join('\n')+'\n')
    await mkdir(dir,{recursive:true,mode:0o700})
    // Encode beside destination so an interrupted render cannot replace the last film.
    const stage=await mkdtemp(join(resolve(dir),'.recording-'))
    try{
      const out=join(stage,'rec.mp4')
      await run('ffmpeg',['-v','error','-f','concat','-i','frames.txt','-vf',
        'scale='+width+':'+height+':in_range=pc:out_range=tv,fps=30,format=yuv420p',
        '-c:v','libx264','-threads','4','-preset','veryfast','-crf','16','-color_range','tv','-movflags','+faststart',out],
        {cwd:temp,timeout:180000}).catch(()=>{throw Error('Demo encode failed. Check FFmpeg and available space.')})
      await rename(out,join(dir,'rec.mp4'))
    }finally{await rm(stage,{recursive:true,force:true})}
    return starts
  } finally {
    capturing=false
    clearTimeout(deadline)
    await browser?.close().catch(()=>{})
    await chain
    await unlock?.()
    await rm(temp,{recursive:true,force:true})
  }
}
