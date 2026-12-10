-- Publish scheduling/configuration rows already readable through their existing RLS.
-- No row data, grants or policies are changed. Account/password and operation-log tables are excluded.
begin;
do $$
declare target text; relation regclass;
begin
 if not exists(select 1 from pg_publication where pubname='supabase_realtime') then
  raise exception 'supabase_realtime publication is missing';
 end if;
 foreach target in array array['settings','doctors','doctor_shifts','health_mgmt_staff','health_mgmt_shifts','leaves','anesthesia_staff','anesthesia_shifts','meeting_room_bookings','cloud_schedule_entries','administrative_staff','administrative_shifts'] loop
  relation:=to_regclass(format('public.%I',target));
  if relation is null then raise exception 'Required table public.% is missing',target; end if;
  if not (select relrowsecurity from pg_class where oid=relation) then raise exception 'Enable and review RLS for public.% before publishing',target; end if;
  if not exists(select 1 from pg_constraint where conrelid=relation and contype='p') then raise exception 'Primary key required for public.% realtime updates',target; end if;
  if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename=target) then
   execute format('alter publication supabase_realtime add table public.%I',target);
  end if;
 end loop;
end $$;
commit;
