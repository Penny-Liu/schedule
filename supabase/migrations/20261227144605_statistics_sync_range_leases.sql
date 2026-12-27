-- Service-only coordination BEFORE Salesforce reads; no source/customer data is stored.
create schema if not exists statistics_internal;
revoke all on schema statistics_internal from public,anon,authenticated;
grant usage on schema statistics_internal to service_role;
create table if not exists statistics_internal.sync_leases (
 module text primary key check(module in ('health_mgmt','exam_duration')),
 owner uuid,expires_at timestamptz,started_at timestamptz,days date[],contract text,
 completed_started_at timestamptz,completed_days date[],completed_contract text
);
revoke all on statistics_internal.sync_leases from public,anon,authenticated;
grant select,insert,update on statistics_internal.sync_leases to service_role;
alter table statistics_internal.sync_leases enable row level security;
create or replace function public.statistics_sync_lease(p_action text,p_module text,p_owner uuid,p_dates date[] default null,p_requested_at timestamptz default null,p_contract text default 'v1')
returns jsonb language plpgsql security invoker set search_path='' set lock_timeout='5s' as $$
declare lease statistics_internal.sync_leases%rowtype;requested timestamptz:=coalesce(p_requested_at,clock_timestamp());
begin
 if p_contract is null or length(p_contract) not between 1 and 160 then raise exception 'Invalid sync contract';end if;
 if p_module is null or p_module not in ('health_mgmt','exam_duration') or p_owner is null or p_action is null or p_action not in ('claim','renew','release','complete') then raise exception 'Invalid sync lease';end if;
 if p_action='claim' and (p_dates is null or cardinality(p_dates) not between 1 and 367 or array_position(p_dates,null) is not null) then raise exception 'Invalid sync lease dates';end if;
 insert into statistics_internal.sync_leases(module) values(p_module) on conflict do nothing;
 select * into lease from statistics_internal.sync_leases where module=p_module for update;
 if p_action='claim' then
  -- Only join a successful source read that STARTED after this request arrived.
  if lease.completed_started_at>=requested and lease.completed_days @> p_dates and lease.completed_contract=p_contract then return jsonb_build_object('state','joined','requested_at',requested);end if;
  if lease.owner is not null and lease.expires_at>clock_timestamp() and lease.owner<>p_owner then
   return jsonb_build_object('state','busy','requested_at',requested,'retry_after_seconds',15);
  end if;
  if lease.owner=p_owner and lease.expires_at>clock_timestamp() then return jsonb_build_object('state','acquired','started_at',lease.started_at,'requested_at',requested);end if;
  update statistics_internal.sync_leases set owner=p_owner,expires_at=clock_timestamp()+interval '120 seconds',started_at=clock_timestamp(),contract=p_contract,days=(select array_agg(distinct d order by d) from unnest(p_dates) d) where module=p_module returning * into lease;
  return jsonb_build_object('state','acquired','started_at',lease.started_at,'requested_at',requested);
 end if;
 if lease.owner is distinct from p_owner or lease.expires_at<=clock_timestamp() then raise exception '同步執行權已失效，未繼續寫入';end if;
 if p_action='renew' then update statistics_internal.sync_leases set expires_at=clock_timestamp()+interval '120 seconds' where module=p_module;
 else
  update statistics_internal.sync_leases set owner=null,expires_at=null,
   completed_started_at=case when p_action='complete' then lease.started_at else completed_started_at end,
   completed_days=case when p_action='complete' then lease.days else completed_days end,
   completed_contract=case when p_action='complete' then lease.contract else completed_contract end where module=p_module;
 end if;
 return jsonb_build_object('state',p_action);
end $$;
revoke all on function public.statistics_sync_lease(text,text,uuid,date[],timestamptz,text) from public,anon,authenticated;
grant execute on function public.statistics_sync_lease(text,text,uuid,date[],timestamptz,text) to service_role;

create or replace function public.sync_statistics_snapshot_day_leased(p_module text,p_date date,p_rows jsonb,p_captured_at timestamptz,p_owner uuid)
returns text language plpgsql security invoker set search_path='' set lock_timeout='5s' as $$
declare lease statistics_internal.sync_leases%rowtype;result text;
begin
 select * into lease from statistics_internal.sync_leases where module=p_module for update;
 if not found or lease.owner is distinct from p_owner or lease.expires_at<=clock_timestamp() or lease.started_at is distinct from p_captured_at or not(p_date=any(lease.days)) then raise exception '同步執行權已失效或日期超出範圍，未寫入快照';end if;
 result:=public.sync_statistics_snapshot_day(p_module,p_date,p_rows,p_captured_at);
 update statistics_internal.sync_leases set expires_at=clock_timestamp()+interval '120 seconds' where module=p_module;
 return result;
end $$;
revoke all on function public.sync_statistics_snapshot_day_leased(text,date,jsonb,timestamptz,uuid) from public,anon,authenticated;
grant execute on function public.sync_statistics_snapshot_day_leased(text,date,jsonb,timestamptz,uuid) to service_role;
