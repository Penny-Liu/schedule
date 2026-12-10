// Isolated PGlite only. No network or production writes.
import fs from 'node:fs';import assert from 'node:assert/strict';
const {PGlite}=await import(process.argv[2]);const db=new PGlite();
try{
 await db.exec(`create role anon;create role authenticated;create schema auth;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 grant usage on schema auth to authenticated,anon;grant execute on function auth.uid() to authenticated,anon;
 create table public.users(id text primary key,name text,auth_user_id uuid,role text,is_active boolean,is_radiographer boolean);grant select on public.users to authenticated;
 insert into public.users values('boss','主管','00000000-0000-0000-0000-000000000001','SUPERVISOR',true,true),('a','甲','00000000-0000-0000-0000-000000000002','RADIOGRAPHER_STAFF',true,true),('b','乙','00000000-0000-0000-0000-000000000003','RADIOGRAPHER_STAFF',true,true),('admin','系統','00000000-0000-0000-0000-000000000004','SYSTEM_ADMIN',true,false),('inactive','停用','00000000-0000-0000-0000-000000000005','SUPERVISOR',false,true);`);
 await db.exec(fs.readFileSync(new URL('../../supabase/migrations/20261209133928_radiographer_contribution_ledger.sql',import.meta.url),'utf8'));
 const as=async(id)=>db.exec(`reset role;set request.jwt.claim.sub='00000000-0000-0000-0000-${String(id).padStart(12,'0')}';set role authenticated`);
 const add=async(extra={})=>{const row={staff_id:'a',kind:'event',record_date:'2026-01-01',category:'support',title:'事件',action_text:'具體行動',result_text:'具體結果',...extra},keys=Object.keys(row);return(await db.query(`insert into public.radiographer_contribution_records(${keys.join(',')}) values(${keys.map((_,i)=>'$'+(i+1)).join(',')}) returning *`,Object.values(row))).rows[0];};
 const child=(parent_id,extra={})=>add({kind:'review',parent_id,record_date:'2026-02-01',category:null,title:null,action_text:null,result_text:null,note:'具體成果與評分基準',decision:'approved',trial_score:80,...extra});
 await as(2);const event=await add({created_by:'boss',author_name:'偽造',event_date:'2000-01-01',created_at:'2000-01-01'});assert.equal(event.created_by,'a');assert.equal(event.author_name,'甲');assert.equal(new Date(event.event_date).toISOString().slice(0,10),'2026-01-01');
 await assert.rejects(()=>add({staff_id:'b'}));await assert.rejects(()=>add({decision:'approved',trial_score:100}));await assert.rejects(()=>child(event.id));
 await as(3);assert.equal((await db.query('select count(*)::int n from public.radiographer_contribution_records')).rows[0].n,0);
 await as(1);const approved=await child(event.id);assert.equal(new Date(approved.event_date).getTime(),new Date(event.event_date).getTime());assert.equal(approved.author_name,'主管');
 await assert.rejects(()=>child(event.id,{trial_score:101}));await assert.rejects(()=>child(event.id,{decision:'rejected',trial_score:10}));await assert.rejects(()=>child(event.id,{staff_id:'b'}));await assert.rejects(()=>add({record_date:'2999-01-01'}));
 const zero=await child(event.id,{trial_score:0});assert.equal(Number(zero.trial_score),0);
 await assert.rejects(()=>db.query('update public.radiographer_contribution_records set trial_score=100 where id=$1',[zero.id]));await assert.rejects(()=>db.query('delete from public.radiographer_contribution_records where id=$1',[event.id]));
 await child(event.id,{kind:'void',decision:null,trial_score:null,note:'更正原因'});await assert.rejects(()=>child(event.id));await assert.rejects(()=>child(event.id,{kind:'void',decision:null,trial_score:null}));
 await as(5);await assert.rejects(()=>add());assert.equal((await db.query('select count(*)::int n from public.radiographer_contribution_records')).rows[0].n,0);
 await db.exec('reset role;set role anon');await assert.rejects(()=>db.query('select * from public.radiographer_contribution_records'));
 await db.exec("reset role;update public.users set role='RADIOGRAPHER_STAFF' where id='boss'");await as(1);await assert.rejects(()=>child(event.id));
 await as(4);await db.exec('reset role');
 await db.exec(`begin;
 insert into public.radiographer_contribution_records(id,staff_id,kind,parent_id,record_date,event_date,note,decision,trial_score,created_by,author_name,created_at) values('20000000-0000-0000-0000-000000000002','a','review','20000000-0000-0000-0000-000000000001','2026-01-02','2026-01-01','原始覆核','approved',50,'boss','原主管','2026-01-02');
 insert into public.radiographer_contribution_records(id,staff_id,kind,record_date,event_date,category,title,action_text,result_text,created_by,author_name,created_at) values('20000000-0000-0000-0000-000000000001','a','event','2026-01-01','2026-01-01','support','原事件','原行動','原結果','a','原填寫者','2026-01-01');commit;`);
 assert.equal((await db.query("select author_name from public.radiographer_contribution_records where id='20000000-0000-0000-0000-000000000002'")).rows[0].author_name,'原主管');
 await db.exec('set role authenticated');await assert.rejects(()=>db.query('select contribution_internal.validate_record()'));
 console.log('Isolated contribution PostgreSQL passed: self submission, supervisor review, RLS, actor/date stamping, invalid scores/links, append-only corrections, role revocation and restore audit.');
}finally{await db.close();}
