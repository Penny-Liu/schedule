import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
if(!process.env.PGLITE_MODULE)throw Error('PGLITE_MODULE required; local only');
const {PGlite}=await import(pathToFileURL(resolve(process.env.PGLITE_MODULE)).href),db=new PGlite();
try{
 await db.exec(await readFile(new URL('./department-fixture.sql',import.meta.url),'utf8'));
 await db.exec(await readFile(new URL('../../supabase/migrations/20261212091026_department_versioned_writes.sql',import.meta.url),'utf8'));
 await db.exec(await readFile(new URL('../../supabase/migrations/20261227094012_assistant_sheet_cancellations.sql',import.meta.url),'utf8'));
 // Minimal radio fixtures exercise definition replacement; real department and assistant routines below.
 await db.exec(`create function check_radiographer_versions(p_expected jsonb) returns void language plpgsql security invoker set search_path='' as $$begin raise exception 'stale radio' using errcode='40001';end$$;
 create function approve_radiographer_leave_atomic(p_leave_id text,p_expected_revision uuid,p_expected_shifts jsonb) returns jsonb language plpgsql security invoker set search_path='' as $$begin raise exception 'stale leave' using errcode = '40001';end$$;
 revoke all on function check_radiographer_versions(jsonb),approve_radiographer_leave_atomic(text,uuid,jsonb) from public,anon;
 grant execute on function check_radiographer_versions(jsonb),approve_radiographer_leave_atomic(text,uuid,jsonb) to authenticated;`);
 const before=(await db.query("select oid,proacl,prosecdef,proconfig from pg_proc where oid in ('check_radiographer_versions(jsonb)'::regprocedure,'approve_radiographer_leave_atomic(text,uuid,jsonb)'::regprocedure,'save_department_shift_changes(text,jsonb,jsonb)'::regprocedure,'set_assistant_cancellation(date,text,boolean,uuid)'::regprocedure) order by oid")).rows;
 const migration=await readFile(new URL('../../supabase/migrations/20261227094756_nonretryable_schedule_conflicts.sql',import.meta.url),'utf8');await db.exec(migration);await db.exec(migration);
 assert.deepEqual((await db.query('select oid,proacl,prosecdef,proconfig from pg_proc where oid=any($1::oid[]) order by oid',[before.map(r=>r.oid)])).rows,before);
 const stale=async sql=>assert.rejects(()=>db.query(sql),error=>error.code==='PT409');
 await stale("select check_radiographer_versions('[]')");await stale("select approve_radiographer_leave_atomic('x',null,'[]')");
 const saved=(await db.query("select set_assistant_cancellation('2026-12-27','Fixture',true,null) result")).rows[0].result;
 await stale("select set_assistant_cancellation('2026-12-27','Fixture',false,null)");
 const restored=(await db.query("select set_assistant_cancellation('2026-12-27','Fixture',false,$1) result",[saved.revision])).rows[0].result;assert.equal(restored.cancelled,false);
 // Department optimistic version guard still rejects stale data with PT409 and no mutation.
 const person='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
 const result=(await db.query('select save_department_shift_changes($1,$2,null) result',['physician',JSON.stringify([{personId:person,date:'2026-12-27',expected_rows:[],changes:[{patch:{station:'CT'}}]}])])).rows[0].result;
 await assert.rejects(()=>db.query('select save_department_shift_changes($1,$2,null)',['physician',JSON.stringify([{personId:person,date:'2026-12-27',expected_rows:[],changes:[{patch:{station:'MR'}}]}])]),e=>e.code==='PT409');
 assert.equal((await db.query('select station from doctor_shifts')).rows[0].station,'CT');
 assert.equal((await db.query("select count(*)::int n from pg_proc where oid=any($1::oid[]) and prosrc ~ 'errcode\\s*=\\s*''40001'''",[before.map(r=>r.oid)])).rows[0].n,0);
 console.log('Nonretryable conflict migration passed: real physician and assistant conflicts return PT409; data unchanged; ACLs/search_path/invoker preserved; repeat application safe.');
}finally{await db.close();}
