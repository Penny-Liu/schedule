import {acquireStatisticsSyncLease} from './statistics-sync-lease.mjs';
// Source reads run only after a shared lease is acquired. Empty successful days still commit.
export async function runStatisticsSnapshotSync({db,module,days,capturedAt,load,contract='v1',acquireLease=acquireStatisticsSyncLease}){
 if(!db)return {rows:await load(capturedAt),results:null};
 const lease=await acquireLease({db,module,days,contract});
 if(lease.joined){console.log(JSON.stringify({module,days:days.length,joined:true}));return {rows:[],results:null,joined:true};}
 const startedAt=lease.startedAt;
 const attempt=async status=>{
  lease.assert();
  const {error}=await db.rpc('record_statistics_sync_attempt',{p_module:module,p_dates:days,p_started_at:startedAt,p_status:status});
  if(error)throw new Error(`同步狀態紀錄失敗，請確認同步優化 SQL 已套用：${error.message}`);
 };
 let succeeded=false,failure;
 try{
  await attempt('running');
  const rows=await load(startedAt),results={changed:0,unchanged:0,stale:0};lease.assert();
  if(!Array.isArray(rows)||rows.some(row=>!days.includes(row.exam_date)))throw new Error('來源彙總日期超出同步範圍，未寫入任何快照。');
  for(const day of days){
   lease.assert();
   const {data,error}=await db.rpc('sync_statistics_snapshot_day_leased',{p_module:module,p_date:day,p_rows:rows.filter(row=>row.exam_date===day),p_captured_at:startedAt,p_owner:lease.owner});
   if(error)throw new Error(`同步未完成（${day}）：${error.message}`);
   if(!['changed','unchanged','stale'].includes(data))throw new Error(`同步回應無效（${day}），請檢查 SQL 版本。`);
   results[data]++;
  }
  succeeded=results.stale===0;console.log(JSON.stringify({module,days:days.length,...results}));return {rows,results};
 }catch(error){
  failure=error;
  try{await attempt('failed');}catch(statusError){throw new AggregateError([error,statusError],`${error.message}；未能記錄失敗狀態。`);}
  throw error;
 }finally{
  try{await lease.finish(succeeded);}catch(error){if(!failure)throw error;console.error('同步執行權釋放未確認；到期後才能由後續工作接手。');}
 }
}
