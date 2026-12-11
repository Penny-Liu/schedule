import React from 'react';
import type {StatisticsRange} from '../../services/statisticsCoverage';
export default function ScheduleReadStatus({ranges,ready,checkedAt,error='',onRetry}:{ranges:StatisticsRange[];ready:boolean;checkedAt:string;error?:string;onRetry:()=>void}){
 const sorted=ranges.filter(r=>r.startDate&&r.endDate).slice().sort((a,b)=>a.startDate.localeCompare(b.startDate));
 const start=sorted[0]?.startDate,end=sorted.map(r=>r.endDate).sort().at(-1);
 return <section aria-label="班表統計資料狀態" className={`mb-3 rounded-lg border p-3 text-sm ${error?'bg-red-50 text-red-800':ready?'bg-teal-50 text-teal-900':'bg-amber-50 text-amber-900'}`}>
  <p role={error?'alert':'status'}>班表資料：{error?'讀取失敗，暫停顯示統計':ready?'所需週期已讀取完整':'正在核對完整週期，暫停顯示統計'}</p>
  {start&&<p className="text-xs mt-1">讀取涵蓋 {start} ～ {end}；各人的統計仍依本人週期計算。</p>}
  {ready&&checkedAt&&<p className="text-xs mt-1">本次班表核對完成：{new Date(checkedAt).toLocaleString('zh-TW',{timeZone:'Asia/Taipei',hour12:false})}（非 Salesforce 檢查量同步時間）</p>}
  {error&&<p className="text-xs mt-1">{error}；讀取失敗不代表零。</p>}
  {(ready||error)&&<button type="button" onClick={onRetry} className="mt-2 text-xs font-bold underline">重新核對班表資料</button>}
 </section>;
}
