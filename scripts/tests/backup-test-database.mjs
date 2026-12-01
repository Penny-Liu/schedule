import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
// In-memory PostgreSQL only; never connects to Supabase.
export async function createBackupTestDatabase(){
const modulePath=process.env.PGLITE_MODULE;
if(!modulePath)throw new Error('PGLITE_MODULE is required; this script never connects to Supabase.');
const {PGlite}=await import(pathToFileURL(resolve(modulePath)).href);
const db=new PGlite();
await db.exec(`
 create role anon;create role authenticated;create schema auth;
 create function auth.uid() returns uuid language sql stable as $$select (nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid$$;
 create table public.users(id text primary key,auth_user_id uuid,role text,is_active boolean,"isActive" boolean,personal_cycles jsonb);
 create table public.doctors(id text primary key,personal_cycles jsonb);
 create table public.settings(id text primary key,data jsonb,updated_at timestamptz default now());
 create table public.health_mgmt_personal_cycles(staff_id text,campus text,cycle_id text,start_date date,end_date date,updated_at timestamptz,primary key(staff_id,campus,cycle_id));
 create table public.doctor_shifts(id text primary key,date date,doctor_id text,scheduled_station text,note text);
 insert into public.users values('admin','11111111-1111-4111-8111-111111111111','SYSTEM_ADMIN',true,true,'{}');
 insert into public.doctor_shifts values('real-existing','2026-10-31','doctor','影像','existing');
 insert into public.settings values('settings','{"cycles":[],"healthMgmtCycles":[]}');
`);
const names=['administrative_shifts','administrative_staff','anesthesia_shifts','anesthesia_staff','cloud_schedule_entries','equipment_visit_monthly','exam_duration_standards','gene_appointments','health_mgmt_load_daily','health_mgmt_load_sync_days','health_mgmt_shifts','health_mgmt_staff','leaves','meeting_room_bookings','operation_logs','physician_workload_daily','radiographer_daily_workload','radiographer_evaluations','radiographer_exam_duration_daily','radiographer_exam_duration_sync_days','radiographer_private_profiles','radiographer_teaching_allocations','radiographer_workload','report_assistants','shifts','system_settings','future_feature_fixture'];
for(const name of names)await db.exec(`create table public.${name}(id text primary key,date date,"startDate" date,"endDate" date,exam_date date,year int,month int,timestamp timestamptz);`);
await db.exec(await readFile(new URL('../../supabase/migrations/20261201135854_verified_backup_cleanup.sql',import.meta.url),'utf8'));
await db.exec(await readFile(new URL('../../supabase/migrations/20261201140650_backup_cleanup_dependency_guard.sql',import.meta.url),'utf8'));
return db;
}
