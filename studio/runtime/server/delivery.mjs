import { find, requireThat, hash, receipt, stamp } from './core.mjs';

const MAX_CARD_BYTES=2*1024*1024;
function pngSize(bytes){
 const signature=[137,80,78,71,13,10,26,10];
 requireThat(bytes.length>=45&&signature.every((v,i)=>bytes[i]===v),'Attach a complete PNG card.');
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);let pos=8,width,height,data=false,end=false;
 while(pos<bytes.length){
  requireThat(pos+12<=bytes.length,'Truncated PNG chunk.');const size=view.getUint32(pos),type=String.fromCharCode(...bytes.subarray(pos+4,pos+8));
  requireThat(size<=MAX_CARD_BYTES&&pos+12+size<=bytes.length,'Truncated or oversized PNG chunk.');
  let crc=0xffffffff;for(let i=pos+4;i<pos+8+size;i++){crc^=bytes[i];for(let bit=0;bit<8;bit++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}
  requireThat(((crc^0xffffffff)>>>0)===view.getUint32(pos+8+size),'PNG checksum failed.');
  if(pos===8){requireThat(type==='IHDR'&&size===13,'Missing PNG header.');width=view.getUint32(pos+8);height=view.getUint32(pos+12);requireThat(width>=64&&height>=64&&width<=4096&&height<=4096&&width*height<=12e6,'PNG dimensions exceed the card limit.');}
  if(type==='IDAT')data=true;
  if(type==='IEND'){requireThat(size===0&&pos+12===bytes.length,'Invalid PNG ending.');end=true;}
  pos+=size+12;
 }
 requireThat(data&&end,'Attach a complete PNG card.');return {width,height};
}
export function deliveryAssets(content,channel){return (content.generated_assets||[]).filter(a=>a.kind==='video'?a.channel===channel:a.kind==='image'&&(!a.channel||a.channel===channel)).sort((a,b)=>(a.position??99)-(b.position??99)).map(a=>({...a,download_path:'/api/assets/'+a.id}));}
// Container inspection is not decode, sound or editorial approval.
export function mp4Info(bytes){
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 function boxes(start,end){const out=[];let p=start;while(p<end){requireThat(p+8<=end,'Truncated MP4 box.');const size=view.getUint32(p),type=String.fromCharCode(...bytes.subarray(p+4,p+8));requireThat(size>=8&&p+size<=end,'Invalid or truncated MP4 box.');out.push({type,start:p+8,end:p+size});p+=size;}return out;}
 const root=boxes(0,bytes.length),moov=root.find(b=>b.type==='moov');requireThat(root.some(b=>b.type==='ftyp'&&b.end-b.start>=8)&&root.some(b=>b.type==='mdat'&&b.end>b.start)&&moov,'Use a complete, fast-start MP4.');
 requireThat(moov.start<root.find(b=>b.type==='mdat').start,'MP4 needs fast-start metadata before its video data.');
 const children=boxes(moov.start,moov.end),mvhd=children.find(b=>b.type==='mvhd');requireThat(mvhd&&mvhd.end-mvhd.start>=24,'Missing MP4 duration.');
 const v=bytes[mvhd.start];requireThat(v===0||v===1,'Unsupported MP4 duration.');requireThat(v===0||mvhd.end-mvhd.start>=32,'Truncated MP4 duration.');const scale=view.getUint32(mvhd.start+(v?20:12)),ticks=v?Number(view.getBigUint64(mvhd.start+24)):view.getUint32(mvhd.start+16),duration_seconds=ticks/scale;
 requireThat(scale>0&&duration_seconds>0&&duration_seconds<=180,'Video must be at most three minutes.');
 let width,height,audio=false;
 for(const track of children.filter(b=>b.type==='trak')){const tc=boxes(track.start,track.end),mdia=tc.find(b=>b.type==='mdia'),tkhd=tc.find(b=>b.type==='tkhd');requireThat(mdia&&tkhd&&tkhd.end-tkhd.start>=84,'Invalid MP4 track.');const h=boxes(mdia.start,mdia.end).find(b=>b.type==='hdlr');requireThat(h&&h.end-h.start>=12,'Missing MP4 track type.');const kind=String.fromCharCode(...bytes.subarray(h.start+8,h.start+12));if(kind==='soun')audio=true;if(kind==='vide'){requireThat(width===undefined,'Use one video track.');width=view.getUint32(tkhd.end-8)/65536;height=view.getUint32(tkhd.end-4)/65536;}}
 requireThat(Number.isInteger(width)&&Number.isInteger(height)&&width>=64&&height>=64&&width<=4096&&height<=4096&&width*height<=9e6,'Invalid MP4 picture size.');
 return {width,height,duration_seconds,audio_present:audio};
}
export async function attachVideo(args,{store,owner,mediaStore}){
 requireThat(mediaStore,'Persistent media storage is unavailable.',503);requireThat(['pack','edition'].includes(args.content_kind),'Choose pack or edition.');
 const {data_base64,...metadata}=args;requireThat(typeof data_base64==='string'&&data_base64.length<=Math.ceil(MAX_CARD_BYTES/3)*4&&data_base64.length%4===0&&/^[A-Za-z0-9+/]+={0,2}$/.test(data_base64),'Use bounded MP4 base64 without a data URL.');
 const bytes=Uint8Array.from(atob(data_base64),c=>c.charCodeAt(0));requireThat(bytes.length<=MAX_CARD_BYTES,'Video exceeds two megabytes.');const info=mp4Info(bytes),sha256=await hash(bytes),key=await hash({...metadata,sha256}),assetId=key.slice(0,8)+'-'+key.slice(8,12)+'-'+key.slice(12,16)+'-'+key.slice(16,20)+'-'+key.slice(20,32);
 function check(s){const e=find(s,args.content_kind==='pack'?'content_packs':'editions',args.content_id),p=find(s,'projects',e.project_id);requireThat(e.fingerprint===args.fingerprint,'Content changed. Refresh before attaching video.',409);requireThat(p.channels.includes(args.channel)&&Object.hasOwn(e.platform_copy,args.channel),'Destination belongs to another identity lane or has no copy.');const prior=(e.generated_assets||[]).find(a=>a.id===assetId);if(prior)return {e,prior};requireThat(!(s.handoffs||[]).some(h=>h.content_id===e.id&&h.channel===args.channel&&['published','scheduled','uncertain'].includes(h.state)),'Preserve the published or pending cut. Prepare a separate revision.',409);requireThat(!(e.generated_assets||[]).some(a=>a.kind==='video'&&a.channel===args.channel),'This channel already has a video. Prepare a separate revision.',409);requireThat((e.generated_assets||[]).length<40,'Content media allowance exceeded.');return {e};}
 const before=check(await store.read(owner));if(before.prior)return {asset:before.prior,reused:true};await mediaStore.put(owner,assetId,bytes,'video/mp4');
 return store.mutate(owner,s=>{const {e,prior}=check(s);if(prior)return {asset:prior,reused:true};const asset={id:assetId,kind:'video',channel:args.channel,mime:'video/mp4',sha256,bytes:bytes.length,...info,fingerprint:e.fingerprint,status:'stored_pending_qa',validation:'container_only; decode and editorial review remain separate',at:stamp()};e.generated_assets||=[];e.generated_assets.push(asset);receipt(s,'finished_video_saved',{content_kind:args.content_kind,content_id:e.id,asset_id:asset.id,channel:args.channel,sha256,provider_calls:0,publication:'not_performed'});return {asset,reused:false};});
}
export function readDelivery(s,args){
 const e=find(s,'editions',args.edition_id),p=find(s,'projects',e.project_id);requireThat(p.channels.includes(args.channel),'Destination belongs to another identity lane.');
 const assets=deliveryAssets(e,args.channel),videos=assets.filter(a=>a.kind==='video'),cards=assets.filter(a=>a.kind==='image');
 return {contract:'pulse-delivery.v1',edition_id:e.id,title:e.title,fingerprint:e.fingerprint,channel:args.channel,copy:e.platform_copy[args.channel],script:e.script,source_reply:e.source_replies?.[args.channel]||e.source_ids.map(id=>find(s,'sources',id).url).join('\n'),assets,
  readiness:videos.length?'video_saved_pending_review':['tiktok','youtube'].includes(args.channel)?'video_production_pending':cards.length?'cards_and_copy_saved':'copy_saved_cards_pending',
  editorial_review:e.review?.fingerprint===e.fingerprint?e.review.verdict:'pending',publication:'not_authorized',
  next:'The host agent finishes production, verifies the selected account and presents this exact package for publication authority. The owner reviews; the agent assembles and uploads. No new schedule.'};
}
export async function attachCard(args,{store,owner,mediaStore}){
 requireThat(mediaStore,'Persistent media storage is unavailable.',503);
 const {data_base64,...metadata}=args;
 requireThat(typeof data_base64==='string'&&data_base64.length<=Math.ceil(MAX_CARD_BYTES/3)*4&&data_base64.length%4===0&&/^[A-Za-z0-9+/]+={0,2}$/.test(data_base64),'Use bounded PNG base64 without a data URL.');
 const bytes=Uint8Array.from(atob(data_base64),c=>c.charCodeAt(0));requireThat(bytes.length<=MAX_CARD_BYTES,'Card exceeds two megabytes.');const dimensions=pngSize(bytes);
 requireThat(Number.isInteger(args.position)&&args.position>=0&&args.position<8,'Card position must be zero through seven.');
 const sha256=await hash(bytes),key=await hash({...metadata,sha256});const assetId=key.slice(0,8)+'-'+key.slice(8,12)+'-'+key.slice(12,16)+'-'+key.slice(16,20)+'-'+key.slice(20,32);
 function check(s){const e=find(s,'editions',args.edition_id),p=find(s,'projects',e.project_id);requireThat(e.fingerprint===args.fingerprint,'Edition changed. Refresh before attaching media.',409);requireThat(p.channels.includes(args.channel),'Destination belongs to another identity lane.');const prior=(e.generated_assets||[]).find(a=>a.id===assetId);if(prior)return {e,prior};requireThat(!(s.handoffs||[]).some(h=>h.content_id===e.id&&h.channel===args.channel&&['published','scheduled','uncertain'].includes(h.state)),'Preserve the published or pending cut. Prepare a separate revision.',409);requireThat(!(e.generated_assets||[]).some(a=>a.kind==='image'&&a.channel===args.channel&&a.position===args.position),'This card position already exists. Prepare a separate revision.',409);requireThat((e.generated_assets||[]).length<40,'Edition media allowance exceeded.');return {e};}
 const before=check(await store.read(owner));if(before.prior)return {asset:before.prior,reused:true};
 await mediaStore.put(owner,assetId,bytes,'image/png');
 return store.mutate(owner,s=>{const {e,prior}=check(s);if(prior)return {asset:prior,reused:true};const asset={id:assetId,kind:'image',role:'editorial_card',channel:args.channel,position:args.position,mime:'image/png',sha256,bytes:bytes.length,...dimensions,fingerprint:e.fingerprint,status:'stored_pending_qa',at:stamp()};e.generated_assets||=[];e.generated_assets.push(asset);receipt(s,'finished_card_saved',{edition_id:e.id,asset_id:asset.id,channel:args.channel,position:args.position,sha256,provider_calls:0,publication:'not_performed'});return {asset,reused:false};});
}
