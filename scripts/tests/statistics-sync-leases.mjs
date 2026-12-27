import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {resolve} from 'node:path';import {pathToFileURL} from 'node:url';
if(!process.env.PGLITE_MODULE)throw Error('PGLITE_MODULE required; local only');
const {PGlite}=await import(pathToFileURL(resolve(process.env.PGLITE_MODULE)).href),db=new PGlite();
try{
 await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create table source_writes(module text,day date,rows jsonb);
 create function sync_statistics_snapshot_day(p_module text,p_date date,p_rows jsonb,p_captured_at timestamptz) returns text language plpgsql set search_path='' as $$begin insert into public.source_writes values(p_module,p_date,p_rows);return 'changed';end$$;
 grant insert,select on source_writes to service_role;revoke all on function sync_statistics_snapshot_day(text,date,jsonb,timestamptz) from public;grant execute on function sync_statistics_snapshot_day(text,date,jsonb,timestamptz) to service_role;`);
 const sql=await readFile(new URL('../../supabase/migrations/20261227144605_statistics_sync_range_leases.sql',import.meta.url),'utf8');await db.exec(sql);await db.exec(sql);
 const A='11111111-1111-4111-8111-111111111111',B='22222222-2222-4222-8222-222222222222',C='33333333-3333-4333-8333-333333333333',days=['2026-11-30','2026-12-01'];
 const action=async(a,owner,requested=null,module='health_mgmt',dates=days)=>(await db.query('select statistics_sync_lease($1,$2,$3,$4,$5) v',[a,module,owner,dates,requested])).rows[0].v;
 const write=async(owner,started,day=days[0],rows=[])=>db.query('select sync_statistics_snapshot_day_leased($1,$2,$3,$4,$5)',['health_mgmt',day,JSON.stringify(rows),started,owner]);
 await db.exec('set role service_role');const first=await action('claim',A);assert.equal(first.state,'acquired');
 const second=await action('claim',B),third=await action('claim',C);assert.equal(second.state,'busy');assert.equal(third.state,'busy');
 assert.equal((await action('claim',B,null,'exam_duration')).state,'acquired'); // modules independent
 await write(A,first.started_at);await assert.rejects(()=>write(B,first.started_at),/失效/);await assert.rejects(()=>write(A,first.started_at,'2026-12-02'),/範圍/);
 await action('complete',A);
 // Earlier source check cannot satisfy a later correction request.
 const followup=await action('claim',B,second.requested_at);assert.equal(followup.state,'acquired');await write(B,followup.started_at,days[1],[]);await action('complete',B);
 // One newer successful follow-up can cover another already waiting identical request.
 assert.equal((await action('claim',C,third.requested_at)).state,'joined');
 const different=(await db.query('select statistics_sync_lease($1,$2,$3,$4,$5,$6) v',['claim','health_mgmt',C,days,third.requested_at,'different-algorithm'])).rows[0].v;assert.equal(different.state,'acquired');await action('release',C);
 const D='44444444-4444-4444-8444-444444444444';
 assert.equal((await action('claim',D,third.requested_at,'health_mgmt',[days[1],'2026-12-02'])).state,'acquired');await action('release',D);
 // A new correction always obtains a fresh read; no completed-result TTL.
 const fresh=await action('claim',C);assert.equal(fresh.state,'acquired');
 await db.exec("reset role;update statistics_internal.sync_leases set expires_at=clock_timestamp()-interval '1 second' where module='health_mgmt';set role service_role");
 const next=await action('claim',A);assert.equal(next.state,'acquired');await assert.rejects(()=>write(C,fresh.started_at),/失效/);await write(A,next.started_at);await action('release',A);
 for(const role of ['authenticated','anon']){await db.exec(`reset role;set role ${role}`);await assert.rejects(()=>action('claim',A),/permission denied/);await assert.rejects(()=>db.query('select * from statistics_internal.sync_leases'),/permission denied/);}
 await db.exec('reset role');assert.equal((await db.query('select count(*)::int n from source_writes')).rows[0].n,3);
 console.log('Sync lease SQL passed: service-only, module independence, busy queue, fresh correction reads, safe completed joins, expired-owner fencing and empty-day commits.');
}finally{await db.close();}
