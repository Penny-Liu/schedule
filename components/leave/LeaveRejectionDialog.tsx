import {normalizeLeaveRejectionReason} from '../../services/leaveRejection';
import React, {useEffect, useRef, useState} from 'react';
import {X} from 'lucide-react';
import type {LeaveRequest} from '../../types';

export default function LeaveRejectionDialog({leave,name,onConfirm,onClose}:{leave:LeaveRequest;name:string;onConfirm:(reason:string)=>Promise<boolean|undefined>;onClose:()=>void}) {
 const dialog=useRef<HTMLDialogElement>(null);
 const [reason,setReason]=useState(''),[saving,setSaving]=useState(false),[error,setError]=useState('');
 useEffect(()=>{dialog.current?.showModal();},[]);
 const submit=async(event:React.FormEvent)=>{
  event.preventDefault();if(saving)return;
  let text:string;try{text=normalizeLeaveRejectionReason(reason);}catch(e){setError((e as Error).message);return;}
  setSaving(true);setError('');
  try{if(await onConfirm(text))onClose();}catch(e){setError(e instanceof Error?e.message:'未能儲存，請稍後再試。');}finally{setSaving(false);}
 };
 return <dialog ref={dialog} aria-labelledby="leave-rejection-title" onCancel={e=>{e.preventDefault();if(!saving)onClose();}} className="w-[calc(100%-2rem)] max-w-lg rounded-xl border border-slate-200 bg-white p-0 shadow-xl backdrop:bg-slate-900/30">
  <form onSubmit={submit}>
   <header className="flex items-center justify-between border-b border-slate-100 px-5 py-4"><h3 id="leave-rejection-title" className="font-bold text-slate-800">駁回申請</h3><button type="button" aria-label="關閉駁回視窗" disabled={saving} onClick={onClose} className="rounded-lg p-2 text-slate-400 hover:bg-slate-50 disabled:opacity-40"><X size={18}/></button></header>
   <div className="space-y-4 p-5">
    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3"><p className="font-bold text-slate-800">{name} · {leave.type}</p><p className="mt-1 text-xs text-slate-500">{leave.startDate}{leave.endDate!==leave.startDate&&` ～ ${leave.endDate}`}</p></div>
    <div><label htmlFor="leave-rejection-reason" className="text-sm font-bold text-slate-700">駁回原因 <span className="text-rose-600">（必填）</span></label><p id="leave-rejection-help" className="mt-1 text-xs text-slate-500">確認駁回後，申請同仁可在此筆紀錄看到原因。</p>
     <textarea id="leave-rejection-reason" autoFocus required maxLength={500} rows={4} value={reason} disabled={saving} onChange={e=>setReason(e.target.value)} aria-describedby="leave-rejection-help" placeholder="請說明駁回原因或建議調整方式" className="mt-2 w-full resize-y rounded-lg border border-slate-200 p-3 text-sm text-slate-800 outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-100"/>
     <p className="text-right text-[10px] text-slate-400">{Array.from(reason).length}／500 字</p>
    </div>
    <div className="flex flex-wrap gap-2">{['當日人力不足，請調整休假日期','尚有任務未完成交接，請先安排交接','申請資料需補充，請修改後重新申請'].map(text=><button type="button" key={text} disabled={saving} onClick={()=>setReason(text)} className="rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-600 hover:bg-slate-50 disabled:opacity-40">{text}</button>)}</div>
    {error&&<p role="alert" className="text-sm text-rose-700">{error}</p>}
   </div>
   <footer className="flex justify-end gap-2 border-t border-slate-100 bg-slate-50/50 px-5 py-3"><button type="button" disabled={saving} onClick={onClose} className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-bold text-slate-600 disabled:opacity-40">取消</button><button type="submit" disabled={saving||!reason.trim()} className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2 text-sm font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-40">{saving?'儲存中…':'確認駁回'}</button></footer>
  </form>
 </dialog>;
}
