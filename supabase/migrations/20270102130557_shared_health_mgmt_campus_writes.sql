-- Shared personnel are intentionally manageable by both named HM campuses.
-- Retain actor edit permission, single-campus checks, version locks and PT409 conflicts.
do $$
declare definition text;patched text;
begin
 definition:=pg_get_functiondef('public.save_department_shift_changes(text,jsonb,jsonb)'::regprocedure);
 patched:=replace(definition,
  '(home is null or home=''全部'' or home<>actor_campus)',
  '(home is null or (home<>''全部'' and home<>actor_campus) or (home=''全部'' and actor_campus not in (''北投'',''大直'')))');
 if patched=definition and definition not like '%actor_campus not in (''北投'',''大直'')%' then raise exception 'Expected campus guard not found';end if;
 if patched not like '%此人員已停用%' then
  if position('home:=staff_json->>''location'';' in patched)=0 then raise exception 'Expected personnel guard not found';end if;
  patched:=replace(patched,'home:=staff_json->>''location'';',
   'if not coalesce((staff_json->>''is_active'')::boolean,(staff_json->>''isActive'')::boolean,true) then raise exception ''此人員已停用，請重新讀取名單'' using errcode=''42501'';end if; home:=staff_json->>''location'';');
 end if;
 if patched<>definition then execute patched;end if;
end $$;
