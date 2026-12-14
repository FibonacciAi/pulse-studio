import { Problem, requireThat, demo, bundle, VERSION } from './core.mjs';
import { execute, TOOLS, status } from './tools.mjs';
import { stripeSignature } from './providers.mjs';
export const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
export const respond=(data,status=200)=>new Response(JSON.stringify(data),{status,headers});
export async function readBody(req,max=100000){requireThat(req.body,'Request body required.');const reader=req.body.getReader();let size=0,parts=[];while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>max){await reader.cancel();throw new Problem('Request body exceeds limit.',413);}parts.push(value);}const bytes=new Uint8Array(size);let pos=0;for(const p of parts){bytes.set(p,pos);pos+=p.length;}return new TextDecoder().decode(bytes);}
export async function webhook(req,store,env){const raw=await readBody(req,250000),event=await stripeSignature(raw,req.headers.get('stripe-signature'),env.STRIPE_WEBHOOK_SECRET),o=event.data?.object;requireThat(event.id&&o,'Malformed webhook.');const owner=o.metadata?.owner||o.parent?.subscription_details?.metadata?.owner||o.subscription_details?.metadata?.owner;if(!owner)return respond({received:true,ignored:true});
 await store.mutate(owner,s=>{if(s.commerce.events.includes(event.id))return;const pending=s.commerce.checkouts.find(x=>x.id===o.id);
  if(event.type==='checkout.session.completed'&&o.payment_status==='paid'&&pending&&pending.status!=='paid'){if(pending.kind==='credits'&&o.mode==='payment'&&Number(o.metadata.credit_cents)===pending.credit_cents){s.commerce.credits_cents+=pending.credit_cents;pending.status='paid';}else if(pending.kind==='subscription'&&o.mode==='subscription'){s.commerce.subscription={id:o.subscription,status:'pending_invoice',valid_until:null};pending.status='paid';}}
  if(event.type==='customer.subscription.updated'&&s.commerce.subscription?.id===o.id&&o.status!=='active'){s.commerce.subscription.status=o.status;}
  if(event.type==='invoice.paid'){const sub=o.parent?.subscription_details?.subscription||o.subscription;requireThat(!sub||s.commerce.subscription?.id===sub,'Subscription checkout has not been reconciled yet; retry webhook.',409);if(sub&&s.commerce.subscription?.id===sub){const line=o.lines?.data?.find(l=>(l.price?.id||l.pricing?.price_details?.price)===env.STRIPE_SUBSCRIPTION_PRICE);if(line?.period?.end&&o.amount_paid>0){s.commerce.subscription={id:sub,status:'active',valid_until:new Date(line.period.end*1000).toISOString()};}}}
  if(event.type==='customer.subscription.deleted'&&s.commerce.subscription?.id===o.id){s.commerce.subscription.status='cancelled';}
  s.commerce.events.push(event.id);s.receipts.unshift({id:event.id,at:new Date().toISOString(),kind:'commerce_event',event_type:event.type,payment_state:s.commerce.subscription?.status||null});
 });return respond({received:true});
}
export function siteIdentity(headers){
 const id=headers.get('oai-authenticated-user-id');if(!id)return null;
 let name=headers.get('oai-authenticated-user-full-name')||'';
 if(headers.get('oai-authenticated-user-full-name-encoding')==='percent-encoded-utf-8'){try{name=decodeURIComponent(name);}catch{name='';}}
 name=name.replace(/[\u0000-\u001f\u007f]/g,'').trim().slice(0,100);
 return {id,display_name:name||'Your ChatGPT account',email:headers.get('oai-authenticated-user-email')||null};
}
export async function handle(req,{store,env={},owner=null,identity=null,assets,fetcher=fetch,mediaStore=null,renderer=null,ownerImporter=null}){
 const url=new URL(req.url);try{
  if(req.method==='GET'&&url.pathname==='/api/session')return respond(owner?{authenticated:true,mode:identity?'chatgpt':'local',display_name:identity?.display_name||'Local studio',email:identity?.email||null}:{authenticated:false,mode:'anonymous',display_name:null,email:null});
  if(req.method==='GET'&&url.pathname==='/health')return respond({status:'ok',version:VERSION,storage:store?'configured':'unavailable'});
  if(req.method==='GET'&&url.pathname==='/api/public')return respond({...status(env),local_render_enabled:!!renderer,owner_library_refresh_enabled:!!ownerImporter&&env.PULSE_LOCAL_MODE==='true'});
  if(req.method==='GET'&&url.pathname==='/api/agent-tools')return respond({tools:TOOLS});
  if(req.method==='GET'&&url.pathname==='/api/demo')return respond({state:demo(),bundle:bundle(demo(),{edition_id:'demo-edition'})});
  if(req.method==='POST'&&url.pathname==='/api/stripe/webhook')return webhook(req,store,env);
  if(req.method==='GET'&&url.pathname==='/api/state'){requireThat(owner,'Sign in to save and manage your studio.',401);return respond(await store.read(owner));}
  if(req.method==='POST'&&url.pathname==='/api/owner-library/refresh'){
   requireThat(owner==='local-owner'&&env.PULSE_LOCAL_MODE==='true','Local owner library access required.',401);
   requireThat(ownerImporter,'Select the source workspace when starting the local library.',503);
   requireThat(req.headers.get('origin')===url.origin,'Open the local studio to refresh its library.',403);
   requireThat((req.headers.get('content-type')||'').includes('application/json'),'Use application/json.',415);
   const body=JSON.parse(await readBody(req));requireThat(body&&typeof body==='object'&&!Array.isArray(body)&&Object.keys(body).length===0,'Source selection belongs to the local launcher.',400);
   return respond(await ownerImporter());
  }
  if(req.method==='GET'&&url.pathname.startsWith('/api/assets/')){requireThat(owner&&mediaStore,'Sign in to access production media.',401);const asset=url.pathname.slice('/api/assets/'.length);requireThat(/^[a-f0-9-]{36}$/.test(asset),'Invalid asset ID.');const s=await store.read(owner),meta=[...s.editions,...(s.content_packs||[])].flatMap(e=>[...(e.generated_assets||[]),...(e.history||[]).flatMap(h=>h.generated_assets||[])]).find(x=>x.id===asset);requireThat(meta,'Asset not found.',404);const data=await mediaStore.get(owner,asset);requireThat(data,'Asset unavailable.',404);return new Response(data.body,{headers:{'Content-Type':meta.mime,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Disposition':`inline; filename="${meta.kind}-${asset}.${meta.mime==='video/mp4'?'mp4':meta.mime==='audio/mpeg'?'mp3':meta.mime==='image/png'?'png':'jpg'}"`}});}
  if(req.method==='POST'&&['/api/action','/mcp'].includes(url.pathname)){
   const origin=req.headers.get('origin');requireThat(!origin||origin===url.origin,'Cross-origin writes are not allowed.',403);requireThat((req.headers.get('content-type')||'').includes('application/json'),'Use application/json.',415);const raw=await readBody(req,2900000),body=JSON.parse(raw);
   if(url.pathname==='/api/action')return respond(await execute(body.action,body.args,{store,owner,env,fetcher,mediaStore,renderer}));
   if(body.method?.startsWith('notifications/'))return new Response(null,{status:202});
   let result;if(body.method==='initialize')result={protocolVersion:['2024-11-05','2025-03-26','2025-06-18'].includes(body.params?.protocolVersion)?body.params.protocolVersion:'2025-03-26',capabilities:{tools:{}},serverInfo:{name:'pulse-studio',version:VERSION},instructions:'Portable editorial production. Ask for a research packet, verify public evidence, then submit an original make/skip decision. Paid work and publication require distinct authority.'};
   else if(body.method==='ping')result={};
   else if(body.method==='tools/list')result={tools:TOOLS};
   else if(body.method==='tools/call'){try{const data=await execute(body.params?.name,body.params?.arguments,{store,owner,env,fetcher,mediaStore,renderer});result={content:[{type:'text',text:JSON.stringify(data)}],structuredContent:data&&typeof data==='object'?data:{result:data},isError:false};}catch(e){result={content:[{type:'text',text:e instanceof Problem?e.message:'The operation failed. State was preserved; inspect receipts.'}],isError:true};}}
   else return respond({jsonrpc:'2.0',id:body.id??null,error:{code:-32601,message:'Method not found'}});
   return respond({jsonrpc:'2.0',id:body.id??null,result});
  }
  if(req.method==='GET'&&url.pathname==='/mcp')return new Response(null,{status:405,headers:{Allow:'POST'}});
  if(req.method==='GET'&&assets)return assets(url.pathname);
  return respond({error:'Not found'},404);
 }catch(e){return respond({error:e instanceof Problem?e.message:e instanceof SyntaxError?'Invalid JSON.':'The operation could not complete. Your existing state is preserved.'},e instanceof Problem?e.status:e instanceof SyntaxError?400:503);}
}
