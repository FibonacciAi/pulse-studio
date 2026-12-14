const $=id=>document.getElementById(id),esc=v=>String(v??'').replace(/[&<>"']/g,x=>'&#'+x.charCodeAt(0)+';')
let selected=location.hash.slice(1),edition='',r=null,timer,reading=false,ctx={}
const channels=['x','youtube','tiktok'],names={x:'X',youtube:'YouTube',tiktok:'TikTok'}
function fresh(){
 selected='';edition='';r=null;location.hash='';$('message').value='';$('brand').value='Studio';$('notice').textContent='';load()
}
$('new').onclick=fresh
function options(choices){
 $('action').replaceChildren(...choices.map(([v,label])=>new Option(label,v)))
 $('action').onchange()
}
$('action').onchange=()=>{
 const a=$('action').value;$('auto').hidden=a==='ask'
 $('send').textContent=a==='ask'?'Ask ↑':$('render').checked?'Produce →':'Draft →'
 $('message').placeholder=a==='ask'?'Ask about this draft, evidence or tradeoffs…':a==='revise'?'Describe the changes for this revision…':'What should the audience know or do? Paste text or a public HTTPS source.'
}
$('render').onchange=$('action').onchange
function chooseEdition(e){
 fresh();edition=e.id;$('message').value='Repurpose “'+e.title+'” for a nontechnical audience. Keep its original caveats and give one practical example.'
 $('hint').textContent='Using archived narration · '+e.title;$('message').focus()
}
function sidebar(data){
 $('history').innerHTML=data.runs.map(x=>'<button class="'+(x.id===selected?'selected':'')+'" data-id="'+esc(x.id)+'">'+esc(x.title)+'<br><small>'+esc(x.brand)+' · '+(x.busy?'working':esc(x.phase))+'</small></button>').join('')||'<small>No campaigns yet</small>'
 for(const b of $('history').children)if(b.dataset.id)b.onclick=()=>{selected=b.dataset.id;edition='';location.hash=selected;$('message').value='';load()}
 $('library').innerHTML=data.archive.items.map(x=>'<button>'+esc(x.title)+'</button>').join('')||'<small>'+esc(data.archive.status==='checking'?'Checking local archive…':'No local archive linked')+'</small>'
 data.archive.items.forEach((e,i)=>$('library').children[i].onclick=()=>chooseEdition(e))
 $('domains').textContent='Browser access · '+data.domains.join(', ')
}
async function post(fields){
 $('notice').textContent='';$('send').disabled=true
 try{
 const result=await fetch('/campaign',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...fields,id:selected,snapshot:r?.snapshot})})
 const data=await result.json();if(!result.ok)throw Error(data.error)
 if(data.id){selected=data.id;location.hash=selected;$('message').value='';edition=''}
 await load()
 }catch(e){$('notice').textContent=e.message;$('send').disabled=false}
}
$('discover').onclick=()=>post({action:'discover',brand:$('brand').value})
$('sync').onclick=()=>post({action:'refresh'})
$('composer').onsubmit=e=>{
 e.preventDefault();let message=$('message').value.trim(),url=message.match(/https:\/\/[^\s]+/)?.[0]?.replace(/[.,;)]+$/,'')
 const action=$('action').value
 if(action==='start'&&url)message=message.replace(url,'').trim()||'Explain the source for a general audience.'
 if(message)post({message,action,url,edition:action==='start'?edition:'',render:$('render').checked,brand:$('brand').value})
}
$('message').onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();if(!$('send').disabled)$('composer').requestSubmit()}}
function details(){
 if(!r){$('events').innerHTML='<p>Source reads, agent calls, renders and checks appear here as they run.</p>';$('result').innerHTML='<div class=tag>Production path</div><h2>One brief, three cuts.</h2><p>Write a brief or choose an archived story. Studio drafts a script and builds edits for X, YouTube and TikTok.</p><div class=choices><button id=try>Try a workshop campaign<small>Use a sample brief</small></button><button id=trySource>Read a public paper<small>Open the browser example</small></button></div>'
 $('try').onclick=()=>{$('brand').value='Fieldwork';$('message').value='Invite beginners to our Saturday type design workshop. Bring a pencil, draw your first alphabet and take home a printed poster. Ask people to reserve a seat.'}
 $('trySource').onclick=()=>{$('message').value='Explain the original Transformer paper for a student group. Invite them to read it. https://arxiv.org/abs/1706.03762'}
 return}
 $('events').innerHTML=r.events.slice().reverse().map(x=>'<div class=event><b>'+esc(x.name)+'</b><p>'+esc(x.summary)+'</p><small>'+new Date(x.at).toLocaleTimeString()+'</small></div>').join('')
 $('result').innerHTML='<div class=tag>'+esc(r.brand)+' · v'+r.rev+'</div><h2>'+esc(r.busy?'Working…':r.phase==='review'?'Review the cuts':r.phase==='prepared'?'Handoffs ready':r.phase)+'</h2>'
 if(r.busy||!r.draft)return
 $('result').innerHTML+='<div class=row><a href="/studio?project='+r.project+'&pack='+r.pack+'">Edit in Studio ↗</a><a href="/package?id='+r.id+'">Download ZIP ↓</a></div>'
 if(r.media?.x&&r.audit){
 $('result').innerHTML+='<div class=row>'+channels.map(c=>'<button data-cut="'+c+'">'+names[c]+'</button>').join('')+'</div><video playsinline controls preload=metadata></video><p id=post></p><small>'+esc(r.audit.audio)+' · '+esc(r.audit.technical_status)+' technical checks</small>'
 const show=c=>{
 const asset=r.media[c];if(!asset)return
 document.querySelector('video').src='/api/assets/'+asset.id
 $('post').textContent=r.draft.platform_copy[c]
 document.querySelectorAll('[data-cut]').forEach(b=>b.classList.toggle('selected',b.dataset.cut===c))
 }
 document.querySelectorAll('[data-cut]').forEach(b=>b.onclick=()=>show(b.dataset.cut));show('x')
 }
}
function studio(){
 $('welcome').hidden=!!r;$('brand').disabled=!!r?.draft
 $('work').replaceChildren();$('hint').textContent=edition?'AI Signal archive selected.':'Enter sends · Shift + Enter for a new line'
 if(!r){options([['start','Create campaign']]);return}
 $('brand').value=r.brand
 options(r.draft?[['revise','Revise'],['ask','Ask']]:[['start','Create campaign']])
 let html='<div class=tag>'+esc(r.brand)+' / '+esc(r.phase)+'</div><h2>'+esc(r.draft?.title||r.brief)+'</h2>'
 if(r.evidence)html+='<details><summary>'+esc(r.evidence.origin)+' · '+esc(r.evidence.title)+'</summary><p>'+esc(r.evidence.text)+'</p>'+(r.evidence.url?.startsWith('https://')?'<a target=_blank rel=noopener href="'+esc(r.evidence.url)+'">Visit source ↗</a>':'')+'</details>'
 html+='<div id=messages>'+r.messages.map(m=>'<p><b>'+esc(m.who)+'</b> &nbsp; '+esc(m.text)+'</p>').join('')+'</div>'
 if(r.error)html+='<p class=warn>'+esc(r.error)+'</p>'
 if(r.busy){$('work').innerHTML=html+'<p class=ready>'+esc(r.events.at(-1)?.summary||'Starting…')+'</p>';return}
 if(r.candidates)html+='<p>Unverified leads. Select a source for a new brief.</p><div class=choices>'+r.candidates.map((x,i)=>'<button data-lead="'+i+'">'+esc(x.title)+'<small>'+esc(x.feed_timestamp)+'</small></button>').join('')+'</div>'
 if(r.error&&!r.draft&&!r.candidates)html+='<button id=retry>Retry from brief</button> <button id=restore>Edit brief</button>'
 if(r.draft){
 html+='<div class=card><div class=row><b>Script & channel copy</b><button id=edit>Edit draft</button></div>'+r.draft.scenes.map((s,i)=>'<p><small>0'+(i+1)+' · '+esc(s.heading)+'</small><br>'+esc(s.narration)+'</p>').join('')+'</div>'
 if(['draft','rendering'].includes(r.phase))html+='<button class=primary id=produce>Render three cuts</button>'
 if(r.phase==='review')html+='<details class=card><summary>Review and prepare delivery</summary><p>Check all three players and the source. Enter the intended account for each handoff. Studio does not post.</p><form id=review>'+channels.map(c=>'<label>'+names[c]+' account<input name="'+c+'" maxlength=100 required></label>').join('')+'<label><input type=checkbox required> I checked sources, copy, audio and framing on every cut.</label><button>Prepare local handoffs</button></form></details>'
 if(r.phase==='prepared')html+='<p class=ready>'+esc(r.handoffs.map(h=>names[h.channel]+' · '+h.account+' · '+h.state).join('\n'))+'</p><small>Local only. Nothing was posted.</small>'
 }
 $('work').innerHTML=html
 $('messages').scrollTop=$('messages').scrollHeight
 document.querySelectorAll('[data-lead]').forEach(b=>b.onclick=()=>{const x=r.candidates[b.dataset.lead];fresh();$('message').value='Explain the findings and limitations of this source: '+x.url})
 if($('restore'))$('restore').onclick=()=>{const prev=r;fresh();edition=prev.edition||'';$('brand').value=prev.brand;$('message').value=prev.brief+' '+(prev.url||'')}
 if($('retry'))$('retry').onclick=()=>post({action:'retry',render:$('render').checked})
 if($('produce'))$('produce').onclick=()=>post({action:'render'})
 if($('edit'))$('edit').onclick=edit
 if($('review'))$('review').onsubmit=e=>{e.preventDefault();post({action:'approve',checked:true,accounts:Object.fromEntries(new FormData(e.target))})}
}
function edit(){
 const item=structuredClone(r.draft),form=document.createElement('form');form.className='card'
 function field(label,target,key,max){
 const l=document.createElement('label'),f=document.createElement('textarea');l.textContent=label;f.value=target[key];f.required=true;f.maxLength=max;f.oninput=()=>target[key]=f.value;l.append(f);form.append(l)
 }
 field('Title',item,'title',95);field('Call to action',item,'cta',50)
 item.scenes.forEach((s,i)=>{field('Scene '+(i+1),s,'heading',60);field('Visual caption',s,'body',145);field('Spoken line',s,'narration',240)})
 channels.forEach(c=>field(names[c],item.platform_copy,c,c==='x'?280:2400))
 const btn=document.createElement('button');btn.textContent='Save new draft';form.append(btn)
 form.onsubmit=e=>{e.preventDefault();post({action:'edit',draft:item})}
 $('work').replaceChildren(form)
}
async function load(){
 clearTimeout(timer);const request=++reading
 try{
 const res=await fetch('/campaign?id='+encodeURIComponent(selected)),data=await res.json()
 if(request!==reading)return
 ctx=data;r=data.run||null;sidebar(data);studio();details()
 $('send').disabled=!!r?.busy
 if(r?.busy||data.archive.status==='checking')timer=setTimeout(load,1000)
 }catch(e){$('notice').textContent='Studio unavailable. Reopen Pulse Studio and refresh.';console.error(e)}
}
load()
