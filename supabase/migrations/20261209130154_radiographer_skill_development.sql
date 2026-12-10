begin;
create table public.radiographer_skill_records (
 id uuid primary key default gen_random_uuid(),
 staff_id text not null references public.users(id),
 skill_id text not null check (skill_id in ('R1','C1','C2','C3','M1','M2','M3','S1','S2','S3','S4','MG')),
 kind text not null check (kind in ('quality','recognition','goal','practice','review','void')),
 parent_id uuid references public.radiographer_skill_records(id) deferrable initially deferred,
 record_date date not null,
 note text not null check (length(trim(note)) between 1 and 2000),
 sample_count integer,
 acceptable_count integer,
 mentor_id text references public.users(id),
 review_date date,
 outcome text,
 created_by text not null references public.users(id),
 author_name text not null,
 created_at timestamptz not null default now(),
 check (case when kind='quality' then sample_count between 1 and 10000 and acceptable_count between 0 and sample_count and acceptable_count is not null and sample_count is not null when kind='practice' then sample_count between 1 and 10000 and sample_count is not null and acceptable_count is null else sample_count is null and acceptable_count is null end),
 check (case when kind='goal' then mentor_id is not null and review_date is not null and review_date>=record_date else mentor_id is null and review_date is null end),
 check ((kind in ('practice','review','void')) = (parent_id is not null)),
 check (case when kind='recognition' then outcome is not null and outcome in ('needs_support','independent','stable','mentor') when kind='review' then outcome is not null and outcome in ('continue','completed','cancelled') else outcome is null end)
);
create index skill_records_subject_idx on public.radiographer_skill_records(staff_id,skill_id,created_at desc,id);
create index skill_records_parent_idx on public.radiographer_skill_records(parent_id);
create unique index skill_records_one_void_idx on public.radiographer_skill_records(parent_id) where kind='void';
alter table public.radiographer_skill_records enable row level security;
revoke all on public.radiographer_skill_records from public,anon,authenticated;
grant select,insert on public.radiographer_skill_records to authenticated;
create policy skill_records_select on public.radiographer_skill_records for select to authenticated using (
 exists(select 1 from public.users u where u.auth_user_id=(select auth.uid()) and coalesce((to_jsonb(u)->>'is_active')::boolean,(to_jsonb(u)->>'isActive')::boolean,true) and (u.id=staff_id or u.role in ('SYSTEM_ADMIN','SUPERVISOR')))
);
create policy skill_records_insert on public.radiographer_skill_records for insert to authenticated with check (
 exists(select 1 from public.users u where u.auth_user_id=(select auth.uid()) and coalesce((to_jsonb(u)->>'is_active')::boolean,(to_jsonb(u)->>'isActive')::boolean,true) and u.role in ('SYSTEM_ADMIN','SUPERVISOR') and u.id=created_by)
);
create schema if not exists skill_internal;
revoke all on schema skill_internal from public,anon,authenticated;
create function skill_internal.validate_radiographer_record() returns trigger language plpgsql security invoker set search_path='' as $$
declare actor_id text; actor_name text; linked public.radiographer_skill_records; today_taipei date := (now() at time zone 'Asia/Taipei')::date;
begin
 if TG_OP<>'INSERT' then raise exception 'Records are append-only; use a new correction record'; end if;
 if auth.uid() is null then raise exception 'Secure login required'; end if;
 -- Existing verified restore runs as table owner; preserve original audit fields.
 -- Authenticated API callers cannot assume the owner role. Deferred self-FK permits unordered backup chunks.
 if current_user = (select pg_get_userbyid(c.relowner) from pg_class c where c.oid='public.radiographer_skill_records'::regclass) then
  if not exists(select 1 from public.users u where u.auth_user_id=auth.uid() and u.role='SYSTEM_ADMIN' and coalesce((to_jsonb(u)->>'is_active')::boolean,(to_jsonb(u)->>'isActive')::boolean,true)) then raise exception 'System administrator required for restore'; end if;
  return new;
 end if;

 select u.id,u.name into strict actor_id,actor_name from public.users u where u.auth_user_id=auth.uid() and coalesce((to_jsonb(u)->>'is_active')::boolean,(to_jsonb(u)->>'isActive')::boolean,true) and u.role in ('SYSTEM_ADMIN','SUPERVISOR');
 new.created_by:=actor_id; new.author_name:=actor_name; new.created_at:=clock_timestamp();
 if new.record_date>today_taipei then raise exception 'Record date cannot be in future'; end if;
 if not exists(select 1 from public.users u where u.id=new.staff_id and u.is_radiographer=true) then raise exception 'Radiographer subject required'; end if;
 if new.kind='goal' and not exists(select 1 from public.users u where u.id=new.mentor_id and u.is_radiographer=true and coalesce((to_jsonb(u)->>'is_active')::boolean,(to_jsonb(u)->>'isActive')::boolean,true)) then raise exception 'Active radiographer mentor required'; end if;
 if new.parent_id is not null then
  perform pg_advisory_xact_lock(hashtextextended(new.parent_id::text,0));
  select * into linked from public.radiographer_skill_records where id=new.parent_id;
  if linked.id is null or linked.staff_id<>new.staff_id or linked.skill_id<>new.skill_id or new.record_date<linked.record_date then raise exception 'Invalid linked record'; end if;
  if new.kind='void' then
   if linked.kind not in ('quality','recognition','practice') then raise exception 'Only quality, recognition or practice records can be voided'; end if;
   if linked.kind='practice' and exists(select 1 from public.radiographer_skill_records r where r.parent_id=linked.parent_id and r.kind='review' and r.outcome in ('completed','cancelled')) then raise exception 'Practice evidence for closed goals must be retained'; end if;
  elsif new.kind in ('practice','review') then
   if linked.kind<>'goal' then raise exception 'Goal reference required'; end if;
   if exists(select 1 from public.radiographer_skill_records r where r.parent_id=linked.id and r.kind='review' and r.outcome in ('completed','cancelled')) then raise exception 'Goal is closed; create a new goal'; end if;
   if new.kind='review' and new.outcome='completed' and not exists(select 1 from public.radiographer_skill_records r where r.parent_id=linked.id and r.kind='practice' and not exists(select 1 from public.radiographer_skill_records v where v.kind='void' and v.parent_id=r.id)) then raise exception 'Practice and feedback evidence required before completion'; end if;
  end if;
 end if;
 return new;
end $$;
revoke all on function skill_internal.validate_radiographer_record() from public,anon,authenticated;
create trigger skill_records_validate before insert or update or delete on public.radiographer_skill_records for each row execute function skill_internal.validate_radiographer_record();
comment on table public.radiographer_skill_records is 'Append-only human review and training evidence. No automatic scheduling qualification or T-level changes. Retain outside routine date cleanup; included in business backup.';
commit;
