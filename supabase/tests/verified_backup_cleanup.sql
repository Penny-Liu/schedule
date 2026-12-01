-- Integration regression. The transaction rolls back its receipt and synthetic
-- shift. No production row is deleted; abort if the ancient range is nonempty.
begin;
set local statement_timeout='120s';
do $$
declare actor uuid; fixture text:=gen_random_uuid()::text; plan jsonb; full_plan jsonb; payload jsonb; row_data jsonb;
 caught boolean; result jsonb; row_count integer; tables_count integer;
begin
 select auth_user_id into actor from public.users where role='SYSTEM_ADMIN' and auth_user_id is not null and coalesce(is_active,"isActive",true) limit 1;
 if actor is null then raise exception 'Admin fixture unavailable'; end if;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated')::text,true);
 select count(*) into row_count from public.doctor_shifts where date::date<'1000-01-02';
 if row_count<>0 then raise exception 'Unsafe test range'; end if;
 select to_jsonb(t)||jsonb_build_object('id',fixture,'date','1000-01-01') into row_data from public.doctor_shifts t limit 1;
 if row_data is null then raise exception 'Doctor shift fixture unavailable'; end if;
 insert into public.doctor_shifts select * from jsonb_populate_record(null::public.doctor_shifts,row_data);
 plan:=public.manage_database_backup('plan','{"mode":"archive","before":"1000-01-02","categories":["physician"]}');
 if (plan->'manifest'->'doctor_shifts'->>'count')::integer<>1 then raise exception 'Incorrect archive range'; end if;
 payload:=jsonb_build_object('id',plan->>'id');
 caught:=false;
 begin perform public.manage_database_backup('purge',payload||'{"confirmation":"確認清除"}'); exception when others then caught:=true; end;
 if not caught then raise exception 'Unverified purge was allowed'; end if;
 result:=public.manage_database_backup('page',payload||'{"table":"doctor_shifts","page":0}');
 caught:=false;
 begin perform public.manage_database_backup('verify_page',payload||jsonb_build_object('table','doctor_shifts','page',0,'rows','[]'::jsonb)); exception when others then caught:=true; end;
 if not caught then raise exception 'Tampered backup was accepted'; end if;
 perform public.manage_database_backup('verify_page',payload||jsonb_build_object('table','doctor_shifts','page',0,'rows',result));
 perform public.manage_database_backup('seal',payload);
 -- Modification after verification must reject the whole operation.
 update public.doctor_shifts set note='backup test change' where id=fixture;
 caught:=false;
 begin perform public.manage_database_backup('purge',payload||'{"confirmation":"確認清除"}'); exception when others then caught:=true; end;
 if not caught or not exists(select 1 from public.doctor_shifts where id=fixture) then raise exception 'Changed rows were deleted'; end if;
 update public.doctor_shifts set note=row_data->>'note' where id=fixture;
 result:=public.manage_database_backup('purge',payload||'{"confirmation":"確認清除"}');
 if result->'deleted'->>'doctor_shifts'<>'1' or exists(select 1 from public.doctor_shifts where id=fixture) then raise exception 'Verified purge failed'; end if;
 caught:=false;
 begin perform public.manage_database_backup('purge',payload||'{"confirmation":"確認清除"}'); exception when others then caught:=true; end;
 if not caught then raise exception 'Consumed backup was reusable'; end if;
 full_plan:=public.manage_database_backup('plan','{"mode":"full"}');
 select count(*) into tables_count from information_schema.tables where table_schema='public' and table_type='BASE TABLE';
 if (select count(*) from jsonb_object_keys(full_plan->'manifest'))<>tables_count then raise exception 'Full backup omitted tables'; end if;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',gen_random_uuid(),'role','authenticated')::text,true);
 caught:=false;
 begin perform public.manage_database_backup('plan','{"mode":"full"}'); exception when others then caught:=true; end;
 if not caught then raise exception 'Non-admin accessed backup'; end if;
end $$;
rollback;
