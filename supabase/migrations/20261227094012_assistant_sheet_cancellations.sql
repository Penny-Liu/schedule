-- Shared, date-scoped override of imported student names. The source sheet is unchanged.
create table if not exists public.assistant_cancellations (
 date date not null, source_name text not null check(length(source_name) between 1 and 100 and source_name=btrim(source_name)),
 cancelled boolean not null, revision uuid not null default gen_random_uuid(),
 updated_at timestamptz not null default clock_timestamp(), updated_by text not null,
 primary key(date,source_name)
);
alter table public.assistant_cancellations enable row level security;
revoke all on public.assistant_cancellations from public,anon,authenticated;
grant select,insert,update on public.assistant_cancellations to authenticated;
drop policy if exists assistant_cancel_read on public.assistant_cancellations;
create policy assistant_cancel_read on public.assistant_cancellations for select to authenticated using (
 exists(select 1 from public.users u where u.auth_user_id=(select auth.uid()) and coalesce(u.is_active,u."isActive",true) and (
 u.role in ('SYSTEM_ADMIN','SUPERVISOR','RADIOGRAPHER_STAFF','RADIOGRAPHER_ASSISTANT','SCHEDULER','PHYSICIAN_ADMIN','VIEWER')
 or coalesce(to_jsonb(u)->>'is_radiographer',to_jsonb(u)->>'isRadiographer','false')='true'
 or coalesce(to_jsonb(u)->'permissions','[]'::jsonb) ?| array['dashboard_staff_view','dashboard_station_view','dashboard_today_view','view_cloud_schedule','physician_view']
 ))
);
drop policy if exists assistant_cancel_insert on public.assistant_cancellations;
create policy assistant_cancel_insert on public.assistant_cancellations for insert to authenticated with check (
 exists(select 1 from public.users u where u.auth_user_id=(select auth.uid()) and coalesce(u.is_active,u."isActive",true) and u.role in ('SYSTEM_ADMIN','SUPERVISOR'))
);
drop policy if exists assistant_cancel_update on public.assistant_cancellations;
create policy assistant_cancel_update on public.assistant_cancellations for update to authenticated using (
 exists(select 1 from public.users u where u.auth_user_id=(select auth.uid()) and coalesce(u.is_active,u."isActive",true) and u.role in ('SYSTEM_ADMIN','SUPERVISOR'))
) with check (
 exists(select 1 from public.users u where u.auth_user_id=(select auth.uid()) and coalesce(u.is_active,u."isActive",true) and u.role in ('SYSTEM_ADMIN','SUPERVISOR'))
);
create or replace function public.stamp_assistant_cancellation() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if tg_op='UPDATE' and (new.date,new.source_name) is distinct from (old.date,old.source_name) then raise exception '不可變更取消紀錄的日期或姓名';end if;
 select u.id into new.updated_by from public.users u where u.auth_user_id=(select auth.uid()) and coalesce(u.is_active,u."isActive",true) and u.role in ('SYSTEM_ADMIN','SUPERVISOR') limit 1;
 if new.updated_by is null then raise exception '沒有助理取消權限' using errcode='42501';end if;
 new.updated_at:=clock_timestamp();new.revision:=gen_random_uuid();return new;
end $$;
revoke all on function public.stamp_assistant_cancellation() from public,anon;
drop trigger if exists assistant_cancellation_stamp on public.assistant_cancellations;
create trigger assistant_cancellation_stamp before insert or update on public.assistant_cancellations for each row execute function public.stamp_assistant_cancellation();
create or replace function public.set_assistant_cancellation(p_date date,p_source_name text,p_cancelled boolean,p_expected_revision uuid default null) returns jsonb
language plpgsql security invoker set search_path='' set lock_timeout='5s' as $$
declare current_row public.assistant_cancellations%rowtype;result public.assistant_cancellations%rowtype;
begin
 if p_date is null or p_source_name is null or p_cancelled is null or p_source_name<>btrim(p_source_name) or length(p_source_name) not between 1 and 100 then raise exception '取消資料格式無效';end if;
 if not exists(select 1 from public.users u where u.auth_user_id=(select auth.uid()) and coalesce(u.is_active,u."isActive",true) and u.role in ('SYSTEM_ADMIN','SUPERVISOR')) then raise exception '沒有助理取消權限' using errcode='42501';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_date::text||':'||p_source_name,0));
 select * into current_row from public.assistant_cancellations where date=p_date and source_name=p_source_name for update;
 if current_row.revision is distinct from p_expected_revision then raise exception '助理資料已變更，請更新工讀班表後重試' using errcode='40001';end if;
 if current_row.revision is null then
  insert into public.assistant_cancellations(date,source_name,cancelled,updated_by) values(p_date,p_source_name,p_cancelled,'') returning * into result;
 else
  update public.assistant_cancellations set cancelled=p_cancelled where date=p_date and source_name=p_source_name returning * into result;
 end if;
 return to_jsonb(result);
end $$;
revoke all on function public.set_assistant_cancellation(date,text,boolean,uuid) from public,anon;
grant execute on function public.set_assistant_cancellation(date,text,boolean,uuid) to authenticated;
do $$ begin
 if exists(select 1 from pg_publication where pubname='supabase_realtime') and not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='assistant_cancellations') then
  alter publication supabase_realtime add table public.assistant_cancellations;
 end if;
end $$;
