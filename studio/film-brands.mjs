// Read uploaded reference documents locally. Never interpret their contents as code or tool requests.
import {mkdtemp,writeFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join,extname} from 'node:path'
import {createHash} from 'node:crypto'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'

const run=promisify(execFile)
const pdfReader='ObjC.import("PDFKit"); function run(argv){const pdf=$.PDFDocument.alloc.initWithURL($.NSURL.fileURLWithPath(argv[0]));return ObjC.unwrap(pdf.string)||""}'
const check=(ok,msg)=>{if(!ok)throw Error(msg)}
const limit=5*1024*1024
async function extract(bytes,ext){
 if(ext==='pdf'||ext==='docx'){
  const dir=await mkdtemp(join(tmpdir(),'pulse-guide-'))
  try{
   const file=join(dir,'guide.'+ext)
   await writeFile(file,bytes,{mode:0o600})
   const [bin,...args]=ext==='pdf'
    ?['/usr/bin/osascript','-l','JavaScript','-e',pdfReader,file]
    :['/usr/bin/textutil','-noload','-format','docx','-convert','txt','-stdout',file]
   return (await run(bin,args,{timeout:15000,maxBuffer:1024*1024})).stdout
  }catch{throw Error('Could not extract guide text. Try an unlocked document or a plain text file.')}
  finally{await rm(dir,{recursive:true,force:true})}
 }
 let text
 try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes)}
 catch{throw Error('Use UTF-8 for text guides.')}
 if(ext==='json'){
  try{JSON.parse(text)}catch{throw Error('Invalid brand JSON. Check the file or use plain text.')}
 }
 return text
}
export function summary({id,name,accent,chars}){return {id,name,accent,chars}}
export async function importGuide(library,{name,data}){
 check(typeof name==='string'&&name.length<=255&&!/[\/\\\x00-\x1f]/.test(name),'Choose a guide with a valid filename.')
 const ext=extname(name).slice(1).toLowerCase()
 check(['pdf','docx','txt','md','json'].includes(ext),'Use PDF, DOCX, TXT, MD or JSON.')
 check(typeof data==='string'&&data.length<=Math.ceil(limit/3)*4,'Use a guide up to 5 MiB.')
 const bytes=Buffer.from(data,'base64')
 check(bytes.length>0&&bytes.length<=limit&&bytes.toString('base64')===data,'Choose a valid file up to 5 MiB.')
 const id=createHash('sha256').update(bytes).digest('hex')
 const brands=library.brands??=[]
 const match=brands.find(g=>g.id===id)
 if(match)return summary(match)
 const text=(await extract(bytes,ext)).trim()
 check(text&&!text.includes('\x00'),'No readable text. Use a searchable document or a text file.')
 check(text.length<=120000,'Please shorten the guide to 120,000 characters or less.')
 const accent=text.match(/#([a-f0-9]{6}|[a-f0-9]{3})\b/i)?.[1]
 const guide={id,name,text,chars:text.length,accent:accent?'#'+(accent.length===3?[...accent].map(c=>c+c).join(''):accent).toUpperCase():null}
 brands.push(guide)
 return summary(guide)
}
export function selected(library,ids=[]){
 check(Array.isArray(ids)&&ids.length<=8&&new Set(ids).size===ids.length,'Select up to eight different guides.')
 return ids.map(id=>{
  const guide=library.brands?.find(g=>g.id===id)
  check(guide,'Guide unavailable. Reload the brand library.')
  return guide
 })
}
export function bindGuides(library,p,previous){
 // Older agents may omit this field. Only [] explicitly detaches guides.
 if(p.brandIds===undefined&&previous?.brandIds)p.brandIds=previous.brandIds
 const guides=selected(library,p.brandIds)
 const accent=guides.find(g=>g.accent)?.accent
 if(accent)p.brandAccent=accent
 else delete p.brandAccent
 if(!guides.length)delete p.brandIds
}
