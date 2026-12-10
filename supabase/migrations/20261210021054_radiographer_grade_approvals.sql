begin;
create table public.radiographer_grade_rubrics(
 id uuid primary key default gen_random_uuid(),title text not null check(length(trim(title)) between 1 and 120),
 status text not null check(status in ('draft','published')),criteria jsonb not null,
 based_on uuid references public.radiographer_grade_rubrics(id) deferrable initially deferred,
 note text not null check(length(trim(note)) between 1 and 2000),
 created_by text not null references public.users(id),author_name text not null,created_at timestamptz not null default now()
);
create table public.radiographer_grade_approvals(
 id uuid primary key default gen_random_uuid(),staff_id text not null references public.users(id),kind text not null check(kind in ('approve','void')),
 level integer,rubric_id uuid references public.radiographer_grade_rubrics(id),effective_date date,
 previous_id uuid references public.radiographer_grade_approvals(id) deferrable initially deferred,
 target_id uuid references public.radiographer_grade_approvals(id) deferrable initially deferred,
 reason text not null check(length(trim(reason)) between 1 and 2000),evidence text,
 created_by text not null references public.users(id),author_name text not null,created_at timestamptz not null default now(),
 check(case when kind='approve' then level is not null and level between 1 and 10 and rubric_id is not null and effective_date is not null and target_id is null and evidence is not null and length(trim(evidence)) between 1 and 4000 else level is null and rubric_id is null and effective_date is null and target_id is not null and evidence is null end)
);
create index grade_rubric_time_idx on public.radiographer_grade_rubrics(created_at desc,id);
create index grade_subject_effective_idx on public.radiographer_grade_approvals(staff_id,effective_date desc,created_at desc,id);
create unique index grade_one_void_idx on public.radiographer_grade_approvals(target_id) where kind='void';
alter table public.radiographer_grade_rubrics enable row level security;
alter table public.radiographer_grade_approvals enable row level security;
revoke all on public.radiographer_grade_rubrics,public.radiographer_grade_approvals from public,anon,authenticated;
grant select,insert on public.radiographer_grade_rubrics,public.radiographer_grade_approvals to authenticated;
create policy grade_rubrics_read on public.radiographer_grade_rubrics for select to authenticated using(
 exists(select 1 from public.users u where u.auth_user_id=(select auth.uid()) and coalesce((to_jsonb(u)->>'is_active')::boolean,(to_jsonb(u)->>'isActive')::boolean,true) and (status='published' or u.role in ('SYSTEM_ADMIN','SUPERVISOR')))
);
create policy grade_rubrics_write on public.radiographer_grade_rubrics for insert to authenticated with check(
 exists(select 1 from public.users u where u.auth_user_id=(select auth.uid()) and coalesce((to_jsonb(u)->>'is_active')::boolean,(to_jsonb(u)->>'isActive')::boolean,true) and u.role in ('SYSTEM_ADMIN','SUPERVISOR') and u.id=created_by)
);
create policy grade_approvals_read on public.radiographer_grade_approvals for select to authenticated using(
 exists(select 1 from public.users u where u.auth_user_id=(select auth.uid()) and coalesce((to_jsonb(u)->>'is_active')::boolean,(to_jsonb(u)->>'isActive')::boolean,true) and (u.id=staff_id or u.role in ('SYSTEM_ADMIN','SUPERVISOR')))
);
create policy grade_approvals_write on public.radiographer_grade_approvals for insert to authenticated with check(
 exists(select 1 from public.users u where u.auth_user_id=(select auth.uid()) and coalesce((to_jsonb(u)->>'is_active')::boolean,(to_jsonb(u)->>'isActive')::boolean,true) and u.role in ('SYSTEM_ADMIN','SUPERVISOR') and u.id=created_by)
);
create schema if not exists grade_internal;
revoke all on schema grade_internal from public,anon,authenticated;
create function grade_internal.validate_record() returns trigger language plpgsql security invoker set search_path='' as $$
declare actor public.users;row_data jsonb;field_name text;idx integer;filled boolean;latest_id uuid;linked public.radiographer_grade_approvals;
begin
 if TG_OP<>'INSERT' then raise exception 'Append-only; create a new version or correction'; end if;
 if auth.uid() is null then raise exception 'Secure login required'; end if;
 if current_user=(select pg_get_userbyid(c.relowner) from pg_class c where c.oid=TG_RELID) then
  if not exists(select 1 from public.users u where u.auth_user_id=auth.uid() and u.role='SYSTEM_ADMIN' and coalesce((to_jsonb(u)->>'is_active')::boolean,(to_jsonb(u)->>'isActive')::boolean,true)) then raise exception 'System administrator required for restore'; end if;
  return new;
 end if;
 select * into strict actor from public.users u where u.auth_user_id=auth.uid() and coalesce((to_jsonb(u)->>'is_active')::boolean,(to_jsonb(u)->>'isActive')::boolean,true) and u.role in ('SYSTEM_ADMIN','SUPERVISOR');
 new.created_by:=actor.id;new.author_name:=actor.name;
 if TG_TABLE_NAME='radiographer_grade_rubrics' then
  if new.based_on is not null and (new.based_on=new.id or not exists(select 1 from public.radiographer_grade_rubrics r where r.id=new.based_on)) then raise exception 'Invalid base rubric version'; end if;
  if jsonb_typeof(new.criteria)<>'array' or jsonb_array_length(new.criteria)<>10 then raise exception 'T1 to T10 required'; end if;
  for idx in 0..9 loop
   row_data:=new.criteria->idx;filled:=false;
   if jsonb_typeof(row_data)<>'object' or row_data->>'level' is distinct from (idx+1)::text then raise exception 'Ordered T1 to T10 required'; end if;
   foreach field_name in array array['technical','quality','teaching','leadership','experience'] loop
    if jsonb_typeof(row_data->field_name) is distinct from 'string' or length(row_data->>field_name)>2000 then raise exception 'Invalid criteria text'; end if;
    if length(trim(row_data->>field_name))>0 then filled:=true;end if;
   end loop;
   if new.status='published' and not filled then raise exception 'Blank criteria cannot be published'; end if;
  end loop;
 else
  perform pg_advisory_xact_lock(hashtextextended('grade:'||new.staff_id,0));
  select id into latest_id from public.radiographer_grade_approvals where staff_id=new.staff_id order by created_at desc,id desc limit 1;
  if new.previous_id is distinct from latest_id then raise exception 'Grade history changed; refresh before approving'; end if;
  if not exists(select 1 from public.users u where u.id=new.staff_id and u.is_radiographer=true) then raise exception 'Radiographer subject required';end if;
  if new.kind='approve' then
   if not exists(select 1 from public.radiographer_grade_rubrics r where r.id=new.rubric_id and r.status='published') then raise exception 'Published rubric required';end if;
  else
   select * into linked from public.radiographer_grade_approvals where id=new.target_id;
   if linked.id is null or linked.kind<>'approve' or linked.staff_id<>new.staff_id then raise exception 'Invalid approval to void'; end if;
  end if;
 end if;
 new.created_at:=clock_timestamp();return new;
end $$;
revoke all on function grade_internal.validate_record() from public,anon,authenticated;
create trigger grade_rubric_validate before insert or update or delete on public.radiographer_grade_rubrics for each row execute function grade_internal.validate_record();
create trigger grade_approval_validate before insert or update or delete on public.radiographer_grade_approvals for each row execute function grade_internal.validate_record();
comment on table public.radiographer_grade_rubrics is 'Versioned T1-T10 criteria; blank drafts are allowed, publication requires criteria per level. No automatic grade thresholds.';
comment on table public.radiographer_grade_approvals is 'Manual grade approvals with effective dates, version references and append-only audit. Does not change scheduling skills or salary. Retain outside date cleanup; included in full business backup.';
commit;
