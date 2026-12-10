-- Stamp review time after obtaining the per-event lock so latest-review order follows serialization.
create or replace function contribution_internal.validate_record() returns trigger language plpgsql security invoker set search_path='' as $$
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
