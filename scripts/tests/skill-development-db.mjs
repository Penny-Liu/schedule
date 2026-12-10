// Isolated PostgreSQL test. Never connects to Supabase or a production database.
// Usage: node scripts/tests/skill-development-db.mjs /path/to/pglite/dist/index.js
import fs from 'node:fs';
import assert from 'node:assert/strict';
const {PGlite}=await import(process.argv[2]);
const db=new PGlite();
try {
await db.exec(`create role anon;create role authenticated;create schema auth;
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
grant usage on schema auth to authenticated,anon;grant execute on function auth.uid() to authenticated,anon;
create table public.users(id text primary key,name text,auth_user_id uuid,role text,is_active boolean,is_radiographer boolean);
grant select on public.users to authenticated;
insert into public.users values
 ('boss','主管','00000000-0000-0000-0000-000000000001','SUPERVISOR',true,true),
 ('a','甲','00000000-0000-0000-0000-000000000002','RADIOGRAPHER_STAFF',true,true),
 ('b','乙','00000000-0000-0000-0000-000000000003','RADIOGRAPHER_STAFF',true,true),
 ('admin','系統','00000000-0000-0000-0000-000000000004','SYSTEM_ADMIN',true,false),
 ('inactive','停用','00000000-0000-0000-0000-000000000005','SUPERVISOR',false,true);`);
await db.exec(fs.readFileSync(new URL('../../supabase/migrations/20261209130154_radiographer_skill_development.sql',import.meta.url),'utf8'));
const as=async(last)=>{await db.exec(`reset role;set request.jwt.claim.sub='00000000-0000-0000-0000-${last.toString().padStart(12,'0')}';set role authenticated;`);};
const denied=async(sql,params=[])=>{await assert.rejects(()=>db.query(sql,params));};
const insert=async(extra={})=>{
 const row={staff_id:'a',skill_id:'S3',kind:'quality',record_date:'2026-01-01',note:'覆核依據',sample_count:2,acceptable_count:1,...extra};
 const keys=Object.keys(row),values=Object.values(row);
 return (await db.query(`insert into public.radiographer_skill_records(${keys.join(',')}) values(${keys.map((_,i)=>'$'+(i+1)).join(',')}) returning *`,values)).rows[0];
};
await as(1);
const quality=await insert({created_by:'b',author_name:'偽造',created_at:'2000-01-01'});
assert.equal(quality.created_by,'boss');assert.equal(quality.author_name,'主管');assert.ok(new Date(quality.created_at)>new Date('2026-01-01')); 
await denied(`update public.radiographer_skill_records set note='改寫' where id=$1`,[quality.id]);
await denied(`delete from public.radiographer_skill_records where id=$1`,[quality.id]);
await denied(`insert into public.radiographer_skill_records(staff_id,skill_id,kind,record_date,note,sample_count,acceptable_count) values('a','S3','quality','2026-01-01','錯誤',1,2)`);
await assert.rejects(()=>insert({record_date:'2999-01-01'}));
await as(2);assert.equal((await db.query('select count(*)::int n from public.radiographer_skill_records')).rows[0].n,1);await assert.rejects(()=>insert());
await as(3);assert.equal((await db.query('select count(*)::int n from public.radiographer_skill_records')).rows[0].n,0);
await as(5);assert.equal((await db.query('select count(*)::int n from public.radiographer_skill_records')).rows[0].n,0);await assert.rejects(()=>insert());
await db.exec('reset role;set role anon');await denied('select * from public.radiographer_skill_records');
await as(1);
const goal=await insert({kind:'goal',sample_count:null,acceptable_count:null,mentor_id:'b',review_date:'2026-02-01'});
await assert.rejects(()=>insert({kind:'review',parent_id:goal.id,sample_count:null,acceptable_count:null,outcome:'completed'}));
await assert.rejects(()=>insert({kind:'practice',staff_id:'b',parent_id:goal.id,acceptable_count:null}));
const practice=await insert({kind:'practice',parent_id:goal.id,acceptable_count:null});
await insert({kind:'review',parent_id:goal.id,sample_count:null,acceptable_count:null,outcome:'completed'});
await assert.rejects(()=>insert({kind:'practice',parent_id:goal.id,acceptable_count:null}));
await assert.rejects(()=>insert({kind:'void',parent_id:practice.id,sample_count:null,acceptable_count:null}));
await insert({kind:'void',parent_id:quality.id,sample_count:null,acceptable_count:null});
await assert.rejects(()=>insert({kind:'void',parent_id:quality.id,sample_count:null,acceptable_count:null}));
// Live roles take effect immediately even if the JWT is old.
await db.exec("reset role;update public.users set role='RADIOGRAPHER_STAFF' where id='boss'");await as(1);await assert.rejects(()=>insert());
// Simulate only the verified restore's table-owner context: audit values survive, deferred self-FK supports unordered chunks.
await as(4);await db.exec('reset role');
await db.exec(`begin;insert into public.radiographer_skill_records(id,staff_id,skill_id,kind,parent_id,record_date,note,sample_count,acceptable_count,created_by,author_name,created_at) values('10000000-0000-0000-0000-000000000002','a','S4','practice','10000000-0000-0000-0000-000000000001','2026-01-01','備份練習',1,null,'a','原填寫者','2026-01-01');
insert into public.radiographer_skill_records(id,staff_id,skill_id,kind,record_date,note,mentor_id,review_date,created_by,author_name,created_at) values('10000000-0000-0000-0000-000000000001','a','S4','goal','2026-01-01','備份目標','b','2026-02-01','a','原填寫者','2026-01-01');commit;`);
assert.equal((await db.query("select author_name from public.radiographer_skill_records where id='10000000-0000-0000-0000-000000000002'")).rows[0].author_name,'原填寫者');
await db.exec('set role authenticated');await denied('select skill_internal.validate_radiographer_record()');
console.log('Isolated PostgreSQL passed: grants/RLS, own-only reads, role revocation, actor spoof prevention, append-only evidence, goal lifecycle, invalid inputs, correction audit and restore compatibility.');
} finally {await db.close();}
