import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {pathToFileURL} from 'node:url';import {resolve} from 'node:path';
process.on('uncaughtException',error=>{console.error(error.message,error.code,error.where);process.exitCode=1;});
if(!process.env.PGLITE_MODULE)throw Error('PGLITE_MODULE required; disposable local database only');
const {PGlite}=await import(pathToFileURL(resolve(process.env.PGLITE_MODULE)).href),db=new PGlite();
try{
 await db.exec(await readFile(new URL('./department-fixture.sql',import.meta.url),'utf8'));
 await db.exec((await readFile(new URL('../../supabase/migrations/20261212091026_department_versioned_writes.sql',import.meta.url),'utf8')).replaceAll("errcode='40001'","errcode='PT409'"));
 await db.exec(`insert into health_mgmt_staff values('cccccccc-cccc-4ccc-8ccc-cccccccccccc','Shared','Shared','STAFF','全部','麻護',true),('dddddddd-dddd-4ddd-8ddd-dddddddddddd','Unknown','Unknown','STAFF',null,'麻護',true),('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee','Inactive','Inactive','STAFF','全部','麻護',false);
 grant select on users,health_mgmt_staff,health_mgmt_shifts,anesthesia_staff to authenticated;grant insert,update,delete on health_mgmt_shifts to authenticated;grant usage on schema auth to authenticated;`);
 const before=(await db.query("select proacl,prosecdef,proconfig from pg_proc where oid='save_department_shift_changes(text,jsonb,jsonb)'::regprocedure")).rows;
 const sql=await readFile(new URL('../../supabase/migrations/20270102130557_shared_health_mgmt_campus_writes.sql',import.meta.url),'utf8');await db.exec(sql);await db.exec(sql);
 assert.deepEqual((await db.query("select proacl,prosecdef,proconfig from pg_proc where oid='save_department_shift_changes(text,jsonb,jsonb)'::regprocedure")).rows,before);
 const A='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',B='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',C='cccccccc-cccc-4ccc-8ccc-cccccccccccc',D='dddddddd-dddd-4ddd-8ddd-dddddddddddd',E='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
 const actor=async n=>{await db.exec('reset role');await db.query("select set_config('test.actor',$1,false)",[`${n}${n}${n}${n}${n}${n}${n}${n}-${n}${n}${n}${n}-4${n}${n}${n}-8${n}${n}${n}-${n}${n}${n}${n}${n}${n}${n}${n}${n}${n}${n}${n}`]);await db.exec('set role authenticated');};
 const rows=async()=> (await db.query('select * from health_mgmt_shifts order by id')).rows;
 const save=async(person,reviewed,patch={station:'A',task:'麻1@@大直'})=> db.query('select save_department_shift_changes($1,$2,null)',['health_mgmt',JSON.stringify([{personId:person,date:'2027-01-02',expected_rows:reviewed.filter(r=>r.userId===person).map(({id,revision})=>({id,revision})),changes:[{id:reviewed.find(r=>r.userId===person)?.id,patch}]}])]);
 await actor(3);await save(C,[]);const first=await rows();await save(A,[]);await assert.rejects(()=>save(B,[]),e=>e.code==='42501');
 await actor(4);await save(C,first,{station:'A',task:'麻2@@北投'});await save(B,[]);await assert.rejects(()=>save(A,[]),e=>e.code==='42501');
 await actor(3);await assert.rejects(()=>save(C,first,{station:'H'}),e=>e.code==='PT409');assert.equal((await rows()).find(r=>r.userId===C).task,'麻2@@北投');
 for(const n of [3,4]){await actor(n);await assert.rejects(()=>save(D,[]),e=>e.code==='42501');await assert.rejects(()=>save(E,[]),e=>e.code==='42501');}
 await actor(5);await assert.rejects(async()=>save(C,await rows()),e=>e.code==='42501');
 await db.exec('reset role;set role anon');await assert.rejects(()=>save(C,[]),/permission denied/);
 await db.exec('reset role');assert.equal((await db.query("select count(*)::int n from pg_proc where oid='save_department_shift_changes(text,jsonb,jsonb)'::regprocedure and prosrc like '%PT409%'")).rows[0].n,1);
 console.log('Shared campus SQL passed: both authorized campuses edit shared personnel; ordinary/anon denied; single-campus/unknown/inactive restrictions retained; stale writes PT409; invoker/ACLs preserved; repeat application safe.');
}finally{await db.close();}
