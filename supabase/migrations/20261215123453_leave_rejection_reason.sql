-- Additive and compatible with historical rejections / older application versions.
alter table public.leaves add column rejection_reason text;
alter table public.leaves add constraint leaves_rejection_reason_check
 check (rejection_reason is null or
   (status='已駁回' and char_length(btrim(rejection_reason)) between 1 and 500));
comment on column public.leaves.rejection_reason is '主管駁回原因；與申請人的 reason 分開，歷史紀錄可為空。';

create function public.guard_leave_rejection_reason() returns trigger
 language plpgsql security invoker set search_path='' as $$
declare actor text;
begin
 if TG_OP='INSERT' then
  if NEW.rejection_reason is not null then
   raise exception '新申請不可預填主管駁回原因' using errcode='42501';
  end if;
  return NEW;
 end if;
 if NEW.rejection_reason is not distinct from OLD.rejection_reason then
  if OLD.rejection_reason is not null and
    (NEW.status is distinct from OLD.status or NEW."approverId" is distinct from OLD."approverId") then
   raise exception '已處理的駁回原因不可改派或變更狀態' using errcode='42501';
  end if;
  return NEW;
 end if;
 select u.id into actor from public.users u
 where u.auth_user_id=(select auth.uid()) and u.role in ('SUPERVISOR','SYSTEM_ADMIN')
   and coalesce(u.is_active,u."isActive",true);
 if actor is null then
  raise exception '只有放射師主管或系統管理員可儲存駁回原因' using errcode='42501';
 end if;
 if OLD.status is distinct from '待審核' or NEW.status is distinct from '已駁回' or NEW.rejection_reason is null
    or NEW."approverId" is distinct from actor
    or NEW."userId" is distinct from OLD."userId"
    or NEW.type is distinct from OLD.type
    or NEW."startDate" is distinct from OLD."startDate"
    or NEW."endDate" is distinct from OLD."endDate" then
  raise exception '只能在駁回待審核申請時一併儲存原因' using errcode='42501';
 end if;
 NEW.rejection_reason:=btrim(NEW.rejection_reason);
 return NEW;
end $$;
revoke all on function public.guard_leave_rejection_reason() from public,anon,authenticated;
create trigger guard_leave_rejection_reason before insert or update on public.leaves
 for each row execute function public.guard_leave_rejection_reason();
