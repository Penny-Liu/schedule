import assert from 'node:assert/strict';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import net from 'node:net';
// Starts a disposable native PostgreSQL cluster. No production URL or credentials are accepted.
if(!process.env.NATIVE_PG_MODULE)throw new Error('Set NATIVE_PG_MODULE to embedded-postgres/dist/index.js');
const {default:EmbeddedPostgres}=await import(pathToFileURL(resolve(process.env.NATIVE_PG_MODULE)).href);
const port=await new Promise((resolve,reject)=>{const probe=net.createServer();probe.on('error',reject);probe.listen(0,'127.0.0.1',()=>{const port=probe.address().port;probe.close(()=>resolve(port));});});
const directory=await mkdtemp(join(tmpdir(),'schedule-concurrency-'));
const cluster=new EmbeddedPostgres({databaseDir:join(directory,'db'),port,user:'postgres',password:'local-fixture-only',persistent:false,createPostgresUser:false,postgresFlags:['-h','127.0.0.1','-k',directory],onLog:()=>{},onError:message=>{if(String(message).includes('FATAL'))process.stderr.write(String(message));}});
const clients=[];let started=false;
const report=[];
try{
 await cluster.initialise();await cluster.start();started=true;
 const client=async()=>{const c=cluster.getPgClient('postgres','127.0.0.1');c.on('error',()=>{});await c.connect();clients.push(c);return c;};
 const observer=await client(),a=await client(),b=await client();
 await observer.query(await readFile(new URL('./department-fixture.sql',import.meta.url),'utf8'));
 await observer.query(await readFile(new URL('../../supabase/migrations/20261212091026_department_versioned_writes.sql',import.meta.url),'utf8'));
 await observer.query(`grant usage on schema public,auth to authenticated;grant select,insert,update,delete on all tables in schema public to authenticated;
 alter table doctor_shifts enable row level security;alter table health_mgmt_shifts enable row level security;
 create policy fixture_doc on doctor_shifts for all to authenticated using(true) with check(true);create policy fixture_hm on health_mgmt_shifts for all to authenticated using(true) with check(true);`);
 await a.query(`set role authenticated;select set_config('test.actor','11111111-1111-4111-8111-111111111111',false)`);
 await b.query(`set role authenticated;select set_config('test.actor','22222222-2222-4222-8222-222222222222',false)`);
 const pid=(await b.query('select pg_backend_pid() pid')).rows[0].pid;
 const pause=()=>new Promise(resolve=>setTimeout(resolve,15));
 async function blocked(){const deadline=Date.now()+3500;while(Date.now()<deadline){const r=await observer.query('select wait_event_type from pg_stat_activity where pid=$1',[pid]);if(r.rows[0]?.wait_event_type==='Lock')return;await pause();}throw Error('No actual lock wait');}
 const settle=p=>p.then(value=>({value}),error=>({error}));
 const A='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',B='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',day='2026-12-15';
 const rows=async module=>(await observer.query(`select to_jsonb(s) row from ${module==='physician'?'doctor_shifts':'health_mgmt_shifts'} s order by id`)).rows.map(r=>r.row);
 const group=(personId,reviewed,changes)=>({personId,date:day,expected_rows:reviewed.filter(r=>(r.doctor_id||r.userId)===personId&&r.date===day).map(({id,revision})=>({id,revision})),changes});
 const save=async(c,module,groups,scope=null)=>(await c.query('select save_department_shift_changes($1,$2,$3) result',[module,JSON.stringify(groups),scope?JSON.stringify(scope):null])).rows[0].result;
 for(const module of ['health_mgmt','physician']){
  await observer.query('truncate health_mgmt_shifts,doctor_shifts');
  const fresh=group(A,[],[{patch:{station:'H'}}]);
  await a.query('begin');await save(a,module,[fresh]);let loser=settle(save(b,module,[fresh]));await blocked();await a.query('commit');let outcome=await loser;assert.equal(outcome.error?.code,'40001');assert.equal((await rows(module)).length,1);report.push(module+': absent-row competition yields one winner');
  const current=await rows(module),g=group(A,current,[{id:current[0].id,patch:{station:'HA'}}]);
  await a.query('begin');await save(a,module,[g]);loser=settle(save(b,module,[g]));await blocked();await a.query('commit');outcome=await loser;assert.equal(outcome.error?.code,'40001');report.push(module+': stale edit rejected after real lock wait');
  const latest=await rows(module),retry=group(A,latest,[{id:latest[0].id,patch:{station:'G'}}]);
  await a.query('begin');await save(a,module,[retry]);loser=settle(save(b,module,[retry]));await blocked();await a.query('rollback');outcome=await loser;assert(!outcome.error);assert.equal((await rows(module))[0].station,'G');report.push(module+': waiting editor succeeds after first transaction rollback');
 }
 // Range clear also locks absent doctor/day entries, so a newly inserted doctor cannot escape its snapshot.
 await observer.query('truncate doctor_shifts');await save(a,'physician',[group(A,[],[{patch:{station:'CT'}}])]);let current=await rows('physician');
 const scope={from:day,to:day,expected_rows:current.map(({id,revision})=>({id,revision}))};
 await a.query('begin');await save(a,'physician',[group(B,[],[{patch:{station:'MR'}}])]);
 const loser=settle(save(b,'physician',[group(A,current,current.map(s=>({id:s.id,delete:true})))],scope));await blocked();await a.query('commit');const outcome=await loser;assert.equal(outcome.error?.code,'40001');assert.equal((await rows('physician')).length,2);report.push('physician range clear: concurrent new doctor rejects whole clear');
 console.log(JSON.stringify({postgres:(await observer.query('show server_version')).rows[0].server_version,independent_accounts:2,real_connections:3,passed:report},null,2));
}finally{
 await Promise.allSettled(clients.map(c=>c.end()));
 if(started)await cluster.stop();
 await rm(directory,{recursive:true,force:true});
}
