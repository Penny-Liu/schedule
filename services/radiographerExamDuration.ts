import {fetchCompactDurationPage} from './compactExamDuration';
import {readConsistentSnapshot} from './snapshotConsistency';
import {fetchStatisticsSyncStatus} from './statisticsSyncStatus';
import { supabase } from './supabaseClient';

export interface ExamDurationRow {
  metric_scope: 'item' | 'flow' | 'allocated' | 'allocation_flow' | 'planned';
  exam_date: string;
  radiographer_id: string;
  radiographer_name: string;
  category: string;
  exam_name: string;
  location: string;
  resource_name: string;
  total_count: number;
  valid_count: number;
  missing_time_count: number;
  invalid_time_count: number;
  zero_count: number;
  negative_count: number;
  shared_interval_count: number;
  duplicate_count: number;
  outlier_count: number;
  missing_staff_count: number;
  claustrophobia_count?: number | null;
  duration_histogram: Record<string, number>;
  synced_at: string;
  algorithm: string;
}
export interface DurationSyncDay {
  exam_date: string;
  source_count: number;
  summary_count?: number;
  synced_at: string;
  algorithm: string;
}

export const durationQualityFields=['missing_time_count','invalid_time_count','zero_count','negative_count','shared_interval_count','duplicate_count','outlier_count','missing_staff_count'] as const;
const durationIdentityFields='metric_scope,exam_date,radiographer_id,radiographer_name,category,exam_name,location,resource_name';
export const durationRowKey=(row:ExamDurationRow)=>JSON.stringify([row.metric_scope,row.exam_date,row.radiographer_id,row.radiographer_name,row.category,row.exam_name,row.location,row.resource_name]);
export function mergeDurationQuality(rows:ExamDurationRow[],qualityRows:ExamDurationRow[]){
 const byKey=new Map(qualityRows.map(row=>[durationRowKey(row),row]));
 if(rows.length!==qualityRows.length||byKey.size!==qualityRows.length||rows.some(row=>{const quality=byKey.get(durationRowKey(row));return !quality||quality.synced_at!==row.synced_at||quality.algorithm!==row.algorithm;}))return null;
 return rows.map(row=>({...row,...byKey.get(durationRowKey(row))}));
}
export async function fetchExamDuration(from: string, to: string, signal?: AbortSignal, expectedAuthUserId?: string, filters?: { staffNames?: string[]; metricScopes?: ExamDurationRow["metric_scope"][]; summaryOnly?:boolean; qualityOnly?:boolean }) {
  if (!expectedAuthUserId) throw new Error("此帳號尚未完成安全登入設定，請聯絡系統管理員。耗時統計不開放匿名讀取。");
  const { data: identity, error: identityError } = await supabase.auth.getUser();
  if (identityError || !identity.user || identity.user.id !== expectedAuthUserId) {
    throw new Error("目前安全登入與此帳號不一致或已逾期，請登出後重新登入，再查看檢查耗時。");
  }
  const readMarkers=async()=>{
    let query=supabase.from('radiographer_exam_duration_sync_days').select('exam_date,source_count,summary_count,synced_at,algorithm').gte('exam_date',from).lte('exam_date',to).order('exam_date');
    if(signal)query=query.abortSignal(signal);
    const {data,error}=await query;if(error)throw error;
    return (data||[]) as DurationSyncDay[];
  };
  let compactAvailable=typeof supabase.rpc==='function';
  const compactMode=filters?.qualityOnly?'quality':filters?.summaryOnly?'summary':null;
  const result=await readConsistentSnapshot({
    readMarkers,
    readRows:async()=>{
    const rows: ExamDurationRow[] = [];
  for (let offset = 0; ; offset += 1000) {
    if(compactAvailable&&compactMode){
      const compact=await fetchCompactDurationPage(supabase,{from,to,mode:compactMode,offset,staffNames:filters?.staffNames,metricScopes:filters?.metricScopes,signal});
      if(compact!==null){rows.push(...compact as unknown as ExamDurationRow[]);if(compact.length<1000)break;continue;}
      compactAvailable=false;
    }
    let query = supabase.from('radiographer_exam_duration_daily').select(filters?.qualityOnly?`${durationIdentityFields},synced_at,algorithm,${durationQualityFields.join(',')}`:filters?.summaryOnly?`${durationIdentityFields},total_count,valid_count,claustrophobia_count,duration_histogram,synced_at,algorithm`:'*')
      .gte('exam_date', from).lte('exam_date', to)
      .order('exam_date').order('metric_scope').order('radiographer_id').order('category').order('exam_name').order('location').order('resource_name')
      .range(offset, offset + 999);
    if (filters?.staffNames?.length) query = query.in("radiographer_name", filters.staffNames);
    if (filters?.metricScopes?.length) query = query.in("metric_scope", filters.metricScopes);
    if (signal) query = query.abortSignal(signal);
    const { data, error } = await query;
    if (error) throw error;
    rows.push(...((data || []) as unknown as ExamDurationRow[]));
    if (!data || data.length < 1000) break;
  }
      return rows;
    },
    readExtra:()=>filters?.summaryOnly?fetchStatisticsSyncStatus('exam_duration',from,to,signal):Promise.resolve({syncStatus:[],syncStatusNotice:''}),
    rowKey:durationRowKey,
    complete:!filters?.staffNames?.length&&!filters?.metricScopes?.length,
    signal,
  });
  return {...result.extra,rows:result.rows,days:filters?.qualityOnly?[]:result.days};
}
