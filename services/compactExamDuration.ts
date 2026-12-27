export const durationCompactIdentity=['metric_scope','exam_date','radiographer_id','radiographer_name','category','exam_name','location','resource_name'] as const;
export const durationCompactSummary=[...durationCompactIdentity,'total_count','valid_count','claustrophobia_count','duration_histogram','synced_at','algorithm'] as const;
export const durationCompactQuality=[...durationCompactIdentity,'synced_at','algorithm','missing_time_count','invalid_time_count','zero_count','negative_count','shared_interval_count','duplicate_count','outlier_count','missing_staff_count'] as const;
export type DurationCompactMode='summary'|'quality';
export function decodeCompactDuration(payload:unknown,mode:DurationCompactMode):Record<string,unknown>[]{
 const value=payload as {version?:unknown;columns?:unknown;rows?:unknown}|null;
 const columns=mode==='summary'?durationCompactSummary:durationCompactQuality;
 if(value?.version!==1||!Array.isArray(value.columns)||JSON.stringify(value.columns)!==JSON.stringify(columns)||!Array.isArray(value.rows)||value.rows.length>1000)throw new Error('耗時精簡資料格式不完整，請重新讀取；不代表零');
 return value.rows.map(row=>{
  if(!Array.isArray(row)||row.length!==columns.length)throw new Error('耗時精簡資料缺少欄位，請重新讀取；不代表零');
  return Object.fromEntries(columns.map((column,index)=>[column,row[index]]));
 });
}
export async function fetchCompactDurationPage(client:{rpc:(name:string,args:Record<string,unknown>)=>any},options:{from:string;to:string;mode:DurationCompactMode;offset:number;staffNames?:string[];metricScopes?:string[];signal?:AbortSignal}){
 let query=client.rpc('get_exam_duration_rows_compact',{
  p_from:options.from,p_to:options.to,p_mode:options.mode,p_offset:options.offset,p_limit:1000,
  p_staff_names:options.staffNames?.length?options.staffNames:null,p_metric_scopes:options.metricScopes?.length?options.metricScopes:null,
 });
 if(options.signal)query=query.abortSignal(options.signal);
 const {data,error}=await query;
 if(error){if(['PGRST202','42883'].includes(error.code||''))return null;throw error;}
 return decodeCompactDuration(data,options.mode);
}
