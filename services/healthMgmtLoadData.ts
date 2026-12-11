import {readConsistentSnapshot} from './snapshotConsistency';
import {fetchStatisticsSyncStatus} from './statisticsSyncStatus';
import {supabase} from './supabaseClient';
import {normalizeHealthMgmtReportOrders,type HMLoadSnapshot,type HMLoadSyncDay} from './healthMgmtLoad';
export async function fetchHealthMgmtLoad(from:string,to:string,expectedAuthUserId:string|undefined,signal?:AbortSignal,detailLocation?:string){
 if(!expectedAuthUserId)throw new Error('請完成安全登入後查看健管負載。');
 const {data:auth,error:authError}=await supabase.auth.getUser();
 if(authError){
  if(authError.name==='AuthSessionMissingError')throw new Error('目前沒有有效登入憑證，請重新登入後查看健管負載。');
  throw new Error(`登入驗證失敗：${authError.message}。請重新登入；無需重新同步檢查量。`);
 }
 if(!auth.user)throw new Error('目前沒有有效登入憑證，請重新登入後查看健管負載。');
 if(auth.user.id!==expectedAuthUserId)throw new Error('登入身分與目前帳號不符，請重新登入後查看健管負載。');
 const readMarkers=async()=>{
  let query=supabase.from('health_mgmt_load_sync_days').select('exam_date,algorithm,synced_at').gte('exam_date',from).lte('exam_date',to).order('exam_date');
  if(signal)query=query.abortSignal(signal);
  const {data,error}=await query;if(error)throw new Error(error.message);
  return (data||[]) as HMLoadSyncDay[];
 };
 const result=await readConsistentSnapshot({
  readMarkers,
  readRows:async()=>{
   const rows:HMLoadSnapshot[]=[];
   for(let offset=0;;offset+=1000){
    let query=supabase.from('health_mgmt_load_daily').select(!detailLocation?'exam_date,location,counts,customer_count,source_count,unmapped_count,missing_identity_count,fallback_identity_count,algorithm,synced_at':'*').gte('exam_date',from).lte('exam_date',to).order('exam_date').order('location').range(offset,offset+999);
    if(detailLocation)query=query.eq('location',detailLocation);if(signal)query=query.abortSignal(signal);
    const {data,error}=await query;
    if(error)throw new Error(['42P01','PGRST205'].includes(error.code)?'健管負載尚未完成 SQL 更新及資料同步。':error.message);
    rows.push(...((data||[]) as unknown as HMLoadSnapshot[]));if(!data||data.length<1000)break;
   }
   return rows;
  },
  readExtra:()=>detailLocation?Promise.resolve({syncStatus:[],syncStatusNotice:''}):fetchStatisticsSyncStatus('health_mgmt',from,to,signal),
  rowKey:row=>JSON.stringify([row.exam_date,row.location]),
  signal,
 });
 return {...result.extra,rows:result.rows.map(row=>normalizeHealthMgmtReportOrders({...row,items:row.items||[]})),days:result.days};
}
