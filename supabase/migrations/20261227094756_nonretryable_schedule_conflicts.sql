-- A stale application snapshot is not a retryable database serialization failure.
-- PT409 returns HTTP 409 once; preserve all version checks, locks and ACLs.
do $$
declare signature text;definition text;patched text;
begin
 foreach signature in array array[
  'public.check_radiographer_versions(jsonb)',
  'public.approve_radiographer_leave_atomic(text,uuid,jsonb)',
  'public.save_department_shift_changes(text,jsonb,jsonb)',
  'public.set_assistant_cancellation(date,text,boolean,uuid)'
 ] loop
  if to_regprocedure(signature) is null then raise exception 'Missing required schedule function: %',signature;end if;
  definition:=pg_get_functiondef(to_regprocedure(signature));
  patched:=regexp_replace(definition,'errcode\s*=\s*''40001''','errcode=''PT409''','gi');
  if patched=definition and definition not like '%PT409%' then raise exception 'Conflict guard not found: %',signature;end if;
  if patched<>definition then execute patched;end if;
 end loop;
end $$;
