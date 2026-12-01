create table maintenance.restore_jobs(
 id uuid primary key default gen_random_uuid(),owner_id uuid not null,
 created_at timestamptz not null default now(),expires_at timestamptz not null default now()+interval '24 hours',
 source_created_at timestamptz not null,manifest jsonb not null,preview jsonb,consumed_at timestamptz
);
create table maintenance.restore_chunks(
 job_id uuid not null references maintenance.restore_jobs(id) on delete cascade,
 table_name text not null,page integer not null check(page>=0),rows jsonb not null check(jsonb_typeof(rows)='array'),
 primary key(job_id,table_name,page)
);
create index restore_jobs_expiry on maintenance.restore_jobs(expires_at);
alter table maintenance.restore_jobs enable row level security;
alter table maintenance.restore_chunks enable row level security;
revoke all on maintenance.restore_jobs,maintenance.restore_chunks from public,anon,authenticated;
create policy "Restore receipts are internal" on maintenance.restore_jobs for all to authenticated using(false) with check(false);
create policy "Restore staging is internal" on maintenance.restore_chunks for all to authenticated using(false) with check(false);

create function maintenance.restore_key_match(p_table text) returns text
language plpgsql stable set search_path='' as $$
declare predicate text;
begin
 if not exists(select 1 from maintenance.catalog() where table_name=p_table) then raise exception '不支援的還原資料表'; end if;
 select string_agg(format('t.%1$I = r.%1$I',a.attname),' and ' order by k.n)
 into predicate from pg_constraint c cross join lateral unnest(c.conkey) with ordinality k(attnum,n)
 join pg_attribute a on a.attrelid=c.conrelid and a.attnum=k.attnum
 where c.conrelid=to_regclass(format('public.%I',p_table)) and c.contype='p';
 if predicate is null then raise exception '資料表 % 沒有主鍵，無法安全還原',p_table; end if;
 return predicate;
end $$;

create function maintenance.restore_rpc(p_action text,p_payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' set statement_timeout='55s' as $$
#variable_conflict use_variable
declare j maintenance.restore_jobs;item record;chunk record;table_name text;page integer;rows jsonb;hash text;
 manifest jsonb;info jsonb;result jsonb:='{}';total bigint;missing bigint;added bigint;table_added bigint;
 columns_sql text;select_sql text;predicate text;tables_left text[];done text[]:=array[]::text[];progress boolean;
 column_name text;sequence_name text;sequence_value bigint;max_value bigint;first_row jsonb;
begin
 if auth.uid() is null or not exists(select 1 from public.users u where u.auth_user_id=auth.uid()
   and u.role='SYSTEM_ADMIN' and coalesce(u.is_active,u."isActive",true)) then raise exception '僅系統管理員可還原資料'; end if;
 if p_action='sweep' then
   delete from maintenance.restore_jobs where expires_at<now();
   return jsonb_build_object('cleaned',true);
 end if;
 if p_action='prepare' then
   manifest:=p_payload->'manifest';
   if p_payload->>'format' is distinct from 'schedule-business-backup' or p_payload->>'version' is distinct from '1'
      or jsonb_typeof(manifest) is distinct from 'object' or manifest='{}' then raise exception '備份檔格式或版本不支援'; end if;
   for item in select * from jsonb_each(manifest) loop
     perform maintenance.restore_key_match(item.key);
     if jsonb_typeof(item.value->'hashes') is distinct from 'array' or (item.value->>'count')::bigint<0
       or jsonb_array_length(item.value->'hashes')<>ceil((item.value->>'count')::numeric/500)::int
       or item.value->>'count' is null then raise exception '備份清單筆數不符'; end if;
     if exists(select 1 from jsonb_array_elements_text(item.value->'hashes') h where h !~ '^[a-f0-9]{64}$') then raise exception '備份摘要格式錯誤'; end if;
   end loop;
   delete from maintenance.restore_jobs where expires_at<now() or (owner_id=auth.uid() and consumed_at is null);
   insert into maintenance.restore_jobs(owner_id,source_created_at,manifest)
    values(auth.uid(),(p_payload->>'createdAt')::timestamptz,manifest) returning * into j;
   return jsonb_build_object('id',j.id,'expiresAt',j.expires_at);
 end if;
 select * into j from maintenance.restore_jobs where id=(p_payload->>'id')::uuid and owner_id=auth.uid() for update;
 if not found or j.expires_at<=now() or j.consumed_at is not null then raise exception '還原作業已失效，請重新選取備份檔'; end if;
 if p_action='cancel' then
   delete from maintenance.restore_jobs where id=j.id;
   return jsonb_build_object('cancelled',true);
 elsif p_action='upload' then
   table_name:=p_payload->>'table';page:=(p_payload->>'page')::int;rows:=p_payload->'rows';
   if not j.manifest ? table_name or page is null or page<0 or j.manifest->table_name->'hashes'->>page is null
      or jsonb_typeof(rows) is distinct from 'array' or jsonb_array_length(rows)<>least(500,(j.manifest->table_name->>'count')::bigint-page*500) then raise exception '還原分頁格式錯誤'; end if;
   select encode(sha256(convert_to(coalesce(jsonb_agg(value order by value::text),'[]')::text,'UTF8')),'hex') into hash from jsonb_array_elements(rows);
   if hash is distinct from j.manifest->table_name->'hashes'->>page then raise exception '備份檔內容毀損或被修改，無法還原'; end if;
   first_row:=rows->0;
   if exists(select 1 from jsonb_array_elements(rows) r where jsonb_typeof(r)<>'object'
      or (select array_agg(k order by k) from jsonb_object_keys(r) k) is distinct from (select array_agg(k order by k) from jsonb_object_keys(first_row) k)) then raise exception '同一資料表的備份欄位不一致'; end if;
   if exists(select 1 from jsonb_object_keys(first_row) k where not exists(select 1 from information_schema.columns c where c.table_schema='public' and c.table_name=table_name and c.column_name=k)) then raise exception '備份含目前版本不存在的欄位，請先確認資料庫版本'; end if;
   -- Missing or null primary keys must never generate replacement identifiers.
   for column_name in select a.attname from pg_constraint c cross join lateral unnest(c.conkey) k(attnum)
     join pg_attribute a on a.attrelid=c.conrelid and a.attnum=k.attnum
     where c.conrelid=to_regclass(format('public.%I',table_name)) and c.contype='p' loop
     if exists(select 1 from jsonb_array_elements(rows) r where not r ? column_name or r->column_name='null'::jsonb) then raise exception '備份缺少主鍵欄位 %',column_name; end if;
   end loop;
   insert into maintenance.restore_chunks values(j.id,table_name,page,rows)
    on conflict on constraint restore_chunks_pkey do update set rows=excluded.rows;
   update maintenance.restore_jobs set preview=null where id=j.id;
   return jsonb_build_object('uploaded',jsonb_array_length(rows));
 elsif p_action in ('preview','restore') then
   if p_action='restore' and (j.preview is null or p_payload->>'confirmation' is distinct from '確認還原') then raise exception '請先完成還原預覽，並輸入確認還原'; end if;
   for item in select * from jsonb_each(j.manifest) loop
     if (select count(*) from maintenance.restore_chunks c where c.job_id=j.id and c.table_name=item.key)<>jsonb_array_length(item.value->'hashes') then raise exception '備份尚未完整上傳核對'; end if;
   end loop;

   for item in select * from jsonb_each(j.manifest) loop
     select count(*),coalesce(sum(jsonb_array_length(c.rows)),0) into total,missing
       from maintenance.restore_chunks c where c.job_id=j.id and c.table_name=item.key;
     if total<>jsonb_array_length(item.value->'hashes') or missing<>(item.value->>'count')::bigint then raise exception '% 尚未完整上傳，無法還原',item.key; end if;
   end loop;
   -- Topological ordering follows live FK dependencies. Settings are loaded
   -- before cycle records whose validation reads settings without a formal FK.
   select array_agg(key order by case when key='settings' then 0 else 1 end,key) into tables_left from jsonb_each(j.manifest);
   while cardinality(tables_left)>0 loop
     progress:=false;
     foreach table_name in array tables_left loop
       if exists(select 1 from pg_constraint c join pg_class p on p.oid=c.confrelid join pg_namespace ns on ns.oid=p.relnamespace
         where c.contype='f' and c.conrelid=to_regclass(format('public.%I',table_name)) and ns.nspname='public'
           and p.relname=any(tables_left) and p.relname<>table_name) then continue; end if;
       done:=array_append(done,table_name);tables_left:=array_remove(tables_left,table_name);progress:=true;
     end loop;
     if not progress then raise exception '資料表有循環相依，無法自動還原；請洽資料庫管理員'; end if;
   end loop;
   if p_action='restore' then
     -- Lock target tables in a deterministic order before doing any insertion.
     for table_name in select jsonb_object_keys(j.manifest) order by 1 loop execute format('lock table public.%I in share row exclusive mode',table_name); end loop;
   end if;
   foreach table_name in array done loop
     predicate:=maintenance.restore_key_match(table_name);missing:=0;table_added:=0;
     for chunk in select * from maintenance.restore_chunks c where c.job_id=j.id and c.table_name=table_name order by c.page loop
       execute format('select count(*) from jsonb_populate_recordset(null::public.%I,$1) r where not exists(select 1 from public.%I t where %s)',table_name,table_name,predicate) using chunk.rows into total;
       missing:=missing+total;
       if p_action='restore' then
         first_row:=chunk.rows->0;
         select string_agg(format('%I',c.column_name),',' order by c.ordinal_position),string_agg(format('r.%I',c.column_name),',' order by c.ordinal_position)
           into columns_sql,select_sql from information_schema.columns c where c.table_schema='public' and c.table_name=table_name and c.is_generated='NEVER' and first_row ? c.column_name;
         execute format('insert into public.%I(%s) overriding system value select %s from jsonb_populate_recordset(null::public.%I,$1) r where not exists(select 1 from public.%I t where %s) on conflict do nothing',
           table_name,columns_sql,select_sql,table_name,table_name,predicate) using chunk.rows;
         get diagnostics added=row_count;table_added:=table_added+added;
       end if;
     end loop;
     info:=jsonb_build_object('total',(j.manifest->table_name->>'count')::bigint,'missing',missing,'existing',(j.manifest->table_name->>'count')::bigint-missing);
     if p_action='restore' then info:=info||jsonb_build_object('inserted',table_added,'skipped',(j.manifest->table_name->>'count')::bigint-table_added); end if;
     result:=result||jsonb_build_object(table_name,info);
   end loop;
   if p_action='preview' then
     update maintenance.restore_jobs set preview=result where id=j.id;
   else
     -- Explicit identity values must not make later inserts reuse restored IDs.
     foreach table_name in array done loop
       for column_name in select c.column_name from information_schema.columns c where c.table_schema='public' and c.table_name=table_name and (c.is_identity='YES' or c.column_default like 'nextval(%') loop
         sequence_name:=pg_get_serial_sequence(format('public.%I',table_name),column_name);
         if sequence_name is not null then
           execute format('select max(%I)::bigint from public.%I',column_name,table_name) into max_value;
           execute format('select last_value from %s',sequence_name::regclass) into sequence_value;
           if max_value is not null and max_value>=sequence_value then perform setval(sequence_name::regclass,max_value,true); end if;
         end if;
       end loop;
     end loop;
     update maintenance.restore_jobs set consumed_at=now(),preview=result where id=j.id;
     delete from maintenance.restore_chunks where job_id=j.id;
   end if;
   return jsonb_build_object('tables',result,'mode','missing_only');
 end if;
 raise exception '未知的還原操作';
end $$;
revoke all on function maintenance.restore_key_match(text),maintenance.restore_rpc(text,jsonb) from public,anon,authenticated;
grant execute on function maintenance.restore_rpc(text,jsonb) to authenticated;
create function public.manage_database_restore(p_action text,p_payload jsonb default '{}') returns jsonb
language sql security invoker set search_path='' set statement_timeout='55s' as $$select maintenance.restore_rpc(p_action,p_payload)$$;
revoke all on function public.manage_database_restore(text,jsonb) from public,anon;
grant execute on function public.manage_database_restore(text,jsonb) to authenticated;

-- Expired staging is also removed whenever an administrator creates a new
-- backup plan, without adding a database cron dependency.
create or replace function public.manage_database_backup(p_action text,p_payload jsonb default '{}') returns jsonb
language plpgsql security invoker set search_path='' set statement_timeout='55s' as $$
declare result jsonb;
begin
 result:=maintenance.backup_rpc(p_action,p_payload);
 if p_action='plan' then perform maintenance.restore_rpc('sweep','{}'::jsonb); end if;
 return result;
end $$;
revoke all on function public.manage_database_backup(text,jsonb) from public,anon;
grant execute on function public.manage_database_backup(text,jsonb) to authenticated;
