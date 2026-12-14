import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { initial } from './core.mjs';
export class SQLiteStore {
 constructor(path){mkdirSync(dirname(path),{recursive:true,mode:0o700});this.db=new DatabaseSync(path);this.db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS workspaces (owner TEXT PRIMARY KEY, revision INTEGER NOT NULL DEFAULT 0, body TEXT NOT NULL)');this.queue=Promise.resolve();}
 async read(owner){const row=this.db.prepare('SELECT body FROM workspaces WHERE owner = ?').get(owner);return row?JSON.parse(row.body):initial();}
 async mutate(owner,fn){const work=this.queue.then(async()=>{this.db.exec('BEGIN IMMEDIATE');try{const s=await this.read(owner),result=await fn(s);this.db.prepare('INSERT INTO workspaces (owner, revision, body) VALUES (?, 0, ?) ON CONFLICT(owner) DO UPDATE SET body=excluded.body, revision=workspaces.revision+1').run(owner,JSON.stringify(s));this.db.exec('COMMIT');return result;}catch(e){this.db.exec('ROLLBACK');throw e;}});this.queue=work.catch(()=>{});return work;}
 close(){this.db.close();}
}
