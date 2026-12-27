import React, {useState} from 'react';
import {db} from '../../services/store';
export type AssistantAction = {date: string; name: string; cancelled: boolean};
export function AssistantSheetStatus({start,end}:{start:string;end:string}) {
  const sync=db.assistantSync;
  return <div className="mt-2 text-[10px] text-slate-500 whitespace-normal">
    <button type="button" disabled={sync.pending} onClick={()=>void db.refreshAssistantData(start,end)} className="rounded-md border border-teal-200 bg-teal-50 px-2 py-1 font-bold text-teal-800 disabled:opacity-50">{sync.pending?'讀取中…':'更新工讀班表'}</button>
    {sync.updatedAt&&<div>讀取：{new Date(sync.updatedAt).toLocaleString('zh-TW',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})}</div>}
    {sync.error&&<div role="alert" className="mt-1 text-red-700">{sync.error}。尚未取得最新名單，保留上次資料。</div>}
  </div>;
}
export function AssistantCancelledNames({date,editable,onAction}:{date:string;editable:boolean;onAction:(action:AssistantAction)=>void}) {
  if(!editable)return null;
  return <>{db.assistantCancellations.filter(row=>row.date===date&&row.cancelled).map(row=><div key={row.source_name} className="mt-1 rounded border border-slate-200 bg-slate-50 p-1 text-center text-[10px] text-slate-500">
    <span className="line-through">{row.source_name}</span> 已取消
    <button type="button" onClick={()=>onAction({date,name:row.source_name,cancelled:false})} className="ml-1 text-teal-700 underline">恢復</button>
  </div>)}</>;
}
export function AssistantCancellationDialog({action,onClose}:{action:AssistantAction;onClose:()=>void}) {
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  async function save(){setBusy(true);setError('');try{await db.setAssistantCancelled(action.date,action.name,action.cancelled);onClose();}catch(e){setError(e instanceof Error?e.message:'儲存失敗');}finally{setBusy(false);}}
  return <div className="fixed inset-0 z-[200] flex items-center justify-center bg-slate-900/40 p-4"><div role="dialog" aria-modal="true" aria-labelledby="assistant-action-title" className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
    <h3 id="assistant-action-title" className="text-lg font-bold text-teal-800">{action.cancelled?'取消當日工讀安排':'恢復工讀安排'}</h3>
    <p className="mt-3 font-bold text-slate-800">{action.date} · {action.name}</p>
    <p className="mt-2 text-sm text-slate-600">{action.cancelled?'取消後，當天助理名單將不再列入這位同仁，後續同步也會保留取消狀態。Google Sheet 原始資料不變。':'解除本系統的取消註記；若最新 Google Sheet 仍有安排，姓名會重新出現在助理列。'}</p>
    {error&&<p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    <div className="mt-5 flex justify-end gap-2"><button disabled={busy} onClick={onClose} className="rounded-lg border px-4 py-2 text-slate-600">返回</button><button disabled={busy} onClick={()=>void save()} className="rounded-lg bg-teal-700 px-4 py-2 font-bold text-white disabled:opacity-50">{busy?'儲存中…':action.cancelled?'確認取消':'確認恢復'}</button></div>
  </div></div>;
}
