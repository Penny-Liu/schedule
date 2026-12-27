-- Only hashes of rows the caller can already SELECT; underlying RLS remains active.
create or replace function public.get_page_read_versions(p_tables text[],p_start date default null,p_end date default null)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare target text;condition text;digest text;result jsonb:='{}';
begin
 if p_tables is null or cardinality(p_tables)>20 then raise exception 'Invalid read scope';end if;
 if (p_start is null)<>(p_end is null) or p_start>p_end or p_end-p_start>730 then raise exception 'Invalid date scope';end if;
 foreach target in array p_tables loop
  if target not in ('shifts','leaves','doctor_shifts','health_mgmt_shifts','anesthesia_shifts','meeting_room_bookings','gene_appointments','radiographer_workload','cloud_schedule_entries','doctors','health_mgmt_staff','anesthesia_staff') or target is null then raise exception 'Unsupported read scope';end if;
  condition:='';
  if target not in ('doctors','health_mgmt_staff','anesthesia_staff') then
   if p_start is null then raise exception 'Date scope required';end if;
   if target='leaves' then condition:=' where t."endDate"::text >= $1::text';
   elsif target='radiographer_workload' then condition:=' where (t.year::int*12+t.month::int) between (extract(year from $1)::int*12+extract(month from $1)::int) and (extract(year from $2)::int*12+extract(month from $2)::int)';
   else condition:=' where t.date::text between $1::text and $2::text';end if;
  end if;
  execute format('select md5(coalesce(string_agg(t.ctid::text||'':''||t.xmin::text,'','' order by t.ctid),'''')) from public.%I t%s',target,condition) into digest using p_start,p_end;
  result:=result||jsonb_build_object(target,digest);
 end loop;
 return result;
end $$;
revoke all on function public.get_page_read_versions(text[],date,date) from public,anon;
grant execute on function public.get_page_read_versions(text[],date,date) to authenticated;
