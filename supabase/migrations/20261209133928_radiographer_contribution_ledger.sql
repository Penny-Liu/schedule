begin;
create table public.radiographer_contribution_records (
 id uuid primary key default gen_random_uuid(),staff_id text not null references public.users(id),
 kind text not null check(kind in ('event','review','void')),
 parent_id uuid references public.radiographer_contribution_records(id) deferrable initially deferred,
 record_date date not null,event_date date not null,
 category text check(category in ('support','coordination','improvement','project','commendation','special')),
 title text,action_text text,result_text text,note text,decision text,trial_score numeric(5,2),
 created_by text not null references public.users(id),author_name text not null,created_at timestamptz not null default now(),
 check(case when kind='event' then parent_id is null and category is not null and length(trim(title)) between 1 and 120 and title is not null and length(trim(action_text)) between 1 and 2000 and action_text is not null and length(trim(result_text)) between 1 and 2000 and result_text is not null and note is null and decision is null and trial_score is null else parent_id is not null and category is null and title is null and action_text is null and result_text is null and note is not null and length(trim(note)) between 1 and 2000 end),
 check(case when kind='review' then decision is not null and decision in ('approved','rejected') and (trial_score is null or (decision='approved' and trial_score between 0 and 100)) else decision is null and trial_score is null end)
);
create index contribution_subject_date_idx on public.radiographer_contribution_records(staff_id,event_date,created_at,id);
create index contribution_parent_idx on public.radiographer_contribution_records(parent_id);
create unique index contribution_one_void_idx on public.radiographer_contribution_records(parent_id) where kind='void';
alter table public.radiographer_contribution_records enable row level security;
revoke all on public.radiographer_contribution_records from public,anon,authenticated;
grant select,insert on public.radiographer_contribution_records to authenticated;
create policy contribution_read on public.radiographer_contribution_records for select to authenticated using(
 exists(select 1 from public.users u where u.auth_user_id=(select auth.uid()) and coalesce((to_jsonb(u)->>'is_active')::boolean,(to_jsonb(u)->>'isActive')::boolean,true) and (u.id=staff_id or u.role in ('SYSTEM_ADMIN','SUPERVISOR')))
);
create policy contribution_write on public.radiographer_contribution_records for insert to authenticated with check(
 exists(select 1 from public.users u where u.auth_user_id=(select auth.uid()) and coalesce((to_jsonb(u)->>'is_active')::boolean,(to_jsonb(u)->>'isActive')::boolean,true) and u.id=created_by and (u.role in ('SYSTEM_ADMIN','SUPERVISOR') or (u.id=staff_id and kind='event')))
);
create schema if not exists contribution_internal;
revoke all on schema contribution_internal from public,anon,authenticated;
create function contribution_internal.validate_record() returns trigger language plpgsql security invoker set search_path='' as $$
declare actor public.users;linked public.radiographer_contribution_records;
begin
 if TG_OP<>'INSERT' then raise exception 'Append-only: use a correction event'; end if;
 if auth.uid() is null then raise exception 'Secure login required'; end if;
 if current_user=(select pg_get_userbyid(c.relowner) from pg_class c where c.oid='public.radiographer_contribution_records'::regclass) then
  if not exists(select 1 from public.users u where u.auth_user_id=auth.uid() and u.role='SYSTEM_ADMIN' and coalesce((to_jsonb(u)->>'is_active')::boolean,(to_jsonb(u)->>'isActive')::boolean,true)) then raise exception 'System administrator required for restore'; end if;
  return new;
 end if;
 select * into strict actor from public.users u where u.auth_user_id=auth.uid() and coalesce((to_jsonb(u)->>'is_active')::boolean,(to_jsonb(u)->>'isActive')::boolean,true);
 if actor.role not in ('SYSTEM_ADMIN','SUPERVISOR') and not(new.kind='event' and new.staff_id=actor.id) then raise exception 'Supervisor review required'; end if;
 if not exists(select 1 from public.users u where u.id=new.staff_id and u.is_radiographer=true) then raise exception 'Radiographer subject required'; end if;
 new.created_by:=actor.id;new.author_name:=actor.name;
 if new.record_date>(now() at time zone 'Asia/Taipei')::date then raise exception 'Future record not allowed'; end if;
 if new.kind='event' then new.event_date:=new.record_date;
 else
  perform pg_advisory_xact_lock(hashtextextended(new.parent_id::text,0));
  select * into linked from public.radiographer_contribution_records where id=new.parent_id;
  if linked.id is null or linked.kind<>'event' or linked.staff_id<>new.staff_id or new.record_date<linked.record_date then raise exception 'Invalid linked event'; end if;
  if exists(select 1 from public.radiographer_contribution_records r where r.kind='void' and r.parent_id=linked.id) then raise exception 'Event is void'; end if;
  new.event_date:=linked.event_date;
 end if;
 new.created_at:=clock_timestamp();
 return new;
end $$;
revoke all on function contribution_internal.validate_record() from public,anon,authenticated;
create trigger contribution_validate before insert or update or delete on public.radiographer_contribution_records for each row execute function contribution_internal.validate_record();
comment on table public.radiographer_contribution_records is 'Append-only contribution events and human review; trial scores are not salary or approved PPF. Retained outside date cleanup, included in business backup.';
commit;
