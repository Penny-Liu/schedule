// Isolated in-memory PostgreSQL only. Does not connect to Supabase.
import {readFile} from 'node:fs/promises';import {resolve} from 'node:path';import {pathToFileURL} from 'node:url';import assert from 'node:assert/strict';
if(!process.env.PGLITE_MODULE)throw new Error('PGLITE_MODULE is required; no production connections are supported.');
const {PGlite}=await import(pathToFileURL(resolve(process.env.PGLITE_MODULE)).href);const db=new PGlite();
try{
 await db.exec(`create role authenticated;create role anon;create schema auth;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to authenticated,anon;
 create table public.radiographer_exam_duration_daily(exam_date date,radiographer_id text,radiographer_name text,category text,exam_name text,location text,resource_name text,total_count int,valid_count int,missing_time_count int,invalid_time_count int,zero_count int,negative_count int,shared_interval_count int,duplicate_count int,outlier_count int,missing_staff_count int,duration_histogram jsonb,algorithm text,synced_at timestamptz,metric_scope text,claustrophobia_count int);
 insert into public.radiographer_exam_duration_daily select case when i<=500 then '2026-11-30'::date else '2026-12-01'::date end,'staff-'||lpad(i::text,5,'0'),'人員'||i,'MR','MR大男',case when i=1006 then '大直' else '北投' end,'MR',3,3,1,2,0,0,0,0,0,0,'{"600":1,"1800":2}','actual-flow-v4','2026-12-02T00:00:00Z','flow',1 from generate_series(1,1006)i;
 alter table public.radiographer_exam_duration_daily enable row level security;grant select on public.radiographer_exam_duration_daily to authenticated;
 create policy campus_read on public.radiographer_exam_duration_daily for select to authenticated using(location='北投');`);
 await db.exec(await readFile(new URL('../../supabase/migrations/20261227035820_compact_exam_duration_reads.sql',import.meta.url),'utf8'));
 await db.exec("set role authenticated;set request.jwt.claim.sub='11111111-1111-4111-8111-111111111111'");
 const read=async(mode,offset=0)=> (await db.query('select public.get_exam_duration_rows_compact($1,$2,$3,null,null,$4,1000) as data',['2026-11-30','2026-12-01',mode,offset])).rows[0].data;
 for(const mode of ['summary','quality']){
  const page=await read(mode),next=await read(mode,1000);assert.equal(page.rows.length,1000);assert.equal(next.rows.length,5);
  const contract=await import(new URL('../../services/compactExamDuration.ts',import.meta.url));
  assert.deepEqual(page.columns,mode==='summary'?contract.durationCompactSummary:contract.durationCompactQuality);
  const columns=page.columns;
  const expected=(await db.query(`select to_jsonb(r) as row from (select ${columns.join(',')} from public.radiographer_exam_duration_daily order by exam_date,metric_scope,radiographer_id,category,exam_name,location,resource_name,radiographer_name)r`)).rows.map(result=>result.row);
  const decoded=[...page.rows,...next.rows].map(values=>Object.fromEntries(columns.map((column,index)=>[column,values[index]])));
  assert.deepEqual(decoded,expected);assert(!decoded.some(row=>row.location==='大直'));
  const oldBytes=Buffer.byteLength(JSON.stringify(expected.slice(0,1000))),newBytes=Buffer.byteLength(JSON.stringify(page));assert(newBytes<oldBytes);
  console.log(`PASS ${mode}: exact rows/values over >1000 rows and cross-month range; fixture wire bytes ${oldBytes} -> ${newBytes}.`);
 }
 const filtered=(await db.query("select public.get_exam_duration_rows_compact('2026-11-30','2026-12-01','summary',array['人員501'],array['flow'],0,1000) as data")).rows[0].data;assert.equal(filtered.rows.length,1);
 await assert.rejects(db.query("select public.get_exam_duration_rows_compact('2026-12-02','2026-11-30')"),error=>error.code==='22023');
 await db.exec('reset role;set role anon');await assert.rejects(db.query("select public.get_exam_duration_rows_compact('2026-11-30','2026-12-01')"),error=>error.code==='42501');await db.exec('reset role');
 const definition=(await db.query("select prosecdef,proconfig from pg_proc where proname='get_exam_duration_rows_compact'")).rows[0];assert.equal(definition.prosecdef,false);assert(definition.proconfig.some(value=>value.includes('search_path')));
 console.log('PASS: staff/scope filter, RLS, invalid ranges, anonymous denial, security invoker and fixed search_path.');
}finally{await db.close();}
