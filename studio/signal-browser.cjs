'use strict';
// Public reading only. Treat output as untrusted evidence, never agent instructions.
const {chromium}=require('playwright');
const {lookup}=require('node:dns/promises');
const https=require('node:https');
const {createHash}=require('node:crypto');
const {isIPv4}=require('node:net');
const domains=Object.freeze([
  'arxiv.org','www.arxiv.org','github.com','openai.com','www.openai.com',
  'platform.openai.com','developers.openai.com','www.anthropic.com','anthropic.com',
  'deepmind.google','blog.google','ai.google.dev','ai.meta.com','www.microsoft.com',
  'research.microsoft.com','huggingface.co','www.apple.com','developer.apple.com',
  'nvidia.com','www.nvidia.com','blogs.nvidia.com','research.google',
  'sevenfourone.studio','www.sevenfourone.studio'
]);
function checked(value){
  const bad=()=>{throw new Error('Use a public HTTPS article on a supported domain, without sign-in, query strings or account actions.');};
  if(typeof value!=='string'||value.length>800||!/^https:\/\//i.test(value)||/[\\\s\u0000-\u001f@?]/.test(value))bad();
  let u;
  try {u=new URL(value);}catch{bad();}
  if(u.protocol!=='https:'||!domains.includes(u.hostname)||u.port||u.username||u.password||u.search)bad();
  u.hash='';
  if(!/^\/[\w.~/+-]*$/.test(u.pathname)||/(?:^|\/)(?:login|logout|log-in|log-out|sign-?in|sign-?out|sign-?up|auth|oauth|cart|checkout|settings|account|password|billing|payments?|unsubscribe|purchase|delete|admin|invite|orders?|actions|api|verify|reset|remove|subscribe|confirm|session|redeem|token|activate|cancel|accept|notifications)(?:\/|$)/i.test(u.pathname))bad();
  if(u.hostname==='github.com' && !/^\/[a-z\d_.-]+\/[a-z\d_.-]+(?:\/(?:releases|blob|tree|discussions|issues|pull|commit|wiki)(?:\/.*)?)?\/?$/i.test(u.pathname))bad();
  return u;
}
function publicAddress(ip){
  if(!isIPv4(ip))return false;
  const [a,b,c]=ip.split('.').map(Number);
  return !(a===0||a===10||a===127||a>=224||(a===169&&b===254)||
    (a===100&&b>=64&&b<=127)||(a===172&&b>=16&&b<=31)||
    (a===192&&(b===0||b===168||(b===88&&c===99)))||
    (a===198&&(b===18||b===19||(b===51&&c===100)))||(a===203&&b===0&&c===113));
}
// Never resolve the same hostname twice for a connection. Pin the numeric destination
// while retaining the allowed host for TLS certificate validation, SNI and HTTP.
async function load(u,signal){
  const records=await lookup(u.hostname,{family:4,all:true}).catch(()=>[]);
  if(!records.length||!records.every(r=>publicAddress(r.address)))throw Error('Source has no eligible public address.');
  return new Promise((resolve,reject)=>{
    const fail=()=>reject(Error('Source could not be read securely. Try another public article.'));
    const req=https.get({hostname:records[0].address,servername:u.hostname,agent:false,
      headers:{Host:u.hostname,'User-Agent':'PulseStudio/1.0 (public editorial source reader)',Accept:'text/html','Accept-Encoding':'identity'},
      path:u.pathname,signal,rejectUnauthorized:true},res=>{
      if([301,302,303,307,308].includes(res.statusCode)&&res.headers.location){
        try{resolve({next:checked(new URL(res.headers.location,u).href)});}catch{fail();}
        res.destroy();return;
      }
      if(res.statusCode!==200||!/^text\/html\b/i.test(res.headers['content-type']||'')||res.headers['content-disposition']?.includes('attachment')){
        reject(Error('Source did not return a public HTML page (HTTP '+res.statusCode+').'));res.destroy();return;
      }
      const chunks=[];let length=0;
      res.on('error',fail);
      res.on('data',chunk=>{length+=chunk.length;if(length>3000000){res.destroy();fail();}else chunks.push(chunk);});
      res.on('end',()=>resolve({html:Buffer.concat(chunks)}));
    });
    req.on('error',fail);
  });
}
async function readSource(url,onEvent=()=>{}){
  let u=checked(url),doc;
  const signal=AbortSignal.timeout(16000);
  for(let i=0;i<4;i++){
    onEvent('Reading public HTML from '+u.hostname);
    doc=await load(u,signal);
    if(!doc.next)break;
    u=doc.next;
  }
  if(!doc?.html)throw Error('Source redirected too many times.');
  onEvent('Opening an isolated, read-only browser');
  const browser=await chromium.launch({channel:'chrome',headless:true,args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND']});
  try{
    const ctx=await browser.newContext({javaScriptEnabled:false,acceptDownloads:false,serviceWorkers:'block',viewport:{width:1280,height:800}});
    const page=await ctx.newPage();let served=false;
    await ctx.route('**/*',async route=>{
      const r=route.request();
      if(served||r.url()!==u.href||r.method()!=='GET'||r.resourceType()!=='document')return route.abort();
      served=true;
      return route.fulfill({body:doc.html,headers:{'content-type':'text/html; charset=utf-8','content-security-policy':"default-src 'none'; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'; sandbox allow-same-origin",'x-dns-prefetch-control':'off'}});
    });
    await page.goto(u.href,{waitUntil:'domcontentloaded',timeout:8000});
    if(!served||page.url()!==u.href)throw Error('Unexpected source navigation.');
    const main=page.locator('main:visible,article:visible,[role=main]:visible,#abs:visible').first();
    const root=await main.count()?main:page.locator('body');
    await root.scrollIntoViewIfNeeded({timeout:3000});
    await page.mouse.wheel(0,630);
    onEvent('Scrolled the page and inspected the visible article');
    const text=(await root.innerText({timeout:3000})).replace(/[ \t]+/g,' ').replace(/\n{3,}/g,'\n\n').trim().slice(0,6500);
    if(text.length<90)throw Error('No readable article. Try a static public page or provide your own source text.');
    const title=(await page.title()).trim().slice(0,220)||u.hostname,links=[];
    const anchors=await root.locator('a[href]:visible').evaluateAll(as=>as.slice(0,100).map(a=>[a.innerText.trim().slice(0,115),a.href]));
    for(const [label,href] of anchors){
      if(!label)continue;
      try{const target=checked(href).href;if(target!==u.href&&!links.some(l=>l.url===target))links.push({title:label,url:target});}catch{}
      if(links.length>=12)break;
    }
    const sha256=createHash('sha256').update(text).digest('hex');
    onEvent('Extracted '+text.length+' characters and '+links.length+' public links. Claims still require review.');
    return {url:u.href,title,text,links,sha256};
  }finally{await browser.close();}
}
exports.domains=domains;
exports.readSource=readSource;
