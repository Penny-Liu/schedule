import {randomUUID} from 'node:crypto';
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
/** Serializes each module, joins only a newer completed source check, never drops a correction. */
export async function acquireStatisticsSyncLease({db,module,days,contract='v1',sleepMs=sleep,now=Date.now,maxWaitMs=240000,heartbeatMs=30000}){
 const owner=randomUUID(),deadline=now()+maxWaitMs;let requestedAt=null,startedAt;
 const call=async action=>{
  const {data,error}=await db.rpc('statistics_sync_lease',{p_action:action,p_module:module,p_owner:owner,p_dates:days,p_requested_at:requestedAt,p_contract:contract});
  if(error)throw new Error(`同步協調失敗（${action}），請確認同步執行權 SQL 已套用：${error.message}`);
  if(action!=='claim'&&data?.state!==action)throw new Error('同步執行權回應無效');
  return data;
 };
 for(;;){
  const result=await call('claim');requestedAt=result?.requested_at||requestedAt;
  if(result?.state==='joined')return {joined:true};
  if(result?.state==='acquired'&&typeof result.started_at==='string'){startedAt=result.started_at;break;}
  if(result?.state!=='busy'||!requestedAt)throw new Error('同步執行權回應無效');
  if(now()>=deadline)throw new Error('同類同步仍在執行，等待逾時；本次未宣稱完成，請稍後重試。');
  await sleepMs(Math.min(15000,deadline-now()));
 }
 let lost=null,timer,pending=Promise.resolve(),stopped=false;
 const heartbeat=()=>{timer=setTimeout(()=>{
  pending=call('renew').catch(error=>{lost=error;}).finally(()=>{if(!stopped&&!lost)heartbeat();});
 },heartbeatMs);timer.unref?.();};heartbeat();
 return {
  joined:false,owner,startedAt,
  assert(){if(lost)throw lost;},
  async finish(success){stopped=true;clearTimeout(timer);await pending;const result=await call(success&&!lost?'complete':'release');if(lost)throw lost;return result;},
 };
}
