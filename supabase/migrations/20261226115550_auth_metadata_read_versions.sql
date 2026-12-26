-- Opaque versions of the rows visible to the caller; no row content or password hashes.
-- xmin changes on any row update, including password/permission changes. Aggregating
-- every id/xmin pair also detects deletes and out-of-order transaction commits.
create or replace function public.get_auth_metadata_versions()
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare result jsonb;
begin
 if (select auth.uid()) is null then raise exception 'Authentication required' using errcode='42501';end if;
 select jsonb_build_object(
  'users',(select md5(coalesce(string_agg(u.id::text||':'||u.xmin::text,',' order by u.id::text),'')) from public.users u),
  'settings',(select md5(coalesce(string_agg(s.id::text||':'||s.xmin::text,',' order by s.id::text),'')) from public.settings s)
 ) into result;
 return result;
end $$;
revoke all on function public.get_auth_metadata_versions() from public,anon;
grant execute on function public.get_auth_metadata_versions() to authenticated;
