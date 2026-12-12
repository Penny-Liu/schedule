import React from 'react';
export default function ScheduleWriteError({error,onReload,onClose}:{error:string;onReload:()=>void;onClose:()=>void}){
 if(!error)return null;
 return <div role="alert" className="shrink-0 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800"><strong>儲存尚未確認</strong><p className="whitespace-pre-line mt-1">{error}</p><p className="text-xs mt-1">請重新讀取最新班表，並重新開啟編輯後再調整；不會自動以舊內容覆寫。</p><div className="mt-2 flex gap-3"><button type="button" className="underline" onClick={onReload}>重新讀取最新班表</button><button type="button" className="underline" onClick={onClose}>關閉提示</button></div></div>;
}
