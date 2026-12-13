-- A compact, non-personal version notice per statement, not a stream of workload rows.
create table if not exists public.statistics_source_notifications(
 source text primary key check(source in ('daily','monthly','teaching','staff','roster')),
 version uuid not null default gen_random_uuid(),changed_at timestamptz not null default now()
);
alter table public.statistics_source_notifications enable row level security;
revoke all on public.statistics_source_notifications from public,anon,authenticated;
grant select on public.statistics_source_notifications to authenticated;
drop policy if exists statistics_notice_read on public.statistics_source_notifications;
create policy statistics_notice_read on public.statistics_source_notifications for select to authenticated using(
 exists(select 1 from public.users u where u.auth_user_id=(select auth.uid()) and coalesce(u.is_active,u."isActive",true) and
 (u.role in ('SYSTEM_ADMIN','SUPERVISOR','SCHEDULER','FINANCE','PHYSICIAN_ADMIN','RADIOGRAPHER_STAFF') or coalesce(u.is_radiographer,u."isRadiographer",false) or
 coalesce(u.permissions,'{}') && array['stats_view','dashboard_staff_view','dashboard_station_view','dashboard_today_view','view_cloud_schedule']))
);
create schema if not exists statistics_internal;
revoke all on schema statistics_internal from public,anon,authenticated;
-- Definer is required solely to write notices after an already-authorized source write.
-- No row contents are read or returned; the source is bounded to this fixed allowlist.
create or replace function statistics_internal.notice_source_change() returns trigger
language plpgsql security definer set search_path='' as $$
declare notice_source text;has_rows boolean;
begin
 if tg_op='DELETE' then select exists(select 1 from old_rows) into has_rows;
 else select exists(select 1 from new_rows) into has_rows;end if;
 if not has_rows then return null;end if;
 notice_source:=case tg_table_name when 'radiographer_daily_workload' then 'daily' when 'radiographer_workload' then 'monthly' when 'radiographer_teaching_allocations' then 'teaching' when 'users' then 'staff' when 'shifts' then 'roster' when 'leaves' then 'roster' end;
 if tg_table_schema<>'public' or notice_source is null then raise exception 'Unsupported statistics source';end if;
 insert into public.statistics_source_notifications(source,version,changed_at) values(notice_source,gen_random_uuid(),clock_timestamp())
 on conflict(source) do update set version=excluded.version,changed_at=excluded.changed_at;
 return null;
end $$;
revoke all on function statistics_internal.notice_source_change() from public,anon,authenticated;
do $$
declare target text;rel regclass;
begin
 foreach target in array array['radiographer_daily_workload','radiographer_workload','radiographer_teaching_allocations','users','shifts','leaves'] loop
  rel:=to_regclass(format('public.%I',target));if rel is null then raise exception 'Missing statistics source: %',target;end if;
  if not(select relrowsecurity from pg_class where oid=rel) then raise exception 'Source RLS must be enabled: %',target;end if;
  execute format('drop trigger if exists statistics_notice_insert on public.%I',target);
  execute format('drop trigger if exists statistics_notice_update on public.%I',target);
  execute format('drop trigger if exists statistics_notice_delete on public.%I',target);
  execute format('create trigger statistics_notice_insert after insert on public.%I referencing new table as new_rows for each statement execute function statistics_internal.notice_source_change()',target);
  execute format('create trigger statistics_notice_update after update on public.%I referencing new table as new_rows for each statement execute function statistics_internal.notice_source_change()',target);
  execute format('create trigger statistics_notice_delete after delete on public.%I referencing old table as old_rows for each statement execute function statistics_internal.notice_source_change()',target);
 end loop;
 if not exists(select 1 from pg_publication where pubname='supabase_realtime') then raise exception 'Realtime publication is missing';end if;
 if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='statistics_source_notifications') then
  alter publication supabase_realtime add table public.statistics_source_notifications;
 end if;
end $$;
