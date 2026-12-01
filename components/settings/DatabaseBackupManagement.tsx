import DatabaseRestore from "./DatabaseRestore";
import React,{useState} from 'react';
import { BACKUP_CATEGORIES,BACKUP_TABLE_LABELS,backupRpc,downloadBackupData,verifyBackupFile,type BackupPlan } from '../../services/databaseBackup';
export default function DatabaseBackupManagement() {
 const [before,setBefore]=useState(()=>`${new Date().getFullYear()-1}-01-01`);
 const [categories,setCategories]=useState<string[]>([]);
 const [plan,setPlan]=useState<BackupPlan|null>(null);
 const [busy,setBusy]=useState(false),[status,setStatus]=useState(''),[error,setError]=useState('');
 const [restoring,setRestoring]=useState(false);
 const locked=busy||restoring;
 const [downloaded,setDownloaded]=useState(false),[verified,setVerified]=useState(false),[confirmation,setConfirmation]=useState('');
 const [deleted,setDeleted]=useState<Record<string,number>|null>(null);
 const reset=()=>{setPlan(null);setDownloaded(false);setVerified(false);setConfirmation('');setStatus('');setError('');setDeleted(null);};
 const run=async(work:()=>Promise<void>)=>{setBusy(true);setError('');try{await work();}catch(e){setError(e instanceof Error?e.message:'操作失敗');setVerified(false);}finally{setBusy(false);}};
 const create=(mode:'full'|'archive')=>run(async()=>{
  reset();setStatus('正在計算備份範圍與筆數…');
  setPlan(await backupRpc<BackupPlan>('plan',{mode,before,categories}));setStatus('請核對下方資料範圍，再下載備份。');
 });
 const download=()=>run(async()=>{
  if(!plan)return;
  setDownloaded(false);setVerified(false);
  const file=await downloadBackupData(plan,setStatus);
  const blob=new Blob([JSON.stringify(file)],{type:'application/json'}),url=URL.createObjectURL(blob);
  const a=document.createElement('a');a.href=url;a.download=`schedule_${plan.mode}_${plan.createdAt.slice(0,10)}_${plan.id}.json`;
  document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60_000);
  setDownloaded(true);setStatus('已送出下載。請重新選取已儲存的 JSON 檔，核對內容。');
 });
 const verify=(file:File)=>run(async()=>{
  if(!plan)return;setVerified(false);
  if(file.size>200*1024*1024)throw new Error('檔案超過 200 MB，請聯絡管理員處理。');
  await verifyBackupFile(JSON.parse(await file.text()),plan,setStatus);setVerified(true);setStatus('備份檔核對完成。');
 });
 const purge=()=>run(async()=>{
  if(!plan||!verified||confirmation!=='確認清除')return;
  setStatus('正在重新核對資料並清理…');
  const result=await backupRpc<{deleted:Record<string,number>}>('purge',{id:plan.id,confirmation});
  setDeleted(result.deleted);setPlan(null);setVerified(false);setConfirmation('');
  setStatus('清理完成。請重新整理頁面，更新各排班與統計畫面。');
 });
 const button='px-4 py-2 rounded-lg border font-bold text-sm disabled:opacity-40 disabled:cursor-not-allowed';
 return <section className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
  <div className="px-6 py-4 border-b"><h3 className="font-bold text-gray-800">資料庫備份與容量管理</h3></div>
  <div className="p-6 space-y-5">
   <div className="rounded-xl bg-teal-50 p-4 space-y-2">
    <h4 className="font-bold text-teal-900">完整備份</h4>
    <p className="text-sm text-gray-600">備份所有應用資料表，包含各類班表、檢查統計、人員、權限、個人週期及系統設定。新資料表也會自動納入。</p>
    <p className="text-xs text-gray-500">這是 App 業務資料備份；登入驗證帳號（Auth）、上傳檔案（Storage）與資料庫結構，需另由 Supabase 平台備份。可使用下方還原功能補回業務資料，並非一鍵整站還原。備份含人員敏感資料，請妥善保存。</p>
    <button className={`${button} bg-white text-teal-800`} disabled={locked} onClick={()=>create('full')}>建立完整備份</button>
   </div>
   <div className="rounded-xl border p-4 space-y-3">
    <h4 className="font-bold">分類封存清理</h4>
    <p className="text-sm text-gray-600">只清除勾選類別的歷史紀錄。人員、權限、設定與週期不會被清除；月統計只處理完整過期月份。</p>
    <label className="block text-sm">清除此日期之前（不含當日）
     <input type="date" value={before} disabled={locked} onChange={e=>{reset();setBefore(e.target.value);}} className="ml-3 border rounded p-2"/>
    </label>
    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">{BACKUP_CATEGORIES.map(([key,label])=><label key={key} className="flex items-center gap-2 text-sm">
     <input type="checkbox" disabled={locked} checked={categories.includes(key)} onChange={e=>{reset();setCategories(v=>e.target.checked?[...v,key]:v.filter(k=>k!==key));}}/>{label}
    </label>)}</div>
    <button className={`${button} bg-slate-50`} disabled={locked||!before||!categories.length} onClick={()=>create('archive')}>預覽封存範圍與筆數</button>
   </div>
   {plan&&<div className="border rounded-xl p-4 space-y-3">
    <h4 className="font-bold">{plan.mode==='full'?'完整備份內容':'分類封存內容'}</h4>
    {plan.mode==='archive'&&<p className="text-sm">實際清理：{plan.effectiveBefore} 之前（不含當日）{plan.effectiveBefore!==plan.requestedBefore&&<span className="block text-amber-700">為保留跨月週期，已由 {plan.requestedBefore} 調整至 {plan.effectiveBefore}。</span>}</p>}
    <p className="text-xs text-gray-500">核對與清理需在 24 小時內完成；資料或週期變更後須重新備份。</p>
    <div className="max-h-72 overflow-auto"><table className="w-full text-sm"><thead><tr className="text-left"><th>資料類別／資料表</th><th className="text-right">筆數</th></tr></thead>
     <tbody>{Object.entries(plan.manifest).map(([table,info])=><tr key={table} className="border-t"><td className="py-2">{BACKUP_TABLE_LABELS[table] || '其他業務資料'}<span className="block text-xs text-gray-400">{table}</span></td><td className="text-right">{info.count.toLocaleString()}</td></tr>)}</tbody>
     <tfoot><tr className="border-t font-bold"><td>合計</td><td className="text-right">{Object.values(plan.manifest).reduce((n,v)=>n+v.count,0).toLocaleString()}</td></tr></tfoot>
    </table></div>
    <div className="flex flex-wrap gap-3 items-center">
     <button className={`${button} text-teal-800`} disabled={locked} onClick={download}>1. 下載 JSON 備份</button>
     <label className={`${button} ${locked||!downloaded?'opacity-40':'cursor-pointer'}`}>2. 選取已下載檔案核對
      <input type="file" accept=".json,application/json" className="hidden" disabled={locked||!downloaded} onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)void verify(file);}}/>
     </label>
     {verified&&<span className="text-teal-700 text-sm font-bold">✓ 備份內容已核對</span>}
    </div>
    {plan.mode==='archive'&&<div className="bg-red-50 rounded-lg p-3 space-y-2">
     <p className="text-sm text-red-800">刪除後不會自動從備份讀取歷史資料。請保存此備份，輸入「確認清除」後才能刪除。</p>
     <input aria-label="輸入確認清除" placeholder="確認清除" value={confirmation} disabled={locked||!verified} onChange={e=>setConfirmation(e.target.value)} className="border rounded p-2 mr-3"/>
     <button className={`${button} bg-red-600 text-white`} disabled={locked||!verified||confirmation!=='確認清除'} onClick={purge}>3. 清除已備份資料</button>
    </div>}
   </div>}
   <DatabaseRestore disabled={busy} onBusyChange={setRestoring}/>
   {status&&<p role="status" className="text-sm text-teal-800">{status}</p>}
   {error&&<p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
   {deleted&&<ul className="text-sm">{Object.entries(deleted).map(([table,count])=><li key={table}>{table}：已清除 {count.toLocaleString()} 筆</li>)}</ul>}
  </div>
 </section>;
}
