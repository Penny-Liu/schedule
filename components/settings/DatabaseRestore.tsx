import React,{useState,useEffect,useRef} from 'react';
import {db} from '../../services/store';
import {BACKUP_TABLE_LABELS,restoreRpc,stageRestoreFile,type RestoreReceipt,type RestoreSummary} from '../../services/databaseBackup';
export default function DatabaseRestore({disabled=false,onBusyChange}:{disabled?:boolean;onBusyChange?:(busy:boolean)=>void}={}){
 const [busy,setBusy]=useState(false),[status,setStatus]=useState(''),[error,setError]=useState('');
 const [receipt,setReceipt]=useState<RestoreReceipt|null>(null),[summary,setSummary]=useState<RestoreSummary|null>(null);
 const [confirmation,setConfirmation]=useState(''),[filename,setFilename]=useState(''),[completed,setCompleted]=useState(false);
 useEffect(()=>{onBusyChange?.(busy);},[busy,onBusyChange]);
 useEffect(()=>()=>{onBusyChange?.(false);},[onBusyChange]);
 const activeReceipt=useRef<RestoreReceipt|null>(null);
 useEffect(()=>{activeReceipt.current=receipt;},[receipt]);
 useEffect(()=>()=>{if(activeReceipt.current)void restoreRpc('cancel',{id:activeReceipt.current.id}).catch(()=>{});},[]);
 const loadFile=async(file:File)=>{
  setBusy(true);setError('');setStatus('正在讀取備份檔…');setSummary(null);setCompleted(false);setConfirmation('');
  const previous=receipt;setReceipt(null);
  try{
   if(file.size>200*1024*1024)throw new Error('備份檔超過 200 MB，請由資料庫管理員協助分批還原。');
   if(previous)await restoreRpc('cancel',{id:previous.id}).catch(()=>{});
   const result=await stageRestoreFile(JSON.parse(await file.text()),setStatus);
   setReceipt(result.receipt);setSummary(result.summary);setFilename(file.name);setStatus('備份已核對，請確認預覽後再還原。');
  }catch(e){setError(e instanceof Error?e.message:'備份檔讀取失敗');setStatus('');}
  finally{setBusy(false);}
 };
 const cancel=async()=>{
  if(!receipt)return;setBusy(true);setError('');
  try{await restoreRpc('cancel',{id:receipt.id});setReceipt(null);setSummary(null);setConfirmation('');setStatus('已取消還原並清除暫存內容。');}
  catch(e){setError(e instanceof Error?e.message:'取消失敗');}finally{setBusy(false);}
 };
 const restore=async()=>{
  if(!receipt||confirmation!=='確認還原')return;
  setBusy(true);setError('');setStatus('正在補回缺少的資料…');
  try{
   const result=await restoreRpc<RestoreSummary>('restore',{id:receipt.id,confirmation});
   setSummary(result);setReceipt(null);setConfirmation('');setCompleted(true);setStatus('還原成功，正在更新排班與統計資料…');
   try{await db.refreshAfterDatabaseMaintenance();setStatus('還原完成，排班與統計資料已重新載入。');}
   catch{setStatus('還原已成功；資料重新載入失敗，請重新整理網頁查看。');}
  }catch(e){setError(e instanceof Error?e.message:'還原失敗');setStatus('還原未完成，未寫入任何資料。');}
  finally{setBusy(false);}
 };
 const button='px-4 py-2 rounded-lg border font-bold text-sm disabled:opacity-40 disabled:cursor-not-allowed';
 return <div className="rounded-xl border border-indigo-200 bg-indigo-50/30 p-4 space-y-3">
  <h4 className="font-bold text-indigo-900">備份檔還原</h4>
  <p className="text-sm text-gray-600">支援新版完整備份與分類封存檔，較久以前的備份也可使用。只補回缺少的資料，已存在的班表、人員、權限及設定會保留。</p>
  <p className="text-xs text-gray-500">登入帳號（Auth）與上傳檔案不在 JSON 中。若相依的人員、帳號或資料庫版本不符，系統會停止還原，不會只寫入一部分。</p>
  <label className={`${button} inline-block bg-white text-indigo-800 ${busy?'opacity-40':'cursor-pointer'}`}>選取備份檔並預覽
   <input aria-label="選取還原備份檔" type="file" accept=".json,application/json" className="hidden" disabled={busy||disabled} onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)void loadFile(file);}}/>
  </label>
  {summary&&<div className="space-y-3">
   <p className="text-xs text-gray-500 break-all">{filename}</p>
   <div className="overflow-auto max-h-72"><table className="w-full text-sm"><thead><tr className="text-left"><th>資料類別</th><th className="text-right">{completed?'已補回':'預計補回'}</th><th className="text-right">{completed?'已略過':'已存在，保留'}</th></tr></thead>
    <tbody>{Object.entries(summary.tables).map(([table,info])=><tr key={table} className="border-t"><td className="py-2">{BACKUP_TABLE_LABELS[table]||table}</td><td className="text-right">{(completed?info.inserted??0:info.missing).toLocaleString()}</td><td className="text-right">{(completed?info.skipped??0:info.existing).toLocaleString()}</td></tr>)}</tbody>
   </table></div>
   {receipt&&!completed&&<div className="flex flex-wrap items-center gap-3">
    <p className="w-full text-xs text-gray-500">預覽後若有其他人新增同一筆資料，還原時會自動略過。暫存核對作業需於 24 小時內完成，並不限制備份檔保存年限。</p>
    <input aria-label="輸入確認還原" placeholder="確認還原" value={confirmation} disabled={busy||disabled} onChange={e=>setConfirmation(e.target.value)} className="border rounded-lg p-2"/>
    <button className={`${button} bg-indigo-700 text-white`} disabled={busy||disabled||confirmation!=='確認還原'} onClick={restore}>確認補回缺少的資料</button>
    <button className={button} disabled={busy||disabled} onClick={cancel}>取消並清除暫存</button>
   </div>}
  </div>}
  {status&&<p role="status" className="text-sm text-indigo-800">{status}</p>}
  {error&&<p role="alert" className="text-sm text-red-700 bg-red-50 rounded-lg p-3">{error}</p>}
 </div>;
}
