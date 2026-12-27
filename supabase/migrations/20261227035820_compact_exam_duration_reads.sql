-- Read-only, row-preserving wire representation. No statistics are recalculated.
create or replace function public.get_exam_duration_rows_compact(
 p_from date,p_to date,p_mode text default 'summary',p_staff_names text[] default null,
 p_metric_scopes text[] default null,p_offset integer default 0,p_limit integer default 1000
) returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare result jsonb;
begin
 if (select auth.uid()) is null then raise exception 'Authentication required' using errcode='42501';end if;
 if p_from is null or p_to is null or p_to-p_from not between 0 and 366 or p_mode is null or p_mode not in ('summary','quality')
  or p_offset is null or p_offset<0 or p_limit is null or p_limit not between 1 and 1000
  or coalesce(cardinality(p_staff_names),0)>1000 or coalesce(cardinality(p_metric_scopes),0)>5
 then raise exception 'Invalid duration read range or mode' using errcode='22023';end if;
 if p_mode='summary' then
  select jsonb_build_object('version',1,'columns',jsonb_build_array('metric_scope','exam_date','radiographer_id','radiographer_name','category','exam_name','location','resource_name','total_count','valid_count','claustrophobia_count','duration_histogram','synced_at','algorithm'),'rows',coalesce(jsonb_agg(jsonb_build_array(r.metric_scope,r.exam_date,r.radiographer_id,r.radiographer_name,r.category,r.exam_name,r.location,r.resource_name,r.total_count,r.valid_count,r.claustrophobia_count,r.duration_histogram,r.synced_at,r.algorithm) order by r.exam_date,r.metric_scope,r.radiographer_id,r.category,r.exam_name,r.location,r.resource_name,r.radiographer_name),'[]'::jsonb)) into result
  from (
   select * from public.radiographer_exam_duration_daily d
   where d.exam_date between p_from and p_to
    and (coalesce(cardinality(p_staff_names),0)=0 or d.radiographer_name=any(p_staff_names))
    and (coalesce(cardinality(p_metric_scopes),0)=0 or d.metric_scope=any(p_metric_scopes))
   order by d.exam_date,d.metric_scope,d.radiographer_id,d.category,d.exam_name,d.location,d.resource_name,d.radiographer_name
   offset p_offset limit p_limit
  ) r;
  return result;
 end if;
 if p_mode='quality' then
  select jsonb_build_object('version',1,'columns',jsonb_build_array('metric_scope','exam_date','radiographer_id','radiographer_name','category','exam_name','location','resource_name','synced_at','algorithm','missing_time_count','invalid_time_count','zero_count','negative_count','shared_interval_count','duplicate_count','outlier_count','missing_staff_count'),'rows',coalesce(jsonb_agg(jsonb_build_array(r.metric_scope,r.exam_date,r.radiographer_id,r.radiographer_name,r.category,r.exam_name,r.location,r.resource_name,r.synced_at,r.algorithm,r.missing_time_count,r.invalid_time_count,r.zero_count,r.negative_count,r.shared_interval_count,r.duplicate_count,r.outlier_count,r.missing_staff_count) order by r.exam_date,r.metric_scope,r.radiographer_id,r.category,r.exam_name,r.location,r.resource_name,r.radiographer_name),'[]'::jsonb)) into result
  from (
   select * from public.radiographer_exam_duration_daily d
   where d.exam_date between p_from and p_to
    and (coalesce(cardinality(p_staff_names),0)=0 or d.radiographer_name=any(p_staff_names))
    and (coalesce(cardinality(p_metric_scopes),0)=0 or d.metric_scope=any(p_metric_scopes))
   order by d.exam_date,d.metric_scope,d.radiographer_id,d.category,d.exam_name,d.location,d.resource_name,d.radiographer_name
   offset p_offset limit p_limit
  ) r;
  return result;
 end if;
 return null;
end $$;
revoke all on function public.get_exam_duration_rows_compact(date,date,text,text[],text[],integer,integer) from public,anon;
grant execute on function public.get_exam_duration_rows_compact(date,date,text,text[],text[],integer,integer) to authenticated;
