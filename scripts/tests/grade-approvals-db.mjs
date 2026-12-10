// Isolated PostgreSQL only. No connection to production.
import fs from 'node:fs';import assert from 'node:assert/strict';
const {PGlite}=await import(process.argv[2]);const db=new PGlite();
try{
 await db.exec(`create role anon;create role authenticated;create schema auth;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 grant usage on schema auth to authenticated,anon;grant execute on function auth.uid() to authenticated,anon;
 create table public.users(id text primary key,name text,auth_user_id uuid,role text,is_active boolean,is_radiographer boolean);grant select on public.users to authenticated;
 insert into public.users values('boss','主管','00000000-0000-0000-0000-000000000001','SUPERVISOR',true,true),('a','甲','00000000-0000-0000-0000-000000000002','RADIOGRAPHER_STAFF',true,true),('b','乙','00000000-0000-0000-0000-000000000003','RADIOGRAPHER_STAFF',true,true),('admin','系統','00000000-0000-0000-0000-000000000004','SYSTEM_ADMIN',true,false),('inactive','停用','00000000-0000-0000-0000-000000000005','SUPERVISOR',false,true);`);
 await db.exec(fs.readFileSync(new URL('../../supabase/migrations/20261210021054_radiographer_grade_approvals.sql',import.meta.url),'utf8'));
 const as=async(id)=>db.exec(`reset role;set request.jwt.claim.sub='00000000-0000-0000-0000-00000000000${id}';set role authenticated`);
 const insert=async(table,extra)=>{const keys=Object.keys(extra);return(await db.query(`insert into public.${table}(${keys.join(',')}) values(${keys.map((_,i)=>'$'+(i+1)).join(',')}) returning *`,Object.values(extra))).rows[0];};
 const criteria=Array.from({length:10},(_,i)=>({level:i+1,technical:'',quality:'',teaching:'',leadership:'',experience:''}));
 const rule=(extra={})=>insert('radiographer_grade_rubrics',{title:'資格表',status:'draft',criteria:JSON.stringify(criteria),note:'版本依據',...extra});
 const decision=(extra={})=>insert('radiographer_grade_approvals',{staff_id:'a',kind:'approve',level:3,effective_date:'2026-01-01',reason:'人工核定',evidence:'品質及任務成果依據',...extra});
 await as(1);const draft=await rule({created_by:'b',author_name:'假作者',created_at:'2000-01-01'});assert.equal(draft.created_by,'boss');assert.equal(draft.author_name,'主管');
 await assert.rejects(()=>rule({status:'published'}));
 const published=await rule({status:'published',based_on:draft.id,criteria:JSON.stringify(criteria.map(r=>({...r,quality:`T${r.level} 人工訂定條件`})))});
 await assert.rejects(()=>decision({rubric_id:draft.id}));await assert.rejects(()=>decision({rubric_id:published.id,level:11}));
 const first=await decision({rubric_id:published.id,created_by:'b',author_name:'假作者'});assert.equal(first.author_name,'主管');
 await assert.rejects(()=>decision({rubric_id:published.id})); // stale tip
 const future=await decision({rubric_id:published.id,previous_id:first.id,level:5,effective_date:'2027-01-01'});
 await assert.rejects(()=>decision({rubric_id:published.id,previous_id:first.id}));
 await assert.rejects(()=>decision({kind:'void',staff_id:'b',level:null,rubric_id:null,effective_date:null,target_id:future.id,evidence:null}));
 const voided=await decision({kind:'void',level:null,rubric_id:null,effective_date:null,target_id:future.id,evidence:null,previous_id:future.id});
 await assert.rejects(()=>decision({kind:'void',level:null,rubric_id:null,effective_date:null,target_id:future.id,evidence:null,previous_id:voided.id}));
 for(const table of ['radiographer_grade_rubrics','radiographer_grade_approvals']){await assert.rejects(()=>db.query(`update public.${table} set author_name='覆寫'`));await assert.rejects(()=>db.query(`delete from public.${table}`));}
 await as(2);assert.equal((await db.query('select count(*)::int n from public.radiographer_grade_rubrics')).rows[0].n,1);assert.equal((await db.query('select count(*)::int n from public.radiographer_grade_approvals')).rows[0].n,3);await assert.rejects(()=>rule());await assert.rejects(()=>decision({rubric_id:published.id,previous_id:voided.id}));
 await as(3);assert.equal((await db.query('select count(*)::int n from public.radiographer_grade_approvals')).rows[0].n,0);
 await as(5);assert.equal((await db.query('select count(*)::int n from public.radiographer_grade_rubrics')).rows[0].n,0);await assert.rejects(()=>rule());
 await db.exec('reset role;set role anon');await assert.rejects(()=>db.query('select * from public.radiographer_grade_rubrics'));
 await db.exec("reset role;update public.users set role='RADIOGRAPHER_STAFF' where id='boss'");await as(1);await assert.rejects(()=>rule());
 await as(4);await db.exec('reset role');
 await db.query(`insert into public.radiographer_grade_approvals(id,staff_id,kind,level,rubric_id,effective_date,reason,evidence,created_by,author_name,created_at) values('30000000-0000-0000-0000-000000000001','b','approve',2,$1,'2026-01-01','備份原因','備份依據','boss','原核定者','2026-01-01')`,[published.id]);
 assert.equal((await db.query("select author_name from public.radiographer_grade_approvals where id='30000000-0000-0000-0000-000000000001'")).rows[0].author_name,'原核定者');
 await db.exec('set role authenticated');await assert.rejects(()=>db.query('select grade_internal.validate_record()'));
 console.log('Isolated grade PostgreSQL passed: blank draft/publish guard, manual approvals, own-only privacy, actor stamping, stale-tip concurrency guard, void audit, role revocation and restore preservation.');
}finally{await db.close();}
