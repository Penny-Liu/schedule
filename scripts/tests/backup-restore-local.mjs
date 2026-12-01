// PGLITE_MODULE=/tmp/backup-db/node_modules/@electric-sql/pglite/dist/index.js node scripts/tests/backup-restore-local.mjs
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createBackupTestDatabase} from './backup-test-database.mjs';
const db=await createBackupTestDatabase();
await db.exec(await readFile(new URL('../../supabase/migrations/20261201142309_verified_backup_restore.sql',import.meta.url),'utf8'));
await db.query(`select set_config('request.jwt.claims',$1,false)`,[JSON.stringify({sub:'11111111-1111-4111-8111-111111111111',role:'authenticated'})]);
const backup=async(action,payload={})=>(await db.query('select public.manage_database_backup($1,$2::jsonb) as result',[action,JSON.stringify(payload)])).rows[0].result;
const restore=async(action,payload={})=>(await db.query('select public.manage_database_restore($1,$2::jsonb) as result',[action,JSON.stringify(payload)])).rows[0].result;
await db.exec(`
 insert into public.doctors values('doctor','{}');
 alter table public.doctor_shifts add constraint restore_doctor_fk foreign key(doctor_id) references public.doctors(id);
 alter table public.users add column display_name text default 'original';
 create table public.restore_parent(id text primary key,value text);
 create table public.restore_child(a text,b text,parent text references public.restore_parent(id),primary key(a,b));
 create table public.restore_identity(id bigint generated always as identity primary key,value text);
 create table public.restore_generated(a int primary key,b int generated always as (a*2) stored);
 insert into public.restore_parent values('parent','original');insert into public.restore_child values('a','b','parent');
 insert into public.restore_identity(value) values('identity');insert into public.restore_generated(a) values(7);
`);
const plan=await backup('plan',{mode:'full'}),tables={};
for(const [table,entry] of Object.entries(plan.manifest)){
 tables[table]=[];
 for(let page=0;page<entry.hashes.length;page++)tables[table].push(...await backup('page',{id:plan.id,table,page}));
}
// A saved file remains restorable after its old 24-hour cleanup receipt is gone.
await db.exec(`delete from maintenance.backup_jobs;delete from public.restore_child;delete from public.restore_parent;delete from public.doctor_shifts;delete from public.doctors;delete from public.restore_identity;delete from public.restore_generated;update public.users set display_name='newer edit';`);
const prepare=()=>restore('prepare',{format:'schedule-business-backup',version:1,createdAt:plan.createdAt,manifest:plan.manifest});
const stage=async()=>{
 const receipt=await prepare();
 for(const [table,entry] of Object.entries(plan.manifest))for(let page=0;page<entry.hashes.length;page++)await restore('upload',{id:receipt.id,table,page,rows:tables[table].slice(page*500,(page+1)*500)});
 return receipt;
};
let job=await prepare();
await assert.rejects(()=>restore('preview',{id:job.id}),/尚未完整上傳/);
await assert.rejects(()=>restore('restore',{id:job.id,confirmation:'確認還原'}),/先完成還原預覽/);
const changed=tables.doctor_shifts.map(r=>({...r,note:'tampered'}));
await assert.rejects(()=>restore('upload',{id:job.id,table:'doctor_shifts',page:0,rows:changed}),/毀損或被修改/);
job=await stage();
const preview=await restore('preview',{id:job.id});
assert.equal(preview.tables.doctor_shifts.missing,1);assert.equal(preview.tables.users.existing,1);
const result=await restore('restore',{id:job.id,confirmation:'確認還原'});
assert.equal(result.tables.doctor_shifts.inserted,1);assert.equal(result.tables.users.inserted,0);
assert.equal((await db.query(`select display_name from public.users where id='admin'`)).rows[0].display_name,'newer edit');
assert.equal((await db.query('select b from public.restore_generated')).rows[0].b,14);
await db.exec(`insert into public.restore_identity(value) values('next');`);
assert.equal((await db.query('select count(distinct id)::int n from public.restore_identity')).rows[0].n,2);
await assert.rejects(()=>restore('restore',{id:job.id,confirmation:'確認還原'}),/作業已失效/);
assert.equal((await db.query('select count(*)::int n from maintenance.restore_chunks')).rows[0].n,0);
console.log('PASS: expired backup receipt, full-file staging, FK order, composite keys, generated/identity columns, preserve newer edits, one-time restore and staging cleanup');
// Restore remains atomic even if a constraint rejects a table after earlier inserts.
await db.exec(`delete from public.restore_child;delete from public.restore_parent;delete from public.doctor_shifts;alter table public.restore_child add constraint restore_failure check(a<>'a');`);
job=await stage();await restore('preview',{id:job.id});
await assert.rejects(()=>restore('restore',{id:job.id,confirmation:'確認還原'}),/restore_failure/);
assert.equal((await db.query('select count(*)::int n from public.doctor_shifts')).rows[0].n,0);
assert.equal((await db.query('select count(*)::int n from public.restore_parent')).rows[0].n,0);
console.log('PASS: failed restore rolls back every earlier table');
await db.exec('alter table public.restore_child drop constraint restore_failure;');
// Another client creates a record after preview; its value must survive.
await db.exec(`insert into public.doctor_shifts values('real-existing','2026-10-31','doctor','遠班','concurrent new value');`);
const concurrent=await restore('restore',{id:job.id,confirmation:'確認還原'});
assert.equal(concurrent.tables.doctor_shifts.skipped,1);
assert.equal((await db.query(`select note from public.doctor_shifts where id='real-existing'`)).rows[0].note,'concurrent new value');
console.log('PASS: concurrent inserts after preview are preserved');
job=await stage();await restore('cancel',{id:job.id});
assert.equal((await db.query('select count(*)::int n from maintenance.restore_chunks')).rows[0].n,0);
// Upload jobs are isolated per administrator and expire independently of files.
job=await prepare();
await db.exec(`insert into public.users (id,auth_user_id,role,is_active,"isActive",personal_cycles) values('other-admin','33333333-3333-4333-8333-333333333333','SYSTEM_ADMIN',true,true,'{}');`);
await db.query(`select set_config('request.jwt.claims',$1,false)`,[JSON.stringify({sub:'33333333-3333-4333-8333-333333333333',role:'authenticated'})]);
await assert.rejects(()=>restore('preview',{id:job.id}),/作業已失效/);
await db.query(`select set_config('request.jwt.claims',$1,false)`,[JSON.stringify({sub:'11111111-1111-4111-8111-111111111111',role:'authenticated'})]);
await db.query(`update maintenance.restore_jobs set expires_at=now()-interval '1 second' where id=$1`,[job.id]);
await assert.rejects(()=>restore('preview',{id:job.id}),/作業已失效/);
await db.exec('set role authenticated;');
await backup('plan',{mode:'archive',before:'1000-01-01',categories:['physician']});
console.log('PASS: receipt ownership/expiry and authenticated administrator backup access');
await assert.rejects(()=>db.query('select * from maintenance.restore_chunks'),/permission denied/);
await db.query(`select set_config('request.jwt.claims',$1,false)`,[JSON.stringify({sub:'22222222-2222-4222-8222-222222222222',role:'authenticated'})]);
await assert.rejects(()=>prepare(),/僅系統管理員/);
console.log('PASS: cancelled upload cleanup, staging access denied, non-admin restore denied');
await db.close();
