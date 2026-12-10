import type {StatisticsSyncAttempt} from './statisticsSyncStatus';
export interface StatisticsDataDay {date:string;ready:boolean;zero:boolean;syncedAt?:string;attempt?:StatisticsSyncAttempt;}
export function statisticsDataState(day:StatisticsDataDay,now=Date.now()){
 const attempt=day.attempt;
 const checkedAt=attempt?.checked_at||day.syncedAt||'';
 const retained=day.ready?'（顯示上次成功資料）':'';
 if(attempt?.status==='failed')return {kind:'failed' as const,label:`同步失敗${retained}`,checkedAt,usable:day.ready,warning:true};
 if(attempt?.status==='running'){
  const overdue=now-Date.parse(attempt.attempted_at)>15*60*1000;
  return {kind:'running' as const,label:`${overdue?'同步未完成，請核對':'同步中'}${retained}`,checkedAt,usable:day.ready,warning:true};
 }
 if(!day.ready)return {kind:'missing' as const,label:'尚未同步／資料未完整',checkedAt,usable:false,warning:true};
 return {kind:day.zero?'zero' as const:'ready' as const,label:day.zero?'已同步・數值為零':attempt?.content_changed===false?'已確認・內容未變':'已同步',checkedAt,usable:true,warning:false};
}
