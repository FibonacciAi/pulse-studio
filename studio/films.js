const $=id=>document.getElementById(id)
const url='/films/api'
let state,row,dirty=false,dictDirty=false,focus=0,working=false
function el(tag,text,attrs={}){
 const n=document.createElement(tag);if(text!=null)n.textContent=text
 return Object.assign(n,attrs)
}
function button(label,fn){return el('button',label,{onclick:fn})}
function group(...nodes){const g=el('div',null,{className:'row'});g.append(...nodes);return g}
function note(s,err=false){$('notice').textContent=s;$('notice').className=err?'error':''}
async function call(action,args={}){
 const r=await fetch(url+(action.startsWith('?')?action:''),action&&!action.startsWith('?')?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...args})}:{})
 const result=await r.json()
 if(!r.ok)throw Error(result.error||'Could not reach Pulse Studio.')
 return result
}
async function run(label,fn){
 if(working)return
 working=true;note(label+'…')
 document.querySelector('main').inert=true;$('home').inert=true
 const timer=setInterval(async()=>{try{const r=await call('?status');if(r.phase)note(r.phase+'…')}catch{}},1600)
 try{await fn()}catch(e){note(e.message,true)}
 finally{clearInterval(timer);working=false;document.querySelector('main').inert=false;$('home').inert=false}
}
function blank(heading='',text='',visual='title',detail=''){return {heading,text,visual,detail}}
const samples={
 demo:[blank('Your inbox','Three requests are waiting in the inbox.'),blank('Find the priority','Filter the queue to see what needs attention first.'),blank('Resolve the issue','Resolve the request and the queue updates immediately.')],
 explainer:[blank('The abc conjecture','What makes the abc conjecture so hard?','title','3 + 125 = 128'),blank('Keep each prime once','Three is prime. A hundred and twenty-five is three fives. A hundred and twenty-eight is seven twos.','factors'),blank('Compare the sum and the radical','Two times three times five gives us thirty. The sum is more than four times that.','bars','Sum=128|Radical=30')],
 news:[blank('What happened'),blank('What the source shows'),blank('What is still unknown')]
}
function dashboard(){
 const root=$('recent')
 root.replaceChildren()
 const filtered=state.projects.filter(r=>(r.title+' '+r.mode).toLowerCase().includes($('search').value.toLowerCase().trim()))
 for(const r of filtered){
  const tile=button('',()=>openFilm(r.id))
  const frame=el('div',null,{className:'poster'})
  const badge=el('small','Draft')
  frame.append(el('div',r.mode,{className:'draft'}),badge)
  if(r.ready){
   const video=el('video',null,{muted:true,playsInline:true,preload:'metadata',tabIndex:-1})
   video.onloadedmetadata=()=>{
    badge.textContent=Math.floor(video.duration/60)+':'+String(Math.floor(video.duration%60)).padStart(2,'0')
    video.currentTime=Math.min(2,video.duration/3)
   }
   video.onerror=()=>{video.remove();badge.textContent='Open draft'}
   video.dataset.src=url+'?id='+r.id+'&media=video'
   if('IntersectionObserver' in window){
    const io=new IntersectionObserver(entries=>{if(entries[0]?.isIntersecting){video.src=video.dataset.src;io.disconnect()}})
    io.observe(tile)
   }else video.src=video.dataset.src
   tile.onmouseenter=()=>{if(!matchMedia('(prefers-reduced-motion: reduce)').matches)video.play().catch(()=>{})}
   tile.onmouseleave=()=>{video.pause();if(Number.isFinite(video.duration))video.currentTime=Math.min(2,video.duration/3)}
   frame.append(video)
  }
  tile.append(frame,el('b',r.title||'Untitled'),el('small',r.mode+'   /   '+new Date(r.updated).toLocaleDateString('en-US',{month:'short',day:'numeric'})))
  root.append(tile)
 }
 if(!filtered.length)root.append(el('p',state.projects.length?'No matching films. Clear your search to see all drafts.':'Choose a format above to create your first film.'))
}
for(let i=0;i<24;i++){
 const e=document.createElementNS('http://www.w3.org/2000/svg','ellipse')
 for(const [k,v] of Object.entries({cx:200,cy:83,rx:81,ry:34,transform:'rotate('+(i*7.5)+' 200 83)',fill:'none',stroke:i%3?'#65f6cf':'#cdffe7',opacity:i%3?.55:.9}))e.setAttribute(k,v)
 $('rings').append(e)
}
$('search').oninput=dashboard
function home(){
 $('home').hidden=false;document.querySelector('main').hidden=true
 $('notice').hidden=true;dashboard()
}


function fresh(mode){
 const p={mode,title:{demo:'Priority inbox',explainer:'The abc conjecture',news:'New edition'}[mode],voice:state.voices.kokoro?'af_heart':'mac',speed:1,aspect:'wide',music:false,source:'',notes:'',date:'',checked:false,lines:structuredClone(samples[mode])}
 if(mode==='demo')p.demo={url:'sample',steps:[{scene:'Inbox',wait:3800},{scene:'Filter',click:'#priority',after:3800},{scene:'Resolve',click:'#resolve',after:3800}]}
 load({version:0,p})
}
function media(type){return url+'?id='+row.id+'&media='+type}
function paint(){
 const p=row.p,line=p.lines[focus]||p.lines[0],box=$('preview'),links=$('exports')
 $('frameType').textContent=({wide:'16 ∶ 9',portrait:'9 ∶ 16',square:'1 ∶ 1'})[p.aspect]
 box.replaceChildren();links.replaceChildren()
 if(row.ready||row.captured){
  const type=row.ready?'film':'capture'
  box.append(el('video',null,{src:media(type),controls:true,playsInline:true,preload:'metadata'}))
  if(row.ready)links.append(el('a','Save MP4',{href:media(type),download:p.title+'.mp4'}),el('a','Export ZIP ↓',{href:media('zip'),download:'Pulse.zip'}))
  else links.append(el('small','Recorded footage · Render to add narration'));showDelivery()
 }else{
  const art=el('div',null,{className:'art'})
  art.append(el('small',p.mode.toUpperCase()+'   /   SCENE '+String(focus+1).padStart(2,'0')),el('strong',line.heading||p.title),el('div',line.visual==='factors'?'3 + 125 = 128':line.detail.replaceAll('|','    ·    '),{className:'metric'}))
  if(/^#[0-9a-f]{6}$/i.test(p.brandAccent))for(const n of art.querySelectorAll('small,.metric'))n.style.color=p.brandAccent
  box.append(art)
  links.append(el('small','Storyboard · Render to preview the animation and audio'))
 }
}
function changed(invalidate=true){
 dirty=true;row.ready=false
 if(invalidate&&row.p.mode==='news')$('checked').checked=row.p.checked=false
 note('Unsaved changes · Save draft or render to keep them.')
 paint()
}
function clipsOff(){
 row.clips=[];document.querySelectorAll('.scene audio,.spoken').forEach(n=>n.remove())
 document.querySelectorAll('.take').forEach(n=>n.textContent='Record line')
}
function sceneList(){
 const {p}=row,lines=p.lines
 $('count').textContent='Scenes · '+lines.length
 $('lines').replaceChildren()
 lines.forEach((l,i)=>{
  const item=el('article',null,{className:'scene'}),input=(key,tag,placeholder,maxLength)=>el(tag,null,{value:l[key],placeholder,maxLength,'ariaLabel':placeholder+' '+(i+1),oninput:e=>{
   l[key]=e.target.value
   if(key==='text'){if(row.clips)row.clips[i]=null;item.querySelector('audio')?.remove();item.querySelector('.spoken')?.remove();take.textContent='Record line'}
   changed()
  }})
  item.onfocusin=()=>{if(focus===i)return;focus=i;document.querySelectorAll('.scene').forEach(n=>n.classList.remove('selected'));item.classList.add('selected');if(!row.ready&&!row.captured)paint()}
  const heading=input('heading','input','Scene heading',100);heading.className='heading grow'
  const move=(to)=>{if(to<0||to>=lines.length)return;lines.splice(to,0,lines.splice(i,1)[0]);focus=to;reorder()}
  const up=button('↑',()=>move(i-1)),down=button('↓',()=>move(i+1)),remove=button('×',()=>{if(lines.length>1){lines.splice(i,1);focus=0;reorder()}})
  up.disabled=!i;down.disabled=i===lines.length-1;remove.disabled=lines.length===1
  up.title='Move up';down.title='Move down';remove.title='Remove scene'
  item.append(group(el('b',String(i+1).padStart(2,'0'),{className:'num'}),heading,up,down,remove))
  if(p.mode!=='demo'){
   const select=el('select',null,{ariaLabel:'Visual '+(i+1)})
   const opts={title:['Title','Supporting words'],number:['Number','Metric to highlight'],quote:['Quote','Exact quotation'],bars:['Compare','Label=128|Label=30'],timeline:['Sequence','First|Next|Last'],factors:['abc factors','3 + 125 = 128']}
   for(const [key,[name]] of Object.entries(opts))select.add(new Option(name,key))
   select.value=l.visual
   const detail=input('detail','input','Visual detail',180)
   const hint=()=>{detail.placeholder=opts[l.visual][1];detail.disabled=l.visual==='factors'}
   select.onchange=()=>{l.visual=select.value;l.detail=detail.value='';hint();changed()}
   hint();item.append(group(select,detail))
  }
  const line=input('text','textarea','Narration',450);line.rows=2;item.append(line)
  const clip=row.clips?.[i],take=button(clip?.key?'Regenerate line':'Record line',()=>job('retake',i));take.className='take'
  if(clip?.spoken&&clip.spoken!==l.text)item.append(el('div','Spoken · '+clip.spoken,{className:'spoken'}))
  const bar=group(take)
  if(clip?.key)bar.append(el('audio',null,{controls:true,preload:'none',src:media('line')+'&i='+i+'&key='+clip.key}))
  item.append(bar);$('lines').append(item)
 })
}
function reorder(){row.clips=[];if(row.p.mode==='demo')row.captured=false;changed();sceneList()}
function library(){
 $('library').replaceChildren()
 for(const r of state.projects){
  const b=button(r.title||'Untitled',()=>{if(leave())openFilm(r.id)})
  b.append(el('small',r.mode));b.classList.toggle('active',r.id===row?.id)
  $('library').append(b)
 }
 if(!state.projects.length)$('library').append(el('small','Saved drafts appear here.'))
}
const fields=['title','voice','speed','aspect','music','date','source','notes','checked']
function load(r){
 row=r;dirty=false;focus=0;brandLabel()
 $('home').hidden=true;document.querySelector('main').hidden=false;$('notice').hidden=false
 const p=row.p,demo=p.mode==='demo',news=p.mode==='news'
 for(const k of fields){const n=$(k);if(n.type==='checkbox')n.checked=p[k];else n.value=p[k]}
 $('editor').hidden=$('inspector').hidden=false
 $('demo').hidden=!demo;$('research').hidden=demo;$('brief').open=news
 $('newsTools').hidden=$('dateLabel').hidden=$('checkLabel').hidden=!news
 $('briefTitle').textContent=news?'Source and evidence':'Start with a brief'
 $('mode').textContent=p.mode+'   /   '+(row.id?'Local draft':'New film')
 $('url').value=p.demo?.url||'';$('steps').value=JSON.stringify(p.demo?.steps||[],null,2)
 $('consent').checked=false;$('consentLabel').hidden=p.demo?.url==='sample'
 $('feed').replaceChildren();$('archive').selectedIndex=0
 document.querySelectorAll('[data-mode]').forEach(n=>n.classList.toggle('active',p.mode===n.dataset.mode))
 history.replaceState(null,'',row.id?'/films?id='+row.id:'/films')
 library();sceneList();paint();note(row.id?'Saved on this Mac.':news?'Choose a feed story, use the archive or enter a primary source.':'Editable sample · Change any scene or paste your own script.')
 window.scrollTo(0,0)
}
function leave(){return !dirty||confirm('Leave without saving your edits?')}
function openFilm(id){$('notice').hidden=false;return run('Opening draft',async()=>load(await call('?id='+encodeURIComponent(id))))}
async function persist(){
 if(dictDirty)throw Error('Apply your dictionary edits first.')
 if(row.p.demo)try{row.p.demo.steps=JSON.parse($('steps').value)}catch{throw Error('Recording steps must be a JSON array.')}
 const saved=await call('save',{id:row.id,p:row.p,version:row.version})
 row=saved;dirty=false
 history.replaceState(null,'','/films?id='+row.id)
 $('mode').textContent=row.p.mode+'   /   Local draft'
 state.projects=[{id:row.id,title:row.p.title,mode:row.p.mode},...state.projects.filter(p=>p.id!==row.id)]
 library()
}
function job(action,index){
 run('Preparing film',async()=>{
  await persist()
  if(action==='save'){sceneList();paint();note('Draft saved on this Mac.');return}
  const r=await call(action,{id:row.id,version:row.version,revision:state.revision,index,consent:$('consent').checked})
  if(action==='draft'){row.p.lines=r.lines;focus=0;reorder();note('Review the draft and check every claim before saving.');return}
  row=r;sceneList();paint()
  if(action==='retake'){
   const a=document.querySelectorAll('.scene')[index].querySelector('audio')
   note('Line '+(index+1)+' recorded. Other takes were preserved.')
   a?.play().catch(()=>note('Line ready. Press play to listen.'))
  }else if(action==='record')note('Recording ready. Check the scene changes, then render.')
  else note('Encoded and checked · '+r.generated+' new takes, '+(row.p.lines.length-r.generated)+' reused. Review captions and audio before sharing.')
 })
}
function pair(k='',v=''){
 const a=el('input',null,{value:k,placeholder:'Term',ariaLabel:'Written word'}),b=el('input',null,{value:v,placeholder:'Say it like…',ariaLabel:'Pronunciation'})
 const g=group(a,b,button('×',()=>{g.remove();dictDirty=true}))
 g.oninput=()=>{dictDirty=true};$('pairs').append(g)
}
function dialog(title,body,fn){
 $('confirm').textContent='Use script';$('dialogTitle').textContent=title;$('contents').replaceChildren(...body)
 $('confirm').hidden=!fn;$('confirm').onclick=()=>{if(fn()!==false)$('dialog').close()}
 $('dialog').showModal()
}
$('apply').onclick=()=>run('Saving pronunciations',async()=>{
 const pairs=Array.from($('pairs').children,g=>[g.children[0].value.trim(),g.children[1].value.trim()])
 const dictionary=Object.fromEntries(pairs)
 if(Object.keys(dictionary).length!==pairs.length)throw Error('Use each written term once.')
 Object.assign(state,await call('dictionary',{dictionary,revision:state.revision}))
 dictDirty=false;await persist();sceneList();paint();note('Pronunciations saved. Only affected lines need new takes.')
})
$('pair').onclick=()=>{pair();$('pairs').lastChild.firstChild.focus()}
$('close').onclick=()=>$('dialog').close()
$('paste').onclick=()=>{
 const a=el('textarea',null,{rows:10,placeholder:'Write one scene per paragraph. This replaces the current scenes.'})
 dialog('Paste narration',[a],()=>{
  const paras=a.value.trim().split(/\n\s*\n/).filter(Boolean)
  if(!paras.length||paras.length>40||paras.some(x=>x.length>450)){alert('Use 1–40 paragraphs, up to 450 characters each.');return false}
  row.p.lines=paras.map((t,i)=>blank(row.p.lines[i]?.heading||'Scene '+(i+1),t));focus=0;reorder()
 })
}
$('connect').onclick=async()=>{
 const cfg=await call('?agent=1')
 const code=el('textarea',null,{readOnly:true,rows:7,value:JSON.stringify(cfg.mcp,null,2)})
 dialog('Connect a local agent',[el('p','Keep Pulse Studio open. Add this server in a trusted desktop agent with stdio MCP support. It can read and edit local film drafts, record sample footage, and render. No publishing tools.'),code,button('Copy configuration',async e=>{code.select();try{await navigator.clipboard.writeText(code.value);e.target.textContent='Copied'}catch{e.target.textContent='Select and copy the text above'}}),el('h3','Codex CLI'),el('pre',cfg.codex),button('Copy Codex command',async e=>{await navigator.clipboard.writeText(cfg.codex);e.target.textContent='Copied'}),el('p','Run once in Terminal. Open a new session and ask Codex to call film_status, then film_list.'),el('h3','Direct terminal access'),el('pre',cfg.cli),el('p','Cloud-only agents cannot reach this local server. Keep access on your Mac.')])
}
for(const n of document.querySelectorAll('[data-mode]'))n.onclick=()=>{if(leave())fresh(n.dataset.mode)}
for(const k of fields)$(k).oninput=()=>{
 const n=$(k);row.p[k]=n.type==='checkbox'?n.checked:k==='speed'?Number(n.value):n.value
 if(k==='voice'||k==='speed')clipsOff()
 changed(['title','date','source','notes'].includes(k))
}
$('url').oninput=$('steps').oninput=()=>{
 row.p.demo.url=$('url').value.trim();row.captured=false;$('consent').checked=false
 $('consentLabel').hidden=row.p.demo.url==='sample';changed()
}
$('import').onclick=()=>$('file').click()
$('file').onchange=async()=>{
 try{
 const d=JSON.parse(await $('file').files[0].text())
 const labels=d.steps.filter(x=>x.scene)
 if(!d.url||!labels.length||labels.length>40)throw Error()
 row.p.demo=d;row.p.lines=labels.map(s=>blank(s.scene));focus=0
 $('url').value=d.url;$('steps').value=JSON.stringify(d.steps,null,2);$('url').oninput();reorder()
 }catch{note('Choose a steps JSON file with a URL and 1–40 labeled scenes.',true)}
 $('file').value=''
}
$('add').onclick=$('append').onclick=()=>{
 if(row.p.lines.length>=40)return note('Maximum 40 scenes per film.',true)
 focus=row.p.lines.push(blank())-1;reorder();$('lines').lastChild.querySelector('input').focus()
}
for(const k of ['save','render','record','draft'])$(k).onclick=()=>{if(k!=='draft'||!row.p.lines.some(l=>l.text)||confirm('Replace your scenes with a new draft? Your current draft will be saved first.'))job(k)}
$('read').onclick=()=>run('Reading source',async()=>{
 const r=await call('read',{source:row.p.source})
 $('notes').value=row.p.notes=r.text;changed();note('Source loaded. Check its date, claims and caveats.')
})
$('discover').onclick=()=>run('Reading the last 48 hours',async()=>{
 const r=await call('discover');$('feed').replaceChildren()
 for(const item of r.items){
  $('feed').append(button(item.title,()=>{
   $('source').value=row.p.source=item.url;$('date').value=row.p.date=item.feed_timestamp.slice(0,10)
   $('notes').value=row.p.notes='';$('brief').open=true;$('feed').replaceChildren();changed()
   note('Feed date suggested. Confirm the event date and read the primary source.')
  }))
 }
 note(r.items.length+' candidates · '+r.degraded+' feeds unavailable. You can also enter a source manually.')
})
$('archive').onchange=()=>{
 const a=state.archive[Number($('archive').value)]
 if(!a||!leave())return
 fresh('news');$('title').value=row.p.title=a.title.slice(0,100)
 $('source').value=row.p.source=a.source;$('notes').value=row.p.notes=a.script.slice(0,12000)
 row.p.lines=a.script.split(/\n+/).filter(Boolean).flatMap(t=>t.match(/.{1,430}(?:\s|$)/g)||[t]).slice(0,40).map((t,i)=>blank('Scene '+(i+1),t.trim()))
 reorder();note('Historical edition. Check the original date and claims before rendering a new cut.')
}
window.onbeforeunload=e=>{if(dirty||dictDirty||working){e.preventDefault();e.returnValue=''}}
for(let n=85;n<=115;n++)$('speed').add(new Option(n+'%',n/100))
run('Loading studio',async()=>{
 state=await call('');$('voices').textContent=state.voices.message
 for(const o of $('voice').options)o.disabled=o.value==='mac'?!state.voices.mac:!state.voices.kokoro
 Object.entries(state.dictionary).forEach(([k,v])=>pair(k,v))
 $('archive').add(new Option('From archive ('+state.archive.length+')','',true,true));$('archive').options[0].disabled=true
 state.archive.forEach((a,i)=>$('archive').add(new Option(a.title,i)))
 const id=new URLSearchParams(location.search).get('id')
 if(id){try{load(await call('?id='+encodeURIComponent(id)))}catch{fresh('explainer');note('Could not open that draft. Choose a saved film on the left.',true)}}
 else if(location.pathname==='/')home();else fresh('explainer')
})

function showDelivery(){
 const links=$('exports')
 if(!row.ready)return
 if(!row.delivery){
  const b=button('Prepare channel exports',()=>run('Preparing channel versions',async()=>{
   row.delivery=await call('deliver',{id:row.id,version:row.version,revision:state.revision})
   paint();note('Three local handoffs ready. Review each cut. Nothing has been published.')
  }))
  b.id='deliver';links.append(b);return
 }
 const panel=el('div',null,{className:'handoffs'})
 panel.append(el('h2','Channel handoffs'),el('small','Local review · Nothing posted'))
 for(const c of row.delivery.channels){
  const a=button({youtube:'YouTube',x:'X',tiktok:'TikTok'}[c.channel],()=>{$('preview').querySelector('video').src=c.preview})
  a.id='view-'+c.channel
  panel.append(group(a,el('small',c.width+' × '+c.height,{className:'grow'}),el('a','ZIP ↓',{href:c.download,download:c.channel+'.zip'})))
 }
 links.append(panel)
}
function brandLabel(){
 const ids=row.p.brandIds||[]
 $('brands').textContent='Brand guides'+(ids.length?' · '+ids.length:'')
}
$('brands').onclick=async()=>{
 const list=el('div'),feedback=el('p','',{role:'status'}),input=el('input',null,{type:'file',multiple:true,accept:'.txt,.md,.json,.docx,.pdf',ariaLabel:'Add brand guides'})
 const selected=new Set(row.p.brandIds||[])
 const catalog=new Map((state.brands||[]).map(b=>[b.id,b]))
 function draw(){
  list.replaceChildren()
  for(const b of catalog.values()){
   const box=el('input',null,{type:'checkbox',checked:selected.has(b.id)})
   box.onchange=()=>{
    if(box.checked&&selected.size>=8){box.checked=false;feedback.textContent='Choose up to eight guides.';return}
    if(box.checked)selected.add(b.id);else selected.delete(b.id)
    feedback.textContent='';draw()
   }
   const label=el('label',null,{className:'guide'})
   label.append(box,el('span',b.name),el('small',b.accent||'Text'))
   const details=el('details'),summary=el('summary','Read guide')
   details.append(summary)
   details.ontoggle=async()=>{
    if(!details.open||details.children.length>1)return
    const body=el('pre','Loading…');details.append(body)
    try{body.textContent=(await call('?brand='+encodeURIComponent(b.id))).text}catch(e){body.textContent=e.message}
   }
   list.append(label,details)
  }
  const names=[...selected].map(id=>catalog.get(id)?.name).filter(Boolean)
  list.prepend(el('p',names.length?'Selected in order · '+names.join(' → '):'No guides selected.'))
 }
 draw()
 dialog('Brand guides',[el('p','Add files to your local library, then choose up to eight for this film. The first color code in selection order sets the accent. Local drafts and connected agents can use the guide text.'),input,el('small','PDF with text, DOCX, Markdown, TXT or JSON · 5 MB per file'),feedback,list],()=>{
  row.p.brandIds=[...selected]
  row.p.brandAccent=row.p.brandIds.map(id=>catalog.get(id)?.accent).find(Boolean)||''
  brandLabel();changed(false)
 })
 $('confirm').textContent='Use selection'
 input.onchange=async()=>{
  const errors=[]
  const files=[...input.files]
  input.disabled=$('confirm').disabled=$('close').disabled=true
  $('dialog').oncancel=e=>e.preventDefault()
  try{
   for(const f of files){
    feedback.textContent='Adding '+f.name+'…'
    try{
     if(f.size>5242880)throw Error('Maximum size is 5 MB.')
     const data=await new Promise((ok,fail)=>{const reader=new FileReader();reader.onload=()=>ok(reader.result.split(',')[1]);reader.onerror=()=>fail(Error('Cannot read file.'));reader.readAsDataURL(f)})
     const {brand}=await call('brand',{name:f.name,data})
     catalog.set(brand.id,brand)
     if(selected.size<8)selected.add(brand.id);else errors.push('Added to library only · '+f.name)
    }catch(e){errors.push(f.name+' — '+e.message)}
   }
   state.brands=[...catalog.values()];draw()
   feedback.textContent=errors.join(' · ')||'Saved on this Mac. Choose Use selection to attach.'
  }finally{input.value='';input.disabled=$('confirm').disabled=$('close').disabled=false;$('dialog').oncancel=null}
 }
}
