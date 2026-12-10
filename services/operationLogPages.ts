import {supabase} from './supabaseClient';
import {UserRole,PERMISSIONS,type User,type OperationLog} from '../types';
export type LogFilters={start:string;end:string;shiftDate:string;module:string;user:string;person:string};
export type LogCursor={timestamp:string;id:string};
export const LOG_PAGE_SIZE=50;
const validDay=(day:string)=>/^\d{4}-\d{2}-\d{2}$/.test(day)&&Number.isFinite(Date.parse(day))&&new Date(day+'T12:00:00Z').toISOString().slice(0,10)===day;
const pattern=(value:string)=>'%'+value.trim().replace(/[\\%_]/g,'\\$&')+'%';
export function canReadOperationLogs(user:User){return [UserRole.SYSTEM_ADMIN,UserRole.SUPERVISOR].includes(user.role)||!!user.permissions?.includes(PERMISSIONS.EDIT_HEALTH_MGMT);}
export async function fetchOperationLogPage(user:User,filters:LogFilters,cursor:LogCursor|null,signal?:AbortSignal){
 if(!canReadOperationLogs(user)||!user.authUserId)throw new Error('請使用有權限的安全登入帳號查看操作日誌');
 for(const value of [filters.start,filters.end,filters.shiftDate])if(value&&!validDay(value))throw new Error('操作日誌日期無效');
 if(filters.start&&filters.end&&filters.start>filters.end)throw new Error('結束日期不可早於開始日期');
 if(cursor&&(!Number.isFinite(Date.parse(cursor.timestamp))||!/^\d{4}-\d{2}-\d{2}T[\d:.+-]+Z?$/.test(cursor.timestamp)||!/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(cursor.id)))throw new Error('日誌分頁資訊無效，請重新整理');
 const identity=await supabase.auth.getUser();
 if(identity.error||identity.data.user?.id!==user.authUserId)throw new Error('登入已變更，請重新登入後查看操作日誌');
 let query=supabase.from('operation_logs').select('id,timestamp,user_id,user_name,operation,module,details').order('timestamp',{ascending:false}).order('id',{ascending:false}).limit(LOG_PAGE_SIZE+1);
 if(filters.start)query=query.gte('timestamp',filters.start+'T00:00:00+08:00');
 if(filters.end){const next=new Date(Date.parse(filters.end)+86400000).toISOString().slice(0,10);query=query.lt('timestamp',next+'T00:00:00+08:00');}
 if(filters.shiftDate)query=query.eq('details->>date',filters.shiftDate);
 if(filters.module&&filters.module!=='all')query=query.eq('module',filters.module);
 if(filters.user.trim())query=query.ilike('user_name',pattern(filters.user));
 if(filters.person.trim())query=query.ilike('details->>personName',pattern(filters.person));
 if(cursor)query=query.or(`timestamp.lt.${cursor.timestamp},and(timestamp.eq.${cursor.timestamp},id.lt.${cursor.id})`);
 if(signal)query=query.abortSignal(signal);
 const {data,error}=await query;if(error)throw new Error(`日誌讀取失敗：${error.message}`);
 const source=data||[],page=source.slice(0,LOG_PAGE_SIZE),last=page.at(-1);
 const rows:OperationLog[]=page.map(row=>({id:row.id,timestamp:row.timestamp,userId:row.user_id,userName:row.user_name||'',operation:row.operation,module:row.module,details:row.details||{}}));
 return {rows,cursor:source.length>LOG_PAGE_SIZE&&last?{timestamp:last.timestamp,id:last.id}:null};
}
