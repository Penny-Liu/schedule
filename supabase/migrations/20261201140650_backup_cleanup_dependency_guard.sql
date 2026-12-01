create or replace function maintenance.backup_rpc(p_action text,p_payload jsonb default '{}') returns jsonb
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
   if exists(select 1 from pg_catalog.pg_constraint c join pg_catalog.pg_class t on t.oid=c.confrelid
      join pg_catalog.pg_namespace n on n.oid=t.relnamespace
      where c.contype='f' and c.confdeltype='c' and n.nspname='public' and j.manifest ? t.relname)
      or exists(select 1 from pg_catalog.pg_trigger g join pg_catalog.pg_class t on t.oid=g.tgrelid
      join pg_catalog.pg_namespace n on n.oid=t.relnamespace
      where not g.tgisinternal and (g.tgtype::int & 8)=8 and n.nspname='public' and j.manifest ? t.relname) then
      raise exception '資料表新增了連動刪除或刪除觸發器，請先由系統管理員檢查封存範圍';
   end if;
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

-- Receipts are deliberately inaccessible to direct clients, including admins.
create policy "No direct backup receipt access" on maintenance.backup_jobs
 for all to authenticated using(false) with check(false);
revoke all on function maintenance.backup_rpc(text,jsonb) from public,anon;
grant execute on function maintenance.backup_rpc(text,jsonb) to authenticated;
