// Run source reads and per-day commits under one attempt identity. A failed attempt
// never removes an earlier successful snapshot, and cannot overwrite a newer run.
export async function runStatisticsSnapshotSync({db,module,days,capturedAt,load}){
 if(!db)return {rows:await load(),results:null};
 const attempt=async status=>{
  const {error}=await db.rpc('record_statistics_sync_attempt',{p_module:module,p_dates:days,p_started_at:capturedAt,p_status:status});
  if(error)throw new Error(`同步狀態紀錄失敗，請確認同步優化 SQL 已套用：${error.message}`);
 };
 await attempt('running');
 try{
  const rows=await load(),results={changed:0,unchanged:0,stale:0};
  if(!Array.isArray(rows)||rows.some(row=>!days.includes(row.exam_date)))throw new Error('來源彙總日期超出同步範圍，未寫入任何快照。');
  for(const day of days){
   const {data,error}=await db.rpc('sync_statistics_snapshot_day',{p_module:module,p_date:day,p_rows:rows.filter(row=>row.exam_date===day),p_captured_at:capturedAt});
   if(error)throw new Error(`同步未完成（${day}）：${error.message}`);
   if(!['changed','unchanged','stale'].includes(data))throw new Error(`同步回應無效（${day}），請檢查 SQL 版本。`);
   results[data]++;
  }
  console.log(JSON.stringify({module,days:days.length,...results}));
  return {rows,results};
 }catch(error){
  try{await attempt('failed');}catch(statusError){throw new AggregateError([error,statusError],`${error.message}；未能記錄失敗狀態。`);}
  throw error;
 }
}
