-- Content versions remain in sync_days; this small table records source-check attempts.
-- No patient identifiers, source records or error messages are retained.
begin;
create schema if not exists statistics_internal;
revoke all on schema statistics_internal from public, anon, authenticated;
grant usage on schema statistics_internal to service_role;
create table if not exists public.statistics_sync_status (
 module text not null check(module in ('health_mgmt','exam_duration')),
 exam_date date not null,
 attempted_at timestamptz not null,
 status text not null check(status in ('running','success','failed')),
 checked_at timestamptz,
 content_changed boolean,
 primary key(module,exam_date)
);
alter table public.statistics_sync_status enable row level security;
revoke all on public.statistics_sync_status from public,anon,authenticated;
grant select on public.statistics_sync_status to authenticated;
grant select,insert,update on public.statistics_sync_status to service_role;
drop policy if exists "Authorized statistics viewers read sync status" on public.statistics_sync_status;
create policy "Authorized statistics viewers read sync status" on public.statistics_sync_status
 for select to authenticated using(exists(
 select 1 from public.users u where u.auth_user_id=(select auth.uid()) and coalesce(u.is_active,u."isActive",true)
 and (u.role='SYSTEM_ADMIN'
  or (statistics_sync_status.module='health_mgmt' and (u.role in ('HM_SUPERVISOR','HM_STAFF') or 'health_mgmt_view'=any(u.permissions)))
  or (statistics_sync_status.module='exam_duration' and 'workload_stats_view'=any(u.permissions)))
));

create or replace function statistics_internal.canonical_rows(p_rows jsonb) returns jsonb
language sql immutable strict security invoker set search_path='' as $$
 select coalesce(jsonb_agg(row_data order by row_data::text),'[]'::jsonb) from (
  select case when jsonb_typeof(x->'items')='array' then
   (x-'synced_at') || jsonb_build_object('items',(select coalesce(jsonb_agg(i order by i::text),'[]'::jsonb) from jsonb_array_elements(x->'items') i))
   else x-'synced_at' end row_data
  from jsonb_array_elements(p_rows) x
 ) normalized;
$$;
revoke all on function statistics_internal.canonical_rows(jsonb) from public,anon,authenticated;
grant execute on function statistics_internal.canonical_rows(jsonb) to service_role;

-- Running/failed attempts cannot replace newer runs or a successful day in this run.
create or replace function public.record_statistics_sync_attempt(p_module text,p_dates date[],p_started_at timestamptz,p_status text)
returns void language plpgsql security invoker set search_path='' as $$
declare day date; lock_prefix text;
begin
 if p_module not in ('health_mgmt','exam_duration') or p_module is null or p_status not in ('running','failed') or p_status is null or p_started_at is null
 or p_dates is null or cardinality(p_dates) not between 1 and 367 or array_position(p_dates,null) is not null then raise exception 'Invalid sync attempt';end if;
 lock_prefix:=case p_module when 'health_mgmt' then 'hm-load:' else 'exam-duration:' end;
 for day in select distinct d from unnest(p_dates) d order by d loop
  perform pg_advisory_xact_lock(hashtext(lock_prefix||day::text));
  insert into public.statistics_sync_status(module,exam_date,attempted_at,status)
   values(p_module,day,p_started_at,p_status)
  on conflict(module,exam_date) do update set attempted_at=excluded.attempted_at,status=excluded.status,content_changed=null
  where statistics_sync_status.attempted_at<excluded.attempted_at
   or (statistics_sync_status.attempted_at=excluded.attempted_at and statistics_sync_status.status='running' and excluded.status='failed');
 end loop;
end $$;
revoke all on function public.record_statistics_sync_attempt(text,date[],timestamptz,text) from public,anon,authenticated;
grant execute on function public.record_statistics_sync_attempt(text,date[],timestamptz,text) to service_role;

create or replace function public.replace_health_mgmt_load_day(p_date date,p_rows jsonb,p_captured_at timestamptz)
returns boolean language plpgsql security invoker set search_path='' as $$
declare snapshot_algorithm text; incoming jsonb; stored jsonb; changed boolean; marker_version timestamptz;
begin
 if p_date is null or p_captured_at is null or p_rows is null or jsonb_typeof(p_rows)<>'array' then raise exception 'Invalid snapshot';end if;
 perform pg_advisory_xact_lock(hashtext('hm-load:'||p_date::text));
 if exists(select 1 from public.health_mgmt_load_sync_days where exam_date=p_date and synced_at>p_captured_at)
 or exists(select 1 from public.statistics_sync_status where module='health_mgmt' and exam_date=p_date and attempted_at>p_captured_at) then return false;end if;
 if exists(select 1 from jsonb_array_elements(p_rows) x where jsonb_typeof(x)<>'object' or (x->>'exam_date')::date is distinct from p_date) then raise exception 'Invalid snapshot date';end if;
 snapshot_algorithm:=coalesce(nullif(p_rows->0->>'algorithm',''),'hm-slots-v1');
 if snapshot_algorithm<>'hm-slots-v1' then raise exception 'Invalid algorithm';end if;
 if exists(select 1 from jsonb_array_elements(p_rows) x where x->>'algorithm' is distinct from snapshot_algorithm) then raise exception 'Mixed or missing algorithms';end if;
 select coalesce(jsonb_agg(x||jsonb_build_object('synced_at',p_captured_at)),'[]'::jsonb) into incoming from jsonb_array_elements(p_rows) x;
 -- Populate the actual row type before comparison, preserving nulls and numeric types.
 select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) into incoming from jsonb_populate_recordset(null::public.health_mgmt_load_daily,incoming) t;
 select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) into stored from public.health_mgmt_load_daily t where exam_date=p_date;
 select synced_at into marker_version from public.health_mgmt_load_sync_days where exam_date=p_date and algorithm=snapshot_algorithm;
 changed:=marker_version is null or statistics_internal.canonical_rows(incoming)<>statistics_internal.canonical_rows(stored)
 or exists(select 1 from public.health_mgmt_load_daily where exam_date=p_date and synced_at is distinct from marker_version);
 if changed then
  delete from public.health_mgmt_load_daily where exam_date=p_date;
  insert into public.health_mgmt_load_daily select * from jsonb_populate_recordset(null::public.health_mgmt_load_daily,incoming);
  insert into public.health_mgmt_load_sync_days(exam_date,algorithm,synced_at) values(p_date,snapshot_algorithm,p_captured_at)
  on conflict(exam_date) do update set algorithm=excluded.algorithm,synced_at=excluded.synced_at;
 end if;
 insert into public.statistics_sync_status(module,exam_date,attempted_at,status,checked_at,content_changed)
 values('health_mgmt',p_date,p_captured_at,'success',clock_timestamp(),changed)
 on conflict(module,exam_date) do update set attempted_at=excluded.attempted_at,status=excluded.status,checked_at=excluded.checked_at,content_changed=excluded.content_changed;
 return true;
end $$;
revoke all on function public.replace_health_mgmt_load_day(date,jsonb,timestamptz) from public,anon,authenticated;
grant execute on function public.replace_health_mgmt_load_day(date,jsonb,timestamptz) to service_role;

create or replace function public.replace_radiographer_exam_duration_day(p_date date,p_rows jsonb,p_captured_at timestamptz)
returns boolean language plpgsql security invoker set search_path='' as $$
declare snapshot_algorithm text; incoming jsonb; stored jsonb; changed boolean; marker_version timestamptz;
begin
 if p_date is null or p_captured_at is null or p_rows is null or jsonb_typeof(p_rows)<>'array' then raise exception 'Invalid snapshot';end if;
 perform pg_advisory_xact_lock(hashtext('exam-duration:'||p_date::text));
 if exists(select 1 from public.radiographer_exam_duration_sync_days where exam_date=p_date and synced_at>p_captured_at)
 or exists(select 1 from public.statistics_sync_status where module='exam_duration' and exam_date=p_date and attempted_at>p_captured_at) then return false;end if;
 if exists(select 1 from jsonb_array_elements(p_rows) x where jsonb_typeof(x)<>'object' or (x->>'exam_date')::date is distinct from p_date) then raise exception 'Invalid snapshot date';end if;
 snapshot_algorithm:=coalesce(nullif(p_rows->0->>'algorithm',''),'actual-flow-v4');
 if snapshot_algorithm not in ('actual-flow-v3','actual-flow-v4') then raise exception 'Invalid algorithm';end if;
 if exists(select 1 from jsonb_array_elements(p_rows) x where x->>'algorithm' is distinct from snapshot_algorithm) then raise exception 'Mixed or missing algorithms';end if;
 select coalesce(jsonb_agg(x||jsonb_build_object('synced_at',p_captured_at)),'[]'::jsonb) into incoming from jsonb_array_elements(p_rows) x;
 -- Populate the actual row type before comparison, preserving nulls and numeric types.
 select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) into incoming from jsonb_populate_recordset(null::public.radiographer_exam_duration_daily,incoming) t;
 select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) into stored from public.radiographer_exam_duration_daily t where exam_date=p_date;
 select synced_at into marker_version from public.radiographer_exam_duration_sync_days where exam_date=p_date and algorithm=snapshot_algorithm;
 changed:=marker_version is null or statistics_internal.canonical_rows(incoming)<>statistics_internal.canonical_rows(stored)
 or exists(select 1 from public.radiographer_exam_duration_daily where exam_date=p_date and synced_at is distinct from marker_version);
 changed:=changed or exists(select 1 from public.radiographer_exam_duration_sync_days m where m.exam_date=p_date and (m.summary_count<>jsonb_array_length(incoming) or m.source_count<>(select coalesce(sum((x->>'total_count')::integer),0) from jsonb_array_elements(incoming) x)));
 if changed then
  delete from public.radiographer_exam_duration_daily where exam_date=p_date;
  insert into public.radiographer_exam_duration_daily select * from jsonb_populate_recordset(null::public.radiographer_exam_duration_daily,incoming);
  insert into public.radiographer_exam_duration_sync_days(exam_date,source_count,summary_count,algorithm,synced_at)
  values(p_date,(select coalesce(sum((x->>'total_count')::integer),0) from jsonb_array_elements(incoming) x),jsonb_array_length(incoming),snapshot_algorithm,p_captured_at)
  on conflict(exam_date) do update set source_count=excluded.source_count,summary_count=excluded.summary_count,algorithm=excluded.algorithm,synced_at=excluded.synced_at;
 end if;
 insert into public.statistics_sync_status(module,exam_date,attempted_at,status,checked_at,content_changed)
 values('exam_duration',p_date,p_captured_at,'success',clock_timestamp(),changed)
 on conflict(module,exam_date) do update set attempted_at=excluded.attempted_at,status=excluded.status,checked_at=excluded.checked_at,content_changed=excluded.content_changed;
 return true;
end $$;
revoke all on function public.replace_radiographer_exam_duration_day(date,jsonb,timestamptz) from public,anon,authenticated;
grant execute on function public.replace_radiographer_exam_duration_day(date,jsonb,timestamptz) to service_role;

-- Small response only; snapshot comparison and replacement stay inside one transaction.
create or replace function public.sync_statistics_snapshot_day(p_module text,p_date date,p_rows jsonb,p_captured_at timestamptz)
returns text language plpgsql security invoker set search_path='' as $$
declare accepted boolean; changed boolean;
begin
 if p_module='health_mgmt' then accepted:=public.replace_health_mgmt_load_day(p_date,p_rows,p_captured_at);
 elsif p_module='exam_duration' then accepted:=public.replace_radiographer_exam_duration_day(p_date,p_rows,p_captured_at);
 else raise exception 'Invalid statistics module';end if;
 if not accepted then return 'stale';end if;
 select content_changed into changed from public.statistics_sync_status where module=p_module and exam_date=p_date;
 return case when changed then 'changed' else 'unchanged' end;
end $$;
revoke all on function public.sync_statistics_snapshot_day(text,date,jsonb,timestamptz) from public,anon,authenticated;
grant execute on function public.sync_statistics_snapshot_day(text,date,jsonb,timestamptz) to service_role;
commit;
