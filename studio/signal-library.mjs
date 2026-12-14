// Private, local-only archive bridge. Only the launcher supplies paths, never browser input.
// The stock owner importer runs with its own database so it cannot replace the active workspace.
import {mkdir, readFile, realpath, writeFile, rename} from 'node:fs/promises';
import {resolve,dirname,sep} from 'node:path';
import {pathToFileURL} from 'node:url';
import {randomUUID} from 'node:crypto';

const pending=new Map();
const skipped=status=>({status,skipped:true,items:[],editions:0,imported:0,reused:0,mediaRefreshed:0,metadataRefreshed:0});
async function json(path){return JSON.parse(await readFile(path,'utf8'))}
const inside=(root,path)=>path===root||path.startsWith(root+sep);
export async function refresh(ctx,root,stateRoot,source=dirname(resolve(root))){
  if(!source)return skipped('archive_unavailable');
  const key=resolve(stateRoot);
  if(pending.has(key))return pending.get(key);
  const task=link(ctx,resolve(root),key,resolve(source)).finally(()=>pending.delete(key));
  pending.set(key,task);
  return task;
}

async function link(ctx,root,stateRoot,requested){
  const {owner,store,mediaStore}=ctx;
  let source,index;
  try {
    source=await realpath(requested);
    const path=await realpath(resolve(source,'editions/index.json'));
    if(!inside(source,path))throw Error('Archive index outside selected source');
    index=await json(path);
    for(const f of ['config/production.json','config/publication.json']){
      if(!inside(source,await realpath(resolve(source,f)))) throw Error('Unexpected configuration location');
    }
  }catch(e){if(e.code==='ENOENT')return skipped('archive_unavailable');throw Error('Cannot read selected AI Signal archive index')}
  if(!Array.isArray(index))throw Error('Invalid AI Signal edition index');
  const eligible=index.filter(x=>x&&['narrated_local_draft','published_x_and_youtube'].includes(x.status));
  if(!eligible.length)return skipped('no_completed_editions');
  if(!owner||!mediaStore?.root||!store?.mutate)throw Error('A local Studio workspace is required');
  const local=await realpath(stateRoot);
  if(inside(source,local)||inside(await realpath(root),local))throw Error('Keep archive state separate from production');
  const guard=async dir=>{
    if(!inside(local,resolve(dir))&&!inside(resolve(stateRoot),resolve(dir)))throw Error('Select isolated media storage');
    await mkdir(dir,{recursive:true,mode:0o700});
    const resolved=await realpath(dir);
    if(!inside(local,resolved))throw Error('Unsafe archive storage');
    return resolved;
  };
  const staging=await guard(resolve(local,'signal-import')),media=await guard(mediaStore.root);
  const mod=part=>import(pathToFileURL(resolve(root,'server',part+'.mjs')));
  const {ownerLibraryImporter}=await mod('owner-library'),{SQLiteStore}=await mod('node-storage'),{hash,receipt,projectConfig}=await mod('core');
  const run=ownerLibraryImporter({root,source,stateRoot:staging,localMode:'true',bind:'127.0.0.1'});
  // Recent production topic lists exceed the original 500-character project input limit.
  // Seed the standard importer project with a compact description in staging only.
  const origin=await hash(source),seed=new SQLiteStore(resolve(staging,'pulse.sqlite'));
  try{await seed.mutate('local-owner',s=>{
    if(!s.projects.some(p=>p.legacy_source_hash===origin)){
      s.projects.push({id:randomUUID(),...projectConfig({name:'The AI Signal',topics:'AI research, releases and practical applications'}),legacy_origin:'selected_local_content_workspace',legacy_source_hash:origin,enabled:false});
    }
  })}finally{seed.close()}
  try{await run()}catch{throw Error('Pulse Studio could not read the completed archive. Verify index entries, captions and media in the selected source.')}
  const stage=new SQLiteStore(resolve(staging,'pulse.sqlite'));
  let library;
  try{library=await stage.read('local-owner')}finally{stage.close()}
  const src=library.projects.find(p=>p.legacy_source_hash===origin);
  if(!src)throw Error('Imported project not found');
  const order=new Map(eligible.map((item,i)=>[item.path,i]));
  const recent=library.editions.filter(e=>e.project_id===src.id&&order.has(e.legacy_path))
    .sort((a,b)=>order.get(b.legacy_path)-order.get(a.legacy_path)||b.created_at?.localeCompare(a.created_at))
    .filter((e,i,a)=>a.findIndex(other=>other.legacy_path===e.legacy_path)===i).slice(0,5);
  const linked=await json(resolve(staging,'media/private-refs.json')),from=await hash('local-owner'),to=await hash(owner);
  const refFile=resolve(media,'private-refs.json');
  let refs={};
  try{refs=await json(refFile)}catch(e){if(e.code!=='ENOENT')throw Error('Cannot read stored asset references')}
  const sourceIds=new Set();
  for(const e of recent){
    if(!e.script||!e.source_ids.length||!e.speech_captions_srt||!e.generated_assets.some(a=>a.kind==='video'))throw Error('Incomplete recent AI Signal edition');
    for(const id of e.source_ids)sourceIds.add(id);
    for(const a of e.generated_assets){
      const ref=linked[from+'/'+a.id];
      if(!ref||ref.source_root!==source||!inside(resolve(source,'editions'),await realpath(ref.file)))throw Error('Archive media reference outside editions');
      refs[to+'/'+a.id]=ref;
    }
  }
  // Install private reference metadata first. The Studio serves only IDs in its own saved state.
  const tmp=refFile+'.'+randomUUID();
  await writeFile(tmp,JSON.stringify(refs),{flag:'wx',mode:0o600});
  await rename(tmp,refFile);
  return store.mutate(owner,s=>{
    let p=s.projects.find(p=>p.id===src.id);
    if(!p){
      p={...src,enabled:false,destinations:{},external_schedule_owner:'Read-only archive · schedule managed separately'};
      s.projects.push(p);
    }
    for(const row of library.sources){
      if(sourceIds.has(row.id)&&!s.sources.some(r=>r.id===row.id))s.sources.push(row);
    }
    let imported=0,reused=0,mediaRefreshed=0,metadataRefreshed=0;
    for(const row of [...recent].reverse()){
      const prior=s.editions.find(e=>e.id===row.id);
      if(!prior){s.editions.unshift(row);imported++}
      else if(prior.fingerprint!==row.fingerprint){
        Object.assign(prior,row,{review:null});mediaRefreshed++;
      }else if(JSON.stringify([prior.source_replies,prior.channel_titles])!==JSON.stringify([row.source_replies,row.channel_titles])){
        Object.assign(prior,{source_replies:row.source_replies,channel_titles:row.channel_titles});metadataRefreshed++;
      }else reused++;
    }
    if(imported+mediaRefreshed+metadataRefreshed)receipt(s,'archive_linked',{project_id:p.id,imported,mediaRefreshed,metadataRefreshed,paid_calls:0,publication:'not_performed'});
    const items=recent.map(e=>({id:e.id,title:e.title,created_at:e.created_at,channels:e.generated_assets.filter(a=>a.kind==='video').map(a=>a.channel),source_count:e.source_ids.length}));
    return {status:'linked',project_id:p.id,indexed:index.length,considered:recent.length,imported,reused,mediaRefreshed,metadataRefreshed,items,editions:items.length,paid_calls:0,copies_of_video_files:0,schedules:'untouched'};
  });
}
