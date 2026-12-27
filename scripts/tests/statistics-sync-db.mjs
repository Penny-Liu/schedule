// Isolated PostgreSQL regression: no production connection or credentials.
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const {PGlite}=await import(pathToFileURL(process.argv[2]).href);
const db=new PGlite();
await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
create schema auth;create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
grant usage on schema auth to authenticated;grant execute on function auth.uid() to authenticated;
create table public.users(auth_user_id uuid,role text,is_active boolean,"isActive" boolean,permissions text[],health_mgmt_location text);
grant select on public.users to authenticated;
insert into public.users values('00000000-0000-0000-0000-000000000001','HM_STAFF',true,true,'{}','大直');
insert into public.users values('00000000-0000-0000-0000-000000000002','RADIOGRAPHER',true,true,'{workload_stats_view}',null);`);
for(const file of ['20261105001014_add_radiographer_exam_duration.sql','20261105063706_add_exam_duration_flow_scope.sql','20261105114200_add_exam_duration_allocation_scope.sql','20261105114556_add_exam_duration_source_flows.sql','20261105122534_fix_mr_complete_duration_sessions.sql','20261106001005_preserve_exam_duration_algorithm_version.sql','20261106095501_add_exam_duration_care_counts.sql','20261113001955_add_health_mgmt_load_snapshots.sql','20261210134548_optimize_statistics_snapshot_sync.sql']){
 await db.exec(await readFile(new URL('../../supabase/migrations/'+file,import.meta.url),'utf8'));
}
// Reapplying the DDL must preserve existing schema/data and permissions.
await db.exec(await readFile(new URL('../../supabase/migrations/20261210134548_optimize_statistics_snapshot_sync.sql',import.meta.url),'utf8'));
const query=async(sql,params=[])=> (await db.query(sql,params)).rows;
const call=async(name,params)=> (await query(`select public.${name}(${params.map((_,i)=>'$'+(i+1)).join(',')}) result`,params))[0].result;
const day='2026-11-20',t1='2026-12-01T01:00:00Z',t2='2026-12-01T02:00:00Z',t3='2026-12-01T03:00:00Z',t4='2026-12-01T04:00:00Z';
const hm={exam_date:day,location:'大直',counts:{consult:1},customer_count:1,source_count:1,unmapped_count:0,missing_identity_count:0,fallback_identity_count:0,items:[{name:'甲',kind:'mapped'},{name:'乙',kind:'mapped'}],algorithm:'hm-slots-v1',synced_at:t1};
const duration={exam_date:day,metric_scope:'flow',radiographer_id:'r1',radiographer_name:'同仁',category:'MR',exam_name:'MR大男',location:'北投',resource_name:'MR',total_count:1,valid_count:1,missing_time_count:0,invalid_time_count:0,zero_count:0,negative_count:0,shared_interval_count:0,duplicate_count:0,outlier_count:0,missing_staff_count:0,duration_histogram:{'4500':1},algorithm:'actual-flow-v4',synced_at:t1,claustrophobia_count:0};
await db.exec('set role service_role');
for(const [module,base,table,marker]of [['health_mgmt',hm,'health_mgmt_load_daily','health_mgmt_load_sync_days'],['exam_duration',duration,'radiographer_exam_duration_daily','radiographer_exam_duration_sync_days']]){
 const write=(rows,time)=>call('sync_statistics_snapshot_day',[module,day,JSON.stringify(rows),time]);
 const attempt=(time,status)=>call('record_statistics_sync_attempt',[module,[day],time,status]);
 await attempt(t1,'running');assert.equal(await write([base],t1),'changed');
 const before=await query(`select ctid::text id,synced_at::text stamp from public.${table} where exam_date=$1`,[day]);
 const markerBefore=await query(`select ctid::text id,synced_at::text stamp from public.${marker} where exam_date=$1`,[day]);
 await attempt(t2,'running');
 const unchanged={...base,synced_at:t2};if(module==='health_mgmt')unchanged.items=[...base.items].reverse();
 assert.equal(await write([unchanged],t2),'unchanged');
 assert.deepEqual(await query(`select ctid::text id,synced_at::text stamp from public.${table} where exam_date=$1`,[day]),before);
 assert.deepEqual(await query(`select ctid::text id,synced_at::text stamp from public.${marker} where exam_date=$1`,[day]),markerBefore);
 let state=(await query('select * from public.statistics_sync_status where module=$1',[module]))[0];
 assert.equal(state.status,'success');assert.equal(state.content_changed,false);assert.ok(state.checked_at);
 // Even an unchanged newer check blocks an older run (content timestamps did not advance).
 assert.equal(await write([{...base,algorithm:module==='health_mgmt'?'hm-slots-v1':'actual-flow-v3'}],t1),'stale');
 await attempt(t1,'failed');assert.equal((await query('select status from public.statistics_sync_status where module=$1',[module]))[0].status,'success');
 // Same-run failure after a partial range must not relabel its successful day.
 await attempt(t2,'failed');assert.equal((await query('select status from public.statistics_sync_status where module=$1',[module]))[0].status,'success');
 // Source failure preserves the previous snapshot and last successful check.
 await attempt(t3,'running');await attempt(t3,'failed');
 assert.deepEqual(await query(`select ctid::text id,synced_at::text stamp from public.${table} where exam_date=$1`,[day]),before);
 assert.equal((await query('select status from public.statistics_sync_status where module=$1',[module]))[0].status,'failed');
 // A material change, including care-note changes, is written.
 const updated=module==='health_mgmt'?{...base,counts:{consult:2}}:{...base,claustrophobia_count:1};
 assert.equal(await write([updated],t4),'changed');
 // Empty days are success markers; second empty check does not rewrite them.
 assert.equal(await write([],'2026-12-01T05:00:00Z'),'changed');
 const zero=await query(`select synced_at::text stamp from public.${marker} where exam_date=$1`,[day]);
 assert.equal(await write([],'2026-12-01T06:00:00Z'),'unchanged');
 assert.deepEqual(await query(`select synced_at::text stamp from public.${marker} where exam_date=$1`,[day]),zero);
 assert.equal((await query(`select count(*)::int n from public.${table} where exam_date=$1`,[day]))[0].n,0);
 // Bad input cannot delete a good prior day or mark it successful.
 assert.equal(await write([base],'2026-12-01T07:00:00Z'),'changed');
 const saved=await query(`select to_jsonb(t) data from public.${table} t where exam_date=$1`,[day]);
 await attempt('2026-12-01T08:00:00Z','running');
 await assert.rejects(()=>write([{...base,exam_date:'2026-11-21'}],'2026-12-01T08:00:00Z'));
 const invalid=module==='health_mgmt'?{...base,customer_count:-1}:{...base,valid_count:2};
 await assert.rejects(()=>write([invalid],'2026-12-01T08:00:00Z')); // Fails after DELETE: transaction must restore the old rows.
 assert.deepEqual(await query(`select to_jsonb(t) data from public.${table} t where exam_date=$1`,[day]),saved);
 await attempt('2026-12-01T08:00:00Z','failed');
}
// A first-time failed date has no success marker; it is never a zero-result day.
await call('record_statistics_sync_attempt',['health_mgmt',['2026-11-21'],t1,'failed']);
assert.equal((await query("select count(*)::int n from public.health_mgmt_load_sync_days where exam_date='2026-11-21'"))[0].n,0);
await db.exec('reset role');
await db.exec(await readFile(new URL('../../supabase/migrations/20261227144605_statistics_sync_range_leases.sql',import.meta.url),'utf8'));
await db.exec('set role service_role');
for(const [module,base,table] of [['health_mgmt',hm,'health_mgmt_load_daily'],['exam_duration',duration,'radiographer_exam_duration_daily']]){
 const owner='11111111-1111-4111-8111-111111111111';
 const lease=await call('statistics_sync_lease',['claim',module,owner,[day],null]);assert.equal(lease.state,'acquired');
 await call('record_statistics_sync_attempt',[module,[day],lease.started_at,'running']);
 const commit=rows=>call('sync_statistics_snapshot_day_leased',[module,day,JSON.stringify(rows),lease.started_at,owner]);
 assert.ok(['changed','unchanged'].includes(await commit([{...base,synced_at:lease.started_at}])));
 const before=await query(`select to_jsonb(t) data from public.${table} t where exam_date=$1`,[day]);
 const invalid=module==='health_mgmt'?{...base,customer_count:-1}:{...base,valid_count:2};
 await assert.rejects(()=>commit([invalid]));assert.deepEqual(await query(`select to_jsonb(t) data from public.${table} t where exam_date=$1`,[day]),before);
 assert.equal(await commit([]),'changed');assert.equal((await query(`select count(*)::int n from public.${table} where exam_date=$1`,[day]))[0].n,0);
 assert.equal(await commit([{...base,synced_at:lease.started_at}]),'changed');
 await call('statistics_sync_lease',['complete',module,owner,[day],null]);
}
await db.exec('reset role');
// Least privilege and RLS scope; no authenticated write/RPC access.
for(const role of ['anon','authenticated']){
 assert.equal((await query("select has_function_privilege($1,'public.sync_statistics_snapshot_day(text,date,jsonb,timestamptz)','EXECUTE') allowed",[role]))[0].allowed,false);
 assert.equal((await query("select has_table_privilege($1,'public.statistics_sync_status','UPDATE') allowed",[role]))[0].allowed,false);
}
await db.exec("set role authenticated;set request.jwt.claim.sub='00000000-0000-0000-0000-000000000001'");
assert.ok((await query('select module from public.statistics_sync_status')).every(row=>row.module==='health_mgmt'));
assert.equal((await query('select count(*)::int n from public.statistics_sync_status'))[0].n,2);
await db.exec("set request.jwt.claim.sub='00000000-0000-0000-0000-000000000002'");
assert.deepEqual((await query('select module from public.statistics_sync_status')).map(row=>row.module),['exam_duration']);
await db.exec("set request.jwt.claim.sub='00000000-0000-0000-0000-000000000003'");
assert.equal((await query('select count(*)::int n from public.statistics_sync_status'))[0].n,0);
await db.close();
console.log('Isolated PostgreSQL passed: unchanged rows and markers preserved, reordered items, care updates, zero days, failed reads, partial success, stale runs, invalid-input rollback, RLS and service-only writes.');
