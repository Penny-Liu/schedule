// Run against an in-memory PostgreSQL only. Install the pinned test dependency
// outside the app: npm install --prefix /tmp/backup-db --ignore-scripts @electric-sql/pglite@0.6.1
// PGLITE_MODULE=/tmp/backup-db/node_modules/@electric-sql/pglite/dist/index.js node scripts/tests/backup-cleanup-local.mjs
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {createBackupTestDatabase} from './backup-test-database.mjs';
const db=await createBackupTestDatabase();
await db.exec(await readFile(new URL('../../supabase/tests/verified_backup_cleanup.sql',import.meta.url),'utf8'));
console.log('PASS: transactional purge, unverified block, snapshot checks, full inventory and authorization regression');
const rpc=async(action,payload={})=>(await db.query('select public.manage_database_backup($1,$2::jsonb) as result',[action,JSON.stringify(payload)])).rows[0].result;
await db.query(`select set_config('request.jwt.claims',$1,false)`,[JSON.stringify({sub:'11111111-1111-4111-8111-111111111111',role:'authenticated'})]);
const expectReject=async(fn,text)=>{await assert.rejects(fn,text);};
let plan=await rpc('plan',{mode:'archive',before:'2026-01-01',categories:['physician']});
await expectReject(()=>rpc('purge',{id:plan.id,confirmation:'確認清除'}),/先下載並核對/);
await expectReject(()=>rpc('plan',{mode:'archive',before:'2026-01-01',categories:['bogus']}),/不支援/);
await expectReject(()=>rpc('plan',{mode:'archive',before:'2999-01-01',categories:['physician']}),/不可晚於/);
// Cross-month cycles move the actual cutoff earlier.
await db.exec(`insert into public.doctors values('doctor','{"2026-11":{"startDate":"2026-10-27","endDate":"2026-11-30"}}');`);
plan=await rpc('plan',{mode:'archive',before:'2026-11-01',categories:['physician']});
assert.equal(plan.effectiveBefore,'2026-10-27');assert.equal(plan.manifest.doctor_shifts.count,0);
await rpc('seal',{id:plan.id});
await db.exec(`update public.doctors set personal_cycles='{}'`);
await expectReject(()=>rpc('purge',{id:plan.id,confirmation:'確認清除'}),/週期已變更/);
console.log('PASS: cross-month protection, changed-cycle rejection, future cutoff rejection');
// Tampered file rejected; changes after verification prevent all deletion.
plan=await rpc('plan',{mode:'archive',before:'2026-11-01',categories:['physician']});
const rows=await rpc('page',{id:plan.id,table:'doctor_shifts',page:0});
await expectReject(()=>rpc('verify_page',{id:plan.id,table:'doctor_shifts',page:0,rows:[{fake:true}]}),/備份內容不符/);
await rpc('verify_page',{id:plan.id,table:'doctor_shifts',page:0,rows});await rpc('seal',{id:plan.id});
await db.exec(`update public.doctor_shifts set note='changed' where id='real-existing'`);
await expectReject(()=>rpc('purge',{id:plan.id,confirmation:'確認清除'}),/資料已變更/);
assert.equal((await db.query('select count(*)::int n from public.doctor_shifts')).rows[0].n,1);
console.log('PASS: tampered file and changed-data rejection without deleting rows');
// Test an exception on the second table rolls back a preceding deletion.
await db.exec(`insert into public.shifts(id,date) values('shift','2020-01-01');insert into public.leaves(id,"endDate") values('leave','2020-01-01');`);
plan=await rpc('plan',{mode:'archive',before:'2026-01-01',categories:['radiographer']});
for(const [table,info] of Object.entries(plan.manifest))for(let page=0;page<info.hashes.length;page++){
 const content=await rpc('page',{id:plan.id,table,page});await rpc('verify_page',{id:plan.id,table,page,rows:content});
}
await rpc('seal',{id:plan.id});
await db.exec(`create table public.cleanup_cascade_fixture(shift_id text references public.shifts(id) on delete cascade);`);
await expectReject(()=>rpc('purge',{id:plan.id,confirmation:'確認清除'}),/連動刪除/);
await db.exec('drop table public.cleanup_cascade_fixture;');
await db.exec(`create table public.cleanup_rollback_fixture(shift_id text references public.shifts(id));insert into public.cleanup_rollback_fixture values('shift');`);
await expectReject(()=>rpc('purge',{id:plan.id,confirmation:'確認清除'}),/foreign key constraint/);
assert.equal((await db.query('select count(*)::int n from public.leaves')).rows[0].n,1);
assert.equal((await db.query('select count(*)::int n from public.shifts')).rows[0].n,1);
console.log('PASS: multi-table deletion failure rolls back all tables');
await db.exec('drop table public.cleanup_rollback_fixture;');
const result=await rpc('purge',{id:plan.id,confirmation:'確認清除'});assert.equal(result.deleted.shifts,1);
await expectReject(()=>rpc('purge',{id:plan.id,confirmation:'確認清除'}),/作業已失效/);
// Page boundaries and expired/foreign receipts are checked on the server.
await db.exec(`insert into public.doctor_shifts(id,date) select 'page-'||n,'2020-01-01'::date from generate_series(1,501) n;`);
plan=await rpc('plan',{mode:'archive',before:'2026-01-01',categories:['physician']});
assert.equal(plan.manifest.doctor_shifts.count,501);assert.equal(plan.manifest.doctor_shifts.hashes.length,2);
let verifiedCount=0;
for(let page=0;page<2;page++){
 const rows=await rpc('page',{id:plan.id,table:'doctor_shifts',page});verifiedCount+=rows.length;
 if(page===0)await expectReject(()=>rpc('verify_page',{id:plan.id,table:'doctor_shifts',page,rows:[{id:'tampered'}]}),/內容不符/);
 await rpc('verify_page',{id:plan.id,table:'doctor_shifts',page,rows});
}
assert.equal(verifiedCount,501);await rpc('seal',{id:plan.id});
await db.exec(`insert into public.users values('other','33333333-3333-4333-8333-333333333333','SYSTEM_ADMIN',true,true,'{}');`);
await db.query(`select set_config('request.jwt.claims',$1,false)`,[JSON.stringify({sub:'33333333-3333-4333-8333-333333333333',role:'authenticated'})]);
await expectReject(()=>rpc('purge',{id:plan.id,confirmation:'確認清除'}),/作業已失效/);
await db.query(`select set_config('request.jwt.claims',$1,false)`,[JSON.stringify({sub:'11111111-1111-4111-8111-111111111111',role:'authenticated'})]);
await db.query(`update maintenance.backup_jobs set expires_at=now()-interval '1 second' where id=$1`,[plan.id]);
await expectReject(()=>rpc('purge',{id:plan.id,confirmation:'確認清除'}),/作業已失效/);
console.log('PASS: 500-row boundaries, file tampering, receipt ownership and expiry');
// Ordinary authenticated clients cannot read receipts or forge a direct call.
await db.exec(`set role authenticated;`);
await expectReject(()=>db.query('select * from maintenance.backup_jobs'),/permission denied/);
await db.query(`select set_config('request.jwt.claims',$1,false)`,[JSON.stringify({sub:'22222222-2222-4222-8222-222222222222',role:'authenticated'})]);
await expectReject(()=>rpc('plan',{mode:'full'}),/僅系統管理員/);
console.log('PASS: one-time receipt, direct-table denial, non-admin denial');
await db.close();
