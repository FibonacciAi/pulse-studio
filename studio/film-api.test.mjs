import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp, rm} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {filmRoutes} from './film-api.mjs'

test('local film identity, conflict checks, explicit actions and independent takes',async()=>{
 const origin='http://127.0.0.1:48962'
 const stateRoot=await mkdtemp(join(tmpdir(),'pulse-local-api-'))
 try{
  const api=filmRoutes({origin,stateRoot,ctx:{owner:'test',store:{read:async()=>({editions:[]})}}})
  const post=(action,fields={},from=origin)=>api(new Request(origin+'/films/api',{method:'POST',headers:{origin:from,'Content-Type':'application/json'},body:JSON.stringify({action,...fields})}))
  const request=async(action,fields)=>(await post(action,fields)).json()
  assert.equal((await post('save',{},'https://example.com')).status,403)
  const p={title:'Read abc',mode:'explainer',notes:'',source:'',date:'',voice:'mac',aspect:'wide',speed:1,music:false,lines:['abc test','Second line'].map(text=>({text,heading:'Test',visual:'title',detail:'Test'}))}
  let row=await request('save',{p,version:0})
  assert.equal(row.clips[0].spoken,'A, B, C test')
  await assert.rejects(post('save',{id:row.id,version:0,p}),/another tab/)
  const args=()=>({id:row.id,version:row.version,revision:0})
  await assert.rejects(post('retake',{...args(),index:2}),/Enter a line/)
  row=await request('retake',{...args(),index:1})
  const other=row.clips[1].key
  row=await request('retake',{...args(),index:0})
  const key=row.clips[0].key
  row=await request('retake',{...args(),index:0})
  assert.notEqual(row.clips[0].key,key)
  assert.equal(row.clips[1].key,other)
  await request('dictionary',{revision:0,dictionary:{abc:'alphabet'}})
  await assert.rejects(post('retake',{...args(),index:1}),/changed/)
  row=await (await api(new Request(origin+'/films/api?id='+row.id))).json()
  assert.equal(row.clips[0].spoken,'alphabet test')
  assert.equal(row.clips[0].key,null)
  assert.equal(row.clips[1].key,other)
  await assert.rejects(post('deliver',{...args(),revision:1}),/Render and review/)
  row=await request('save',{...args(),p:{...p,mode:'news'}})
  await assert.rejects(post('render',{...args(),revision:1}),/source/)
  row=await request('save',{...args(),p:{...p,mode:'demo',demo:{url:'http://127.0.0.1:48899',steps:[]}}})
  await assert.rejects(post('record',{...args(),revision:1}),/disposable/)
 }finally{await rm(stateRoot,{recursive:true,force:true})}
})

