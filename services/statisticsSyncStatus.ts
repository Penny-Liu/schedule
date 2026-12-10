import {supabase} from './supabaseClient';
export type StatisticsSyncModule='health_mgmt'|'exam_duration';
export interface StatisticsSyncAttempt {module:StatisticsSyncModule;exam_date:string;attempted_at:string;status:'running'|'success'|'failed';checked_at:string|null;content_changed:boolean|null;}
export async function fetchStatisticsSyncStatus(module:StatisticsSyncModule,from:string,to:string,signal?:AbortSignal){
 let query=supabase.from('statistics_sync_status').select('module,exam_date,attempted_at,status,checked_at,content_changed').eq('module',module).gte('exam_date',from).lte('exam_date',to).order('exam_date');
 if(signal)query=query.abortSignal(signal);
 const {data,error}=await query;
 if(error)return {syncStatus:[] as StatisticsSyncAttempt[],syncStatusNotice:['42P01','PGRST205'].includes(error.code)?'同步狀態追蹤尚未啟用；目前依既有成功紀錄顯示。':'同步狀態讀取失敗；無法確認最近一次同步結果，請重新讀取。'};
 return {syncStatus:(data||[]) as StatisticsSyncAttempt[],syncStatusNotice:''};
}
