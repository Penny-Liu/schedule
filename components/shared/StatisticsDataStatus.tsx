import React from 'react';
import {statisticsDataState,type StatisticsDataDay} from '../../services/statisticsDataState';
const time=(value:string)=>new Date(value).toLocaleString('zh-TW',{timeZone:'Asia/Taipei',hour12:false});
export default function StatisticsDataStatus({days,loading=false,error='',notice='',onRetry}:{days:StatisticsDataDay[];loading?:boolean;error?:string;notice?:string;onRetry?:()=>void}){
 if(loading)return <p role="status" className="text-sm text-slate-500">資料狀態：讀取中…</p>;
 if(error)return <div role="alert" className="rounded-lg border border-red-200 p-3 text-sm text-red-700">資料狀態：讀取失敗，無法確認檢查量。{error}；不代表零。{onRetry&&<button type="button" className="ml-2 underline" onClick={onRetry}>重新讀取</button>}</div>;
 const states=days.map(day=>({...day,...statisticsDataState(day)}));
 const count=(kind:string)=>states.filter(day=>day.kind===kind).length;
 const latest=states.map(day=>day.checkedAt).filter(Boolean).sort((a,b)=>Date.parse(b)-Date.parse(a))[0];
 const ready=count('ready')+count('zero');
 return <div className="rounded-lg border bg-slate-50 p-3 text-sm text-slate-700 space-y-1" aria-label="資料同步狀態">
  {days.length>0&&<p className="text-xs">統計期間：{[...days].map(d=>d.date).sort()[0]} ～ {[...days].map(d=>d.date).sort().at(-1)}</p>}
  <p>資料狀態：已確認 {ready} 天（其中數值為零 {count('zero')} 天）{count('missing')>0&&`｜未同步／未完整 ${count('missing')} 天`}{count('running')>0&&`｜同步中／未完成 ${count('running')} 天`}{count('failed')>0&&`｜同步失敗 ${count('failed')} 天`}</p>
  {latest&&<p className="text-xs">範圍內最近成功確認：{time(latest)}（各日期可能不同，請展開核對）</p>}
  {(count('failed')>0||count('running')>0)&&<p className="text-amber-800">有舊資料的日期保留上次成功數值；失敗、同步中及未同步均不代表零。</p>}
  {onRetry&&<button type="button" onClick={onRetry} className="text-xs underline">重新讀取同步資料</button>}
  {notice&&<p className="text-amber-800">{notice}</p>}
  {states.length>0&&<details><summary className="cursor-pointer">各日期狀態</summary><div className="max-h-60 overflow-auto mt-2"><table className="text-xs w-full text-left"><thead><tr><th className="p-1">日期</th><th>狀態</th><th>最近成功確認</th></tr></thead><tbody>{states.map(day=><tr key={day.date} className={day.warning?'text-amber-800':''}><td className="p-1 whitespace-nowrap">{day.date}</td><td>{day.label}</td><td className="whitespace-nowrap">{day.checkedAt?time(day.checkedAt):'—'}</td></tr>)}</tbody></table></div></details>}
 </div>;
}
