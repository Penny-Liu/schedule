-- Keep each module's own row layout. A physician/day may legitimately have several rows.
alter table public.health_mgmt_shifts add column if not exists revision uuid not null default gen_random_uuid();
alter table public.doctor_shifts add column if not exists revision uuid not null default gen_random_uuid();
drop trigger if exists hm_shift_revision on public.health_mgmt_shifts;
create trigger hm_shift_revision before insert or update on public.health_mgmt_shifts for each row execute function public.stamp_schedule_revision();
drop trigger if exists doctor_shift_revision on public.doctor_shifts;
create trigger doctor_shift_revision before insert or update on public.doctor_shifts for each row execute function public.stamp_schedule_revision();
create index if not exists doctor_shifts_person_date on public.doctor_shifts(doctor_id,date);

create or replace function public.save_department_shift_changes(p_module text,p_groups jsonb,p_scope jsonb default null) returns jsonb
language plpgsql security invoker set search_path='' set lock_timeout='5s' as $$
declare actor public.users%rowtype; actor_json jsonb; perms jsonb; matching jsonb; home text; actor_campus text; can_schedule boolean;can_hm boolean;can_anes boolean;staff_json jsonb; g jsonb; op jsonb; patch jsonb; expected jsonb; actual jsonb; final_rows jsonb; groups jsonb:='[]'; cloud_changes jsonb:='[]'; cloud_row public.cloud_schedule_entries%rowtype; hm public.health_mgmt_shifts%rowtype; ds public.doctor_shifts%rowtype; old_ds public.doctor_shifts%rowtype; n integer; day text; person uuid; is_imaging boolean; was_imaging boolean; effective_station text; old_station text;
begin
 if p_module not in ('health_mgmt','physician') or p_module is null then raise exception '班表類別無效';end if;
 select * into actor from public.users where auth_user_id=(select auth.uid()) and coalesce(is_active,"isActive",true) limit 1;
 if not found then raise exception '沒有班表修改權限' using errcode='42501';end if;
 actor_json:=to_jsonb(actor);perms:=coalesce(actor_json->'permissions','[]');
 can_schedule:=actor.role='SYSTEM_ADMIN' or perms ? 'physician_edit' or (actor_json->'permissions'='null'::jsonb and actor.role in ('SCHEDULER','PHYSICIAN_ADMIN'));
 if p_module='physician' and not(can_schedule or actor.role='SUPERVISOR') then raise exception '沒有醫師班表修改權限' using errcode='42501';end if;
 if p_module='health_mgmt' then
  select to_jsonb(s) into matching from public.health_mgmt_staff s where (s.name=actor.name or s.alias=actor.name) and s.role='ADMIN' and coalesce(s.is_active,true) limit 1;
  can_hm:=(actor.role='SYSTEM_ADMIN' or perms ? 'health_mgmt_edit' or ((perms ?| array['staff_edit','settings_edit']) and coalesce((actor_json->>'is_health_mgmt')::boolean,(actor_json->>'isHealthMgmt')::boolean,false)) or matching is not null or (actor.role='HM_SUPERVISOR' and actor_json->'permissions'='null'::jsonb));
  can_anes:=actor.role='SYSTEM_ADMIN' or perms ? 'anesthesia_edit' or exists(select 1 from public.anesthesia_staff a where (a.name=actor.name or a.alias=actor.name) and a.role='ADMIN' and coalesce(a.is_active,true));
  if not(can_hm or can_anes) then raise exception '沒有健管班表修改權限' using errcode='42501';end if;
  actor_campus:=nullif(coalesce(actor_json->>'health_mgmt_location',actor_json->>'healthMgmtLocation'),'');
  if (actor_campus is null or actor_campus='全部') and not(perms ? 'health_mgmt_edit') and matching is not null then actor_campus:=matching->>'location';end if;
 end if;
 if jsonb_typeof(p_groups) is distinct from 'array' or jsonb_array_length(p_groups)>5000 then raise exception '儲存範圍無效';end if;
 if exists(select 1 from jsonb_array_elements(p_groups) x group by x->>'personId',x->>'date' having count(*)>1) then raise exception '同一人同日的異動必須合併';end if;
 if p_scope is not null and (p_module<>'physician' or not can_schedule or p_scope->>'from' is null or p_scope->>'to' is null or (p_scope->>'to')::date-(p_scope->>'from')::date not between 0 and 366) then raise exception '清除範圍無效';end if;
 -- Lock the union of clear-range and edited dates before any person/day row locks.
 for day in select distinct d from (
  select value->>'date' d from jsonb_array_elements(p_groups)
  union all select generate_series((p_scope->>'from')::date,(p_scope->>'to')::date,interval '1 day')::date::text
 ) dates order by d loop
  if day is null or day !~ '^\d{4}-\d{2}-\d{2}$' or day::date::text<>day then raise exception '班表日期格式無效';end if;
  perform pg_advisory_xact_lock(hashtextextended('department-date:'||p_module||':'||day,0));
  if p_module='physician' and exists(select 1 from public.settings where coalesce(data->'lockedMonths','[]') ? left(day,7)) then raise exception '此月份已鎖定，不能修改';end if;
 end loop;
 if p_scope is not null then
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'revision',revision) order by id),'[]') into actual from public.doctor_shifts where date between p_scope->>'from' and p_scope->>'to';
  select coalesce(jsonb_agg(x order by x->>'id'),'[]') into expected from jsonb_array_elements(p_scope->'expected_rows') x;
  if actual is distinct from expected then raise exception '清除範圍內的班表已更新，未清除，請重新讀取' using errcode='40001';end if;
  if exists(select 1 from public.doctor_shifts s where s.date between p_scope->>'from' and p_scope->>'to' and not exists(select 1 from jsonb_array_elements(p_groups) g where g->>'personId'=s.doctor_id::text and g->>'date'=s.date)) then raise exception '清除範圍不完整';end if;
 end if;
 for g in select value from jsonb_array_elements(p_groups) order by value->>'date',value->>'personId' loop
  day:=g->>'date';person:=(g->>'personId')::uuid;
  if person is null or jsonb_typeof(g->'expected_rows') is distinct from 'array' or jsonb_typeof(g->'changes') is distinct from 'array' then raise exception '缺少班表讀取版本';end if;
  perform pg_advisory_xact_lock(hashtextextended(p_module||':'||person::text||':'||day,0));
  if p_module='health_mgmt' then
   select to_jsonb(s) into staff_json from public.health_mgmt_staff s where id=person;
   if not found then raise exception '找不到健管人員';end if;
   home:=staff_json->>'location';
   if not can_hm and not(can_anes and staff_json->>'designation'='麻護') then raise exception '沒有此人員的修改權限' using errcode='42501';end if;
   if actor.role<>'SYSTEM_ADMIN' and actor_campus is not null and actor_campus<>'全部' and (home is null or home='全部' or home<>actor_campus) then raise exception '沒有此人員所屬院區的修改權限' using errcode='42501';end if;
   perform 1 from public.health_mgmt_shifts where "userId"=person and date=day::date order by id for update;
   select coalesce(jsonb_agg(jsonb_build_object('id',id,'revision',revision) order by id),'[]') into actual from public.health_mgmt_shifts where "userId"=person and date=day::date;
  else
   if exists(select 1 from public.settings where coalesce(data->'lockedMonths','[]') ? left(day,7)) then raise exception '此月份已鎖定，不能修改';end if;
   perform 1 from public.doctor_shifts where doctor_id=person and date=day order by id for update;
   select coalesce(jsonb_agg(jsonb_build_object('id',id,'revision',revision) order by id),'[]') into actual from public.doctor_shifts where doctor_id=person and date=day;
  end if;
  select coalesce(jsonb_agg(x order by x->>'id'),'[]') into expected from jsonb_array_elements(g->'expected_rows') x;
  if actual is distinct from expected then raise exception '班表已被其他人更新，未覆寫，請重新讀取後確認' using errcode='40001',detail=jsonb_build_object('module',p_module,'personId',person,'date',day,'current_versions',actual)::text;end if;
 end loop;
 for g in select value from jsonb_array_elements(p_groups) order by value->>'date',value->>'personId' loop
  day:=g->>'date';person:=(g->>'personId')::uuid;
  if exists(select 1 from jsonb_array_elements(g->'changes') x where x->>'id' is not null group by x->>'id' having count(*)>1) then raise exception '同一筆班表不能重複修改';end if;
  for op in select value from jsonb_array_elements(g->'changes') loop
   if op->>'id' is not null and not exists(select 1 from jsonb_array_elements(g->'expected_rows') e where e->>'id'=op->>'id') then raise exception '修改對象不在已核對的班表';end if;
   if p_module='health_mgmt' then
    if coalesce((op->>'delete')::boolean,false) then
     delete from public.health_mgmt_shifts where id=(op->>'id')::uuid and "userId"=person and date=day::date;
     get diagnostics n=row_count;if n<>1 then raise exception '刪除未完成' using errcode='42501';end if;
    else
     patch:=op->'patch';
     if jsonb_typeof(patch) is distinct from 'object' or exists(select 1 from jsonb_object_keys(patch) k where k not in ('station','task','time')) then raise exception '健管修改欄位無效';end if;
     if op->>'id' is null then
      insert into public.health_mgmt_shifts(id,"userId",date,station,task,time) values(gen_random_uuid(),person,day::date,coalesce(patch->>'station',''),patch->>'task',patch->>'time');
     else
      select * into hm from public.health_mgmt_shifts where id=(op->>'id')::uuid;
      hm:=jsonb_populate_record(hm,patch);
      update public.health_mgmt_shifts set station=hm.station,task=hm.task,time=hm.time,"updatedAt"=clock_timestamp() where id=hm.id;
      get diagnostics n=row_count;if n<>1 then raise exception '儲存未完成' using errcode='42501';end if;
     end if;
    end if;
   else
    select * into old_ds from public.doctor_shifts where id=(op->>'id')::uuid;
    if coalesce((op->>'delete')::boolean,false) then
     if not can_schedule then raise exception '沒有醫師排班刪除權限' using errcode='42501';end if;
     delete from public.doctor_shifts where id=old_ds.id;
     get diagnostics n=row_count;if n<>1 then raise exception '刪除未完成' using errcode='42501';end if;
     for cloud_row in select * from public.cloud_schedule_entries where doctor_id=person::text and date=day order by id for update loop
        delete from public.cloud_schedule_entries where id=cloud_row.id;get diagnostics n=row_count;if n<>1 then raise exception '影像雲刪除未完成' using errcode='42501';end if;
        cloud_changes:=cloud_changes||jsonb_build_array(jsonb_build_object('before',to_jsonb(cloud_row),'after',null));end loop;
    else
     patch:=op->'patch';
     if jsonb_typeof(patch) is distinct from 'object' or exists(select 1 from jsonb_object_keys(patch) k where k not in ('station','scheduled_station','work_time','task','note','explanation_task_type','is_auto_generated','location')) then raise exception '醫師修改欄位無效';end if;
     ds:=jsonb_populate_record(old_ds,patch);
     if not can_schedule and (ds.scheduled_station is distinct from old_ds.scheduled_station or ds.explanation_task_type is distinct from old_ds.explanation_task_type or (old_ds.id is not null and ds.is_auto_generated is distinct from old_ds.is_auto_generated)) then raise exception '沒有醫師排班修改權限' using errcode='42501';end if;
     if old_ds.id is null then
      insert into public.doctor_shifts(id,doctor_id,date,station,scheduled_station,work_time,task,note,explanation_task_type,is_auto_generated,location) values(gen_random_uuid(),person,day,coalesce(ds.station,'未分配'),ds.scheduled_station,ds.work_time,ds.task,ds.note,ds.explanation_task_type,coalesce(ds.is_auto_generated,false),ds.location) returning * into ds;
     else
      update public.doctor_shifts set station=ds.station,scheduled_station=ds.scheduled_station,work_time=ds.work_time,task=ds.task,note=ds.note,explanation_task_type=ds.explanation_task_type,is_auto_generated=ds.is_auto_generated,location=ds.location where id=old_ds.id returning * into ds;
      get diagnostics n=row_count;if n<>1 then raise exception '儲存未完成' using errcode='42501';end if;
     end if;
     if coalesce((op->>'pair_explanation')::boolean,false) and ds.station='婦科' and exists(select 1 from public.doctors where id=person and not coalesce(is_part_time,false)) and not exists(select 1 from public.doctor_shifts where doctor_id=person and date=day and station='解說') then
      insert into public.doctor_shifts(id,doctor_id,date,station,is_auto_generated,location) values(gen_random_uuid(),person,day,'解說',true,'');
     end if;
     -- Dependent cloud helpers follow the committed physician transition, in this same transaction.
     effective_station:=coalesce(nullif(ds.scheduled_station,''),ds.station,'');old_station:=coalesce(nullif(old_ds.scheduled_station,''),old_ds.station,'');
     is_imaging:=lower(effective_station||' '||coalesce(ds.task,'')) ~ '(影像|支援|遠|ct|mr|us|解說|bmd|remote)';
     was_imaging:=lower(old_station||' '||coalesce(old_ds.task,'')) ~ '(影像|支援|遠|ct|mr|us|解說|bmd|remote)';
     if old_ds.id is not null and (old_ds.location is distinct from ds.location or (was_imaging and not is_imaging)) then
      if effective_station in ('','未分配','X') then
       for cloud_row in select * from public.cloud_schedule_entries where doctor_id=person::text and date=day order by id for update loop
        delete from public.cloud_schedule_entries where id=cloud_row.id;get diagnostics n=row_count;if n<>1 then raise exception '影像雲刪除未完成' using errcode='42501';end if;
        cloud_changes:=cloud_changes||jsonb_build_array(jsonb_build_object('before',to_jsonb(cloud_row),'after',null));end loop;
      else
       for cloud_row in select * from public.cloud_schedule_entries where doctor_id=person::text and date=day order by id for update loop
        update public.cloud_schedule_entries set assistant_ids='[]'::jsonb,proofreader_user_id=null where id=cloud_row.id;
        get diagnostics n=row_count;if n<>1 then raise exception '影像雲連動未完成' using errcode='42501';end if;
        cloud_changes:=cloud_changes||jsonb_build_array(jsonb_build_object('before',to_jsonb(cloud_row),'after',to_jsonb(cloud_row)||jsonb_build_object('assistant_ids','[]'::jsonb,'proofreader_user_id',null)));
       end loop;
      end if;
     end if;
    end if;
   end if;
  end loop;
  if p_module='health_mgmt' then select coalesce(jsonb_agg(to_jsonb(s) order by id),'[]') into final_rows from public.health_mgmt_shifts s where "userId"=person and date=day::date;
  else select coalesce(jsonb_agg(to_jsonb(s) order by id),'[]') into final_rows from public.doctor_shifts s where doctor_id=person and date=day;end if;
  groups:=groups||jsonb_build_array(jsonb_build_object('personId',person,'date',day,'rows',final_rows));
 end loop;
 if p_scope is not null then
  for cloud_row in select * from public.cloud_schedule_entries where date between p_scope->>'from' and p_scope->>'to' order by id for update loop
        delete from public.cloud_schedule_entries where id=cloud_row.id;get diagnostics n=row_count;if n<>1 then raise exception '影像雲刪除未完成' using errcode='42501';end if;
        cloud_changes:=cloud_changes||jsonb_build_array(jsonb_build_object('before',to_jsonb(cloud_row),'after',null));end loop;
 end if;
 return jsonb_build_object('groups',groups,'cloud_changes',cloud_changes);
end $$;
revoke all on function public.save_department_shift_changes(text,jsonb,jsonb) from public,anon;
grant execute on function public.save_department_shift_changes(text,jsonb,jsonb) to authenticated;
notify pgrst,'reload schema';
