// Isolated PostgreSQL only. No network connection or production credentials are used.
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const {PGlite}=await import(pathToFileURL(process.argv[2]).href);
const migration=await readFile(new URL('../../supabase/migrations/20261210125547_enable_active_schedule_realtime.sql',import.meta.url),'utf8');
const tables=['settings','doctors','doctor_shifts','health_mgmt_staff','health_mgmt_shifts','leaves','anesthesia_staff','anesthesia_shifts','meeting_room_bookings','cloud_schedule_entries','administrative_staff','administrative_shifts'];
async function fixture(broken){
 const db=new PGlite();
 for(const table of [...tables,'shifts','exam_duration_standards','users','operation_logs']){
  await db.exec(`create table public.${table}(id integer primary key);insert into public.${table} values(1);`);
  if(table!==broken)await db.exec(`alter table public.${table} enable row level security;`);
 }
 await db.exec('create publication supabase_realtime for table public.shifts,public.exam_duration_standards;');return db;
}
const db=await fixture();
await db.exec(migration);await db.exec(migration);
const result=await db.query("select tablename from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' order by tablename");
assert.deepEqual(result.rows.map(row=>row.tablename),[...tables,'shifts','exam_duration_standards'].sort());
for(const table of tables)assert.equal((await db.query(`select count(*)::integer count from public.${table}`)).rows[0].count,1);
await db.close();
const unsafe=await fixture('doctors');let rejected=false;
try{await unsafe.exec(migration);}catch{rejected=true;await unsafe.exec('rollback;');}
assert.equal(rejected,true);
assert.equal((await unsafe.query("select count(*)::integer count from pg_publication_tables where pubname='supabase_realtime'")).rows[0].count,2);
await unsafe.close();
console.log('Isolated PostgreSQL passed: publication table scope, idempotence, data preservation, account/log exclusion, RLS guard and atomic rollback.');
