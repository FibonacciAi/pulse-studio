import { initial, requireThat } from './core.mjs';
export class MemoryStore {
 constructor(){this.rows=new Map();this.queue=Promise.resolve();}
 async read(owner){return structuredClone(this.rows.get(owner)||initial());}
 async mutate(owner,fn){const work=this.queue.then(async()=>{const s=await this.read(owner);const result=await fn(s);this.rows.set(owner,s);return result;});this.queue=work.catch(()=>{});return work;}
}
export class D1Store {
 constructor(db){this.db=db;}
 async read(owner){const row=await this.db.prepare('SELECT body FROM workspaces WHERE owner = ?').bind(owner).first();return row?JSON.parse(row.body):initial();}
 async mutate(owner,fn){for(let attempt=0;attempt<6;attempt++){const row=await this.db.prepare('SELECT revision, body FROM workspaces WHERE owner = ?').bind(owner).first();const s=row?JSON.parse(row.body):initial();const result=await fn(s);let saved;if(row){saved=await this.db.prepare('UPDATE workspaces SET body = ?, revision = revision + 1 WHERE owner = ? AND revision = ?').bind(JSON.stringify(s),owner,row.revision).run();}else{saved=await this.db.prepare('INSERT OR IGNORE INTO workspaces (owner, revision, body) VALUES (?, 0, ?)').bind(owner,JSON.stringify(s)).run();}if(saved.meta.changes===1)return result;}requireThat(false,'Another edit is in progress. Refresh and try again.',409);}
}
