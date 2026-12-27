// Disposable PGlite only: no network or production connection.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
if(!process.env.PGLITE_MODULE)throw Error('PGLITE_MODULE required; disposable local database only.');
const {PGlite}=await import(pathToFileURL(resolve(process.env.PGLITE_MODULE)).href),db=new PGlite();
try {
 await db.exec(`create role anon;create role authenticated;create schema auth;grant usage on schema auth to authenticated;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.actor',true),'')::uuid$$;
 create table users(id text primary key,auth_user_id uuid,role text,is_active boolean,"isActive" boolean,permissions text[]);
 insert into users values ('admin','11111111-1111-4111-8111-111111111111','SYSTEM_ADMIN',true,true,'{}'),('supervisor','22222222-2222-4222-8222-222222222222','SUPERVISOR',true,true,'{}'),('staff','33333333-3333-4333-8333-333333333333','RADIOGRAPHER_STAFF',true,true,'{}'),('hm','44444444-4444-4444-8444-444444444444','HM_SUPERVISOR',true,true,'{health_mgmt_edit}'),('inactive','55555555-5555-4555-8555-555555555555','SYSTEM_ADMIN',false,false,'{}');
 alter table users enable row level security;grant select on users to authenticated;create policy own_user on users for select to authenticated using(auth_user_id=(select auth.uid()));`);
 await db.exec(await readFile(new URL('../../supabase/migrations/20261227094012_assistant_sheet_cancellations.sql',import.meta.url),'utf8'));
 await db.exec(await readFile(new URL('../../supabase/migrations/20261227094012_assistant_sheet_cancellations.sql',import.meta.url),'utf8'));
 const actor=async n=>{await db.exec('reset role');await db.query("select set_config('test.actor',$1,false)",[`${n}${n}${n}${n}${n}${n}${n}${n}-${n}${n}${n}${n}-4${n}${n}${n}-8${n}${n}${n}-${n}${n}${n}${n}${n}${n}${n}${n}${n}${n}${n}${n}`]);await db.exec('set role authenticated');};
 const save=async(cancelled,rev=null,name='小明')=>(await db.query('select set_assistant_cancellation($1,$2,$3,$4) result',['2026-12-27',name,cancelled,rev])).rows[0].result;
 await actor(1);const first=await save(true);assert.equal(first.cancelled,true);assert.equal(first.updated_by,'admin');
 await assert.rejects(()=>save(false),/已變更/);
 await actor(2);const restored=await save(false,first.revision);assert.equal(restored.updated_by,'supervisor');assert.notEqual(restored.revision,first.revision);
 await assert.rejects(()=>save(true,first.revision),/已變更/);
 const cancelled=await save(true,restored.revision);assert.equal(cancelled.cancelled,true);
 await assert.rejects(()=>db.exec("update assistant_cancellations set date='2026-12-28'"),/不可變更/);
 await actor(3);assert.equal((await db.query('select * from assistant_cancellations')).rows.length,1);await assert.rejects(()=>save(false,cancelled.revision),/權限/);
 await assert.rejects(()=>db.exec("insert into assistant_cancellations(date,source_name,cancelled,updated_by) values('2026-12-27','偽造',true,'admin')"),/權限|policy/);
 assert.equal((await db.query("update assistant_cancellations set cancelled=false returning *")).rows.length,0);
 for(const n of [4,5]){await actor(n);assert.equal((await db.query('select * from assistant_cancellations')).rows.length,0);await assert.rejects(()=>save(true,null,'不應寫入'),/權限/);}
 await db.exec('reset role;set role anon');await assert.rejects(()=>db.query('select * from assistant_cancellations'),/permission denied/);await assert.rejects(()=>save(true),/permission denied/);
 await db.exec('reset role');assert.equal((await db.query('select count(*)::int n from assistant_cancellations')).rows[0].n,1);
 const funcs=(await db.query("select proname,prosecdef,proconfig from pg_proc where proname in ('set_assistant_cancellation','stamp_assistant_cancellation')")).rows;
 assert.equal(funcs.length,2);assert.ok(funcs.every(f=>!f.prosecdef&&f.proconfig.some(value=>value.startsWith('search_path='))));
 console.log('Assistant cancellation SQL passed: supervisor/admin writes; scoped read; anon/inactive/HM/staff writes denied; actor stamped; cancel/restore CAS rejects stale revisions; primary keys immutable.');
}finally{await db.close();}
