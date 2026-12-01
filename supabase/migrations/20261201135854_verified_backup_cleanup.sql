create schema if not exists maintenance;
revoke all on schema maintenance from public,anon;
grant usage on schema maintenance to authenticated;
create table maintenance.backup_jobs (
 id uuid primary key default gen_random_uuid(),owner_id uuid not null,
 mode text not null check(mode in ('full','archive')),created_at timestamptz not null default now(),
 expires_at timestamptz not null default now()+interval '24 hours',requested_before date,effective_before date,
 manifest jsonb not null,verified_pages jsonb not null default '{}',cycle_digest text not null,
 verified_at timestamptz,consumed_at timestamptz
);
alter table maintenance.backup_jobs enable row level security;
revoke all on maintenance.backup_jobs from public,anon,authenticated;
create function maintenance.cycle_fingerprint() returns text language sql stable set search_path='' as $$
 select encode(sha256(convert_to(coalesce(jsonb_agg(value order by value::text),'[]'::jsonb)::text,'UTF8')),'hex') from (
 select jsonb_build_object('type','user','id',id,'cycles',personal_cycles) value from public.users
 union all select jsonb_build_object('type','doctor','id',id,'cycles',personal_cycles) from public.doctors
 union all select jsonb_build_object('type','default','cycles',data->'cycles','health',data->'healthMgmtCycles') from public.settings
 union all select jsonb_build_object('type','health','staff',staff_id,'campus',campus,'cycle',cycle_id,'start',start_date,'end',end_date) from public.health_mgmt_personal_cycles
 ) s;
$$;
create function maintenance.catalog() returns table(table_name text,category text,date_column text)
language sql stable set search_path='' as $$
 select c.table_name::text, m.category,m.date_column
 from information_schema.tables c
 left join (values
 ('shifts','radiographer','date'),('leaves','radiographer','endDate'),('radiographer_teaching_allocations','radiographer','date'),
 ('doctor_shifts','physician','date'),('health_mgmt_shifts','health','date'),('administrative_shifts','administrative','date'),
 ('anesthesia_shifts','anesthesia','date'),('cloud_schedule_entries','cloud','date'),('gene_appointments','gene','date'),
 ('meeting_room_bookings','meeting','date'),('radiographer_daily_workload','radio_workload','date'),
 ('radiographer_workload','radio_workload','@month'),('physician_workload_daily','physician_workload','date'),
 ('equipment_visit_monthly','equipment','@month'),('radiographer_exam_duration_daily','duration','exam_date'),
 ('radiographer_exam_duration_sync_days','duration','exam_date'),('health_mgmt_load_daily','health_load','exam_date'),
 ('health_mgmt_load_sync_days','health_load','exam_date'),('operation_logs','logs','@timestamp')
 ) m(table_name,category,date_column) on m.table_name=c.table_name
 where c.table_schema='public' and c.table_type='BASE TABLE' order by c.table_name;
$$;

create function maintenance.predicate(p_table text,p_before date) returns text
language plpgsql stable set search_path='' as $$
declare col text;
begin
 select date_column into col from maintenance.catalog() where table_name=p_table;
 if not found then raise exception '不支援的資料表'; end if;
 if p_before is null then return 'true'; end if;
 if col is null then raise exception '設定與人員資料不可依日期清除'; end if;
 if col='@month' then return format('(make_date(t.year::int,t.month::int,1)+interval ''1 month'')::date <= %L::date',p_before); end if;
 if col='@timestamp' then return format('(t.timestamp::timestamptz at time zone ''Asia/Taipei'')::date < %L::date',p_before); end if;
 return format('t.%I::date < %L::date',col,p_before);
end $$;

create function maintenance.snapshot(p_table text,p_before date) returns jsonb
language plpgsql stable set search_path='' as $$
declare result jsonb; pred text;
begin
 pred:=maintenance.predicate(p_table,p_before);
 execute format($q$
  with rows as (select to_jsonb(t) as row, (row_number() over(order by to_jsonb(t)::text)-1)/500 as page
   from public.%I t where %s), chunks as (
   select page,count(*) as n,encode(sha256(convert_to(jsonb_agg(row order by row::text)::text,'UTF8')),'hex') as hash
   from rows group by page)
  select jsonb_build_object('count',coalesce(sum(n),0),'hashes',coalesce(jsonb_agg(hash order by page),'[]'::jsonb)) from chunks
 $q$,p_table,pred) into result;
 return result;
end $$;

-- Only this private entrypoint is privileged; every request rechecks the live
-- administrator record and owner identity. Public RPC is an invoker wrapper.
create function maintenance.backup_rpc(p_action text,p_payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' set statement_timeout='120s' as $$
declare j maintenance.backup_jobs; item record; tbl text; mode text; cutoff date; effective date;
 manifest jsonb:='{}'; snap jsonb; rows jsonb; n integer; page integer; key text; expected text;
 cycle_start date; deleted bigint; result jsonb:='{}';
begin
 if auth.uid() is null or not exists(select 1 from public.users u where u.auth_user_id=auth.uid()
   and u.role='SYSTEM_ADMIN' and coalesce(u.is_active,u."isActive",true)) then
   raise exception '僅系統管理員可備份或清理資料';
 end if;
 if p_action='plan' then
   mode:=p_payload->>'mode';
   if mode not in ('full','archive') or mode is null then raise exception '備份類型錯誤'; end if;
   if mode='archive' then
     cutoff:=(p_payload->>'before')::date;
     if cutoff is null or cutoff>(now() at time zone 'Asia/Taipei')::date then raise exception '清理日期不可晚於今天'; end if;
     if jsonb_typeof(p_payload->'categories')<>'array' or jsonb_array_length(p_payload->'categories')=0 then raise exception '請選擇資料類別'; end if;
     if exists(select 1 from jsonb_array_elements_text(p_payload->'categories') x where not exists(select 1 from maintenance.catalog() c where c.category=x)) then raise exception '不支援的清理類別'; end if;
     -- Protect both saved personal cycles and default cycles crossing the cutoff.
     select min((c->>'startDate')::date) into cycle_start from (
       select value c from public.users u cross join lateral jsonb_each(coalesce(u.personal_cycles,'{}'))
       union all select value from public.doctors d cross join lateral jsonb_each(coalesce(d.personal_cycles,'{}'))
       union all select value from public.settings s cross join lateral jsonb_array_elements(coalesce(s.data->'cycles','[]'))
       union all select value from public.settings s cross join lateral jsonb_array_elements(coalesce(s.data->'healthMgmtCycles','[]'))
       union all select jsonb_build_object('startDate',start_date,'endDate',end_date) from public.health_mgmt_personal_cycles
     ) cycles where (c->>'startDate')::date<cutoff and (c->>'endDate')::date>=cutoff;
     effective:=least(cutoff,coalesce(cycle_start,cutoff));
   end if;
   for item in select * from maintenance.catalog() where mode='full' or category in(select jsonb_array_elements_text(p_payload->'categories')) loop
     snap:=maintenance.snapshot(item.table_name,effective);
     manifest:=manifest||jsonb_build_object(item.table_name,snap||jsonb_build_object('category',item.category));
   end loop;
   if manifest='{}' then raise exception '沒有可備份的資料表'; end if;
   -- Retain only lightweight, short-lived verification receipts (no copied rows).
   delete from maintenance.backup_jobs where expires_at<now()-interval '7 days';
   insert into maintenance.backup_jobs(owner_id,mode,requested_before,effective_before,manifest,cycle_digest)
    values(auth.uid(),mode,cutoff,effective,manifest,maintenance.cycle_fingerprint()) returning * into j;
   return jsonb_build_object('id',j.id,'mode',j.mode,'createdAt',j.created_at,'expiresAt',j.expires_at,
     'requestedBefore',j.requested_before,'effectiveBefore',j.effective_before,'manifest',j.manifest,'pageSize',500);
 end if;
 select * into j from maintenance.backup_jobs where id=(p_payload->>'id')::uuid and owner_id=auth.uid() for update;
 if not found or j.expires_at<=now() or j.consumed_at is not null then raise exception '備份作業已失效，請重新建立'; end if;
 if p_action in ('page','verify_page') then
   tbl:=p_payload->>'table'; page:=(p_payload->>'page')::integer;
   if not j.manifest ? tbl or page is null or page<0 then raise exception '備份分頁錯誤'; end if;
   expected:=j.manifest->tbl->'hashes'->>page;
   if expected is null then raise exception '備份分頁不存在'; end if;
   if p_action='page' then
     execute format('select coalesce(jsonb_agg(row order by row::text),''[]''::jsonb) from (select to_jsonb(t) row from public.%I t where %s order by to_jsonb(t)::text limit 500 offset %s) s',
       tbl,maintenance.predicate(tbl,j.effective_before),page*500) into rows;
   else rows:=p_payload->'rows'; end if;
   if jsonb_typeof(rows)<>'array' or jsonb_array_length(rows)>500 then raise exception '備份內容格式錯誤'; end if;
   select encode(sha256(convert_to(coalesce(jsonb_agg(value order by value::text),'[]'::jsonb)::text,'UTF8')),'hex') into key from jsonb_array_elements(rows);
   if key is distinct from expected then raise exception '備份內容不符或資料已變更，請重新備份'; end if;
   if p_action='page' then return rows; end if;
   update maintenance.backup_jobs set verified_pages=verified_pages||jsonb_build_object(tbl||':'||page,true) where id=j.id;
   return jsonb_build_object('ok',true);
 elsif p_action='seal' then
   for item in select * from jsonb_each(j.manifest) loop
     for page in 0..jsonb_array_length(item.value->'hashes')-1 loop
       if not coalesce((j.verified_pages->>(item.key||':'||page))::boolean,false) then raise exception '尚未完整核對備份檔'; end if;
     end loop;
   end loop;
   update maintenance.backup_jobs set verified_at=now() where id=j.id;
   return jsonb_build_object('verified',true);
 elsif p_action='purge' then
   if j.mode<>'archive' or j.verified_at is null or p_payload->>'confirmation' is distinct from '確認清除' then raise exception '請先下載並核對分類備份，再輸入確認清除'; end if;
   -- Lock all affected tables first. Recheck every hash before any deletion.
   lock table public.users,public.doctors,public.settings,public.health_mgmt_personal_cycles in share row exclusive mode;
   if maintenance.cycle_fingerprint() is distinct from j.cycle_digest then raise exception '個人週期或預設週期已變更，請重新備份'; end if;
   for tbl in select jsonb_object_keys(j.manifest) order by 1 loop execute format('lock table public.%I in share row exclusive mode',tbl); end loop;
   for item in select * from jsonb_each(j.manifest) loop
     snap:=maintenance.snapshot(item.key,j.effective_before);
     if snap->'hashes' is distinct from item.value->'hashes' or snap->'count' is distinct from item.value->'count' then raise exception '資料已變更，未執行任何清除；請重新備份'; end if;
   end loop;
   for tbl in select jsonb_object_keys(j.manifest) order by 1 loop
     execute format('delete from public.%I t where %s',tbl,maintenance.predicate(tbl,j.effective_before));
     get diagnostics deleted=row_count;
     result:=result||jsonb_build_object(tbl,deleted);
   end loop;
   update maintenance.backup_jobs set consumed_at=now() where id=j.id;
   return jsonb_build_object('deleted',result);
 end if;
 raise exception '未知的備份操作';
end $$;
revoke all on all functions in schema maintenance from public,anon,authenticated;
grant usage on schema maintenance to authenticated;
grant execute on function maintenance.backup_rpc(text,jsonb) to authenticated;
create function public.manage_database_backup(p_action text,p_payload jsonb default '{}') returns jsonb
language sql security invoker set search_path='' as $$select maintenance.backup_rpc(p_action,p_payload)$$;
revoke all on function public.manage_database_backup(text,jsonb) from public,anon;
grant execute on function public.manage_database_backup(text,jsonb) to authenticated;

comment on function public.manage_database_backup(text,jsonb) is 'System administrator verified business-data backups and atomic category cleanup. Auth and Storage require platform backups.';
