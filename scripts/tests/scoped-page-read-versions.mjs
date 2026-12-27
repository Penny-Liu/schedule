import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {resolve} from 'node:path';import {pathToFileURL} from 'node:url';
if(!process.env.PGLITE_MODULE)throw Error('PGLITE_MODULE required; local only');
const {PGlite}=await import(pathToFileURL(resolve(process.env.PGLITE_MODULE)).href),db=new PGlite();
try{
 await db.exec(`create role anon;create role authenticated;create table shifts(id text,date text,person text);alter table shifts enable row level security;grant select on shifts to authenticated;
 create policy limited on shifts for select to authenticated using(person='visible');create table leaves(id text,"endDate" text);grant select on leaves to authenticated;create table radiographer_workload(id text,year int,month int);grant select on radiographer_workload to authenticated;
 insert into shifts values('a','2026-11-30','visible'),('b','2026-12-01','hidden');insert into leaves values('leave','2026-12-15');insert into radiographer_workload values('nov',2026,11),('dec',2026,12),('jan',2027,1);`);
 await db.exec(await readFile(new URL('../../supabase/migrations/20261227144600_scoped_page_read_versions.sql',import.meta.url),'utf8'));
 const version=async(table,start='2026-11-27',end='2026-12-31')=>(await db.query('select get_page_read_versions($1,$2,$3) v',[[table],start,end])).rows[0].v[table];
 await db.exec('set role authenticated');const original=await version('shifts');assert.match(original,/^[a-f0-9]{32}$/);
 await db.exec("reset role;update shifts set id='hidden-change' where person='hidden';set role authenticated");assert.equal(await version('shifts'),original);
 await db.exec("reset role;delete from shifts where id='a';set role authenticated");assert.notEqual(await version('shifts'),original);
 assert.equal(await version('shifts'),await version('shifts','2027-01-01','2027-01-31')); // both empty under RLS
 const nov=await version('radiographer_workload','2026-11-01','2026-11-30');assert.notEqual(await version('radiographer_workload'),nov);
 await assert.rejects(()=>version('users'),/Unsupported/);await assert.rejects(()=>version('shifts','2026-12-31','2026-11-01'),/Invalid/);
 await db.exec('reset role;set role anon');await assert.rejects(()=>version('shifts'),/permission denied/);
 console.log('Scoped versions SQL passed: invoker/RLS, deletes, cross-month workload range, invalid scopes and anonymous denial.');
}finally{await db.close();}
