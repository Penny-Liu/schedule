import { supabase } from './supabaseClient';
import { isDeveloperSandboxActive } from './developerSandbox';
export const BACKUP_CATEGORIES = [
 ['radiographer','放射師班表、假單與教學'],['physician','醫師班表'],['health','健管班表'],
 ['administrative','行政班表'],['anesthesia','麻護班表'],['cloud','影像雲排班'],
 ['gene','基因預約'],['meeting','會議室預約'],['radio_workload','放射師檢查量'],
 ['physician_workload','醫師檢查量'],['equipment','設備月統計'],['duration','檢查耗時與同步紀錄'],
 ['health_load','健管 Slot 與同步紀錄'],['logs','操作紀錄'],
] as const;
export const BACKUP_TABLE_LABELS:Record<string,string>={
 assistant_cancellations:'工讀助理當日取消紀錄',administrative_shifts:'行政班表',administrative_staff:'行政人員',anesthesia_shifts:'麻護班表',anesthesia_staff:'麻護人員',
 cloud_schedule_entries:'影像雲排班',doctor_shifts:'醫師班表',doctors:'醫師人員與個人週期',equipment_visit_monthly:'設備月統計',
 exam_duration_standards:'檢查標準時間',gene_appointments:'基因預約',health_mgmt_load_daily:'健管 Slot 與負載量',
 health_mgmt_load_sync_days:'健管同步紀錄',health_mgmt_personal_cycles:'健管個人週期',health_mgmt_shifts:'健管班表',
 health_mgmt_staff:'健管人員',leaves:'假單與任務移轉',meeting_room_bookings:'會議室預約',operation_logs:'操作紀錄',
 physician_workload_daily:'醫師每日檢查量',radiographer_daily_workload:'放射師每日檢查量',radiographer_evaluations:'放射師評核',
 radiographer_exam_duration_daily:'放射師檢查耗時',radiographer_exam_duration_sync_days:'檢查耗時同步紀錄',
 radiographer_private_profiles:'放射師個人資料',radiographer_teaching_allocations:'放射師教學紀錄',radiographer_workload:'放射師月檢查量',
 report_assistants:'報告助理人員',settings:'系統設定與預設週期',shifts:'放射師班表',system_settings:'系統基礎設定',users:'帳號、權限與個人週期',
};
export type BackupPlan = {
 id:string;mode:'full'|'archive';createdAt:string;expiresAt:string;requestedBefore:string|null;
 effectiveBefore:string|null;pageSize:number;manifest:Record<string,{count:number;hashes:string[];category:string|null}>;
};
export type BackupFile = {format:'schedule-business-backup';version:1;plan:BackupPlan;tables:Record<string,unknown[]>};
export async function backupRpc<T>(action:string,payload:Record<string,unknown>={}):Promise<T> {
 if(isDeveloperSandboxActive()) throw new Error('測試模式不支援資料庫備份與清理。');
 const {data,error}=await supabase.rpc('manage_database_backup',{p_action:action,p_payload:payload});
 if(error) {
  if(error.code==='PGRST202'||error.code==='42883') throw new Error('備份功能的資料庫更新尚未套用，請先執行 verified_backup_cleanup migration。');
  throw new Error(error.message);
 }
 return data as T;
}
export async function downloadBackupData(plan:BackupPlan,progress:(text:string)=>void):Promise<BackupFile> {
 const tables:Record<string,unknown[]>={};
 for(const [table,info] of Object.entries(plan.manifest)) {
  tables[table]=[];
  for(let page=0;page<info.hashes.length;page++) {
   progress(`下載 ${table}：${page+1}／${info.hashes.length}`);
   const rows=await backupRpc<unknown[]>('page',{id:plan.id,table,page});
   tables[table].push(...rows);
  }
 }
 return {format:'schedule-business-backup',version:1,plan,tables};
}
export function validateBackupFile(value:unknown,expected:BackupPlan):asserts value is BackupFile {
 const file=value as BackupFile;
 if(!file||file.format!=='schedule-business-backup'||file.version!==1||file.plan?.id!==expected.id||
   !file.tables||typeof file.tables!=='object'||Array.isArray(file.tables)) throw new Error('請選擇本次下載的完整備份檔。');
 const keys=Object.keys(expected.manifest).sort();
 if(JSON.stringify(Object.keys(file.tables).sort())!==JSON.stringify(keys)) throw new Error('備份檔資料類別不完整。');
 for(const key of keys) if(!Array.isArray(file.tables[key])||file.tables[key].length!==expected.manifest[key].count)
  throw new Error(`${key} 的備份筆數不符。`);
}
export async function verifyBackupFile(value:unknown,plan:BackupPlan,progress:(text:string)=>void):Promise<void> {
 validateBackupFile(value,plan);
 for(const [table,info] of Object.entries(plan.manifest)) {
  const rows=value.tables[table];
  for(let page=0;page<info.hashes.length;page++) {
   progress(`核對 ${table}：${page+1}／${info.hashes.length}`);
   await backupRpc('verify_page',{id:plan.id,table,page,rows:rows.slice(page*plan.pageSize,(page+1)*plan.pageSize)});
  }
 }
 await backupRpc('seal',{id:plan.id});
}

export type RestoreReceipt={id:string;expiresAt:string};
export type RestoreSummary={tables:Record<string,{total:number;missing:number;existing:number;inserted?:number;skipped?:number}>;mode:'missing_only'};
export async function restoreRpc<T>(action:string,payload:Record<string,unknown>={}):Promise<T> {
 if(isDeveloperSandboxActive())throw new Error('測試模式不支援資料庫還原。');
 const {data,error}=await supabase.rpc('manage_database_restore',{p_action:action,p_payload:payload});
 if(error){
  if(error.code==='PGRST202'||error.code==='42883')throw new Error('備份還原的資料庫更新尚未套用，請先執行 verified_backup_restore migration。');
  if(error.code==='23503')throw new Error('還原所需的人員或登入帳號不存在。請先補齊相依資料；本次還原未寫入任何資料。');
  throw new Error(error.message);
 }
 return data as T;
}
export function parseRestoreFile(value:unknown):BackupFile {
 const file=value as BackupFile;
 if(!file?.plan||file.plan.pageSize!==500||!file.plan.manifest||Array.isArray(file.plan.manifest)||
   typeof file.plan.manifest!=='object'||!Object.keys(file.plan.manifest).length||
   !Number.isFinite(Date.parse(file.plan.createdAt)))throw new Error('請選擇新版完整備份或分類封存 JSON 檔。');
 for(const entry of Object.values(file.plan.manifest)){
  if(!entry||!Number.isSafeInteger(entry.count)||entry.count<0||!Array.isArray(entry.hashes)||
    entry.hashes.length!==Math.ceil(entry.count/500)||entry.hashes.some(hash=>typeof hash!=='string'||!/^[a-f0-9]{64}$/.test(hash)))
    throw new Error('備份檔筆數或內容摘要不完整。');
 }
 validateBackupFile(value,file.plan);
 return file;
}
export async function stageRestoreFile(value:unknown,progress:(text:string)=>void):Promise<{receipt:RestoreReceipt;summary:RestoreSummary}> {
 const file=parseRestoreFile(value);
 const receipt=await restoreRpc<RestoreReceipt>('prepare',{format:file.format,version:file.version,createdAt:file.plan.createdAt,manifest:file.plan.manifest});
 try{
  for(const [table,entry] of Object.entries(file.plan.manifest))for(let page=0;page<entry.hashes.length;page++){
   progress(`核對還原檔 ${BACKUP_TABLE_LABELS[table]||table}：${page+1}／${entry.hashes.length}`);
   await restoreRpc('upload',{id:receipt.id,table,page,rows:file.tables[table].slice(page*500,(page+1)*500)});
  }
  progress('正在計算可補回與已存在的資料…');
  const summary=await restoreRpc<RestoreSummary>('preview',{id:receipt.id});
  return {receipt,summary};
 }catch(error){
  await restoreRpc('cancel',{id:receipt.id}).catch(()=>{});
  throw error;
 }
}
