import React from 'react';
import type {DailyManpowerStats} from '../../types';
import {readLeaveDailyDemand,type DemandCampus} from '../../services/leaveDailyDemand';
const number=(n:number|null)=>n===null?'—':n.toLocaleString('zh-TW',{maximumFractionDigits:2});
export default function LeaveDailyDemand({stats,campus,showUltrasound=true}:{stats:Partial<DailyManpowerStats>|undefined;campus:DemandCampus;showUltrasound?:boolean}){
 const data=readLeaveDailyDemand(stats,campus);
 const north=campus==='beitou';
 const fields:[string,number|null][]=[['客戶數',data.clients],['解說人數',data.explanations],...(north?[['MR客戶數',data.mrClients],['MR醫令數',data.mrOrders],['CT',data.ct],['CTA',data.cta]] as [string,number|null][]:[]),...(showUltrasound?[['US醫令（扣肝纖）',data.us],['心超',data.heart]] as [string,number|null][]:[]),['BMD',data.bmd],['DX',data.dx],['MG',data.mg],['GI（台）',data.gi]];
 const metric=(label:string,n:number|null,tone:string)=><div className={`min-w-0 rounded-lg border px-2 py-2 text-center ${tone}`}><p className="text-[10px] font-bold opacity-70">{label}</p><p className="mt-1 text-lg font-extrabold tabular-nums" title={n===null?'尚未登錄':undefined}>{number(n)}</p></div>;
 return <section aria-label={`${north?'北投':'大直'}當日客戶與檢查量`} className="mb-3 space-y-2 border-b border-slate-100 pb-3">
  <p className="text-[10px] font-bold text-slate-400">當日客戶與檢查量</p>
  <div className={`grid gap-2 ${north&&showUltrasound?'grid-cols-3':'grid-cols-2'}`}>
   {metric('客戶數',data.clients,'border-slate-200 bg-slate-50 text-slate-700')}
   {north&&<div className="min-w-0 rounded-lg border border-orange-200 bg-orange-50 px-2 py-2 text-center text-orange-900"><p className="text-[10px] font-bold opacity-70">MR 客戶／醫令</p><p className="mt-1 text-lg font-extrabold tabular-nums" aria-label={`MR客戶 ${number(data.mrClients)}，醫令 ${number(data.mrOrders)}`}>{number(data.mrClients)}<span className="mx-1 text-xs opacity-40">/</span>{number(data.mrOrders)}</p></div>}
   {showUltrasound&&<div className="min-w-0 rounded-lg border border-[#62e062] bg-[#CEFFCE] px-2 py-2 text-center text-black"><p className="text-[10px] font-bold opacity-70">US 醫令／心超</p><p className="mt-1 text-lg font-extrabold tabular-nums" aria-label={`US醫令 ${number(data.us)}，心超 ${number(data.heart)}`}>{number(data.us)}<span className="mx-1 text-xs opacity-40">/</span>{number(data.heart)}</p></div>}
  </div>
  <div className={`grid gap-2 ${north?'grid-cols-3':'grid-cols-1'}`} aria-label="主要檢查量">
   {north&&metric('BMD',data.bmd,'border-blue-200 bg-blue-50 text-blue-800')}
   {north&&metric('CTA',data.cta,'border-sky-200 bg-sky-50 text-sky-800')}
   {metric('GI（台）',data.gi,'border-violet-200 bg-violet-50 text-violet-800')}
  </div>
  <details className="text-xs text-slate-600"><summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-1 py-1"><span className="font-bold underline decoration-dotted underline-offset-4">展開檢查量明細</span><span className="text-[10px] text-slate-400">{north&&`CT ${number(data.ct)}・CTA ${number(data.cta)}・`}GI {number(data.gi)}</span></summary>
   <dl className="mt-1 grid grid-cols-2 gap-x-3 gap-y-1 rounded-lg bg-slate-50 p-2">{fields.map(([label,n])=><div className="flex items-center justify-between gap-1 border-b border-slate-200/60 py-1" key={label}><dt className="text-[10px] text-slate-500">{label}</dt><dd className="font-bold tabular-nums">{number(n)}</dd></div>)}</dl>
   {north&&<div className="mt-2 grid grid-cols-4 gap-1 text-center">{[['大男',data.mrLargeMale],['大女',data.mrLargeFemale],['中套',data.mrMedium],['小套',data.mrSmall]].map(([label,n])=><div className="rounded border border-orange-100 bg-orange-50 px-1 py-1.5 text-orange-800" key={label as string}><p className="text-[10px]">MR {label}</p><strong className="tabular-nums">{number(n as number|null)}</strong></div>)}</div>}
   {showUltrasound&&<dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 rounded-lg border border-green-100 bg-green-50/50 p-2">{[['US總醫令（含肝纖）',data.usTotal],['肝纖',data.fibrosis],...(north?[['US客戶數',data.usClients]]:[]),['甲狀腺',data.thyroid],['頸動脈',data.cca],['腹部',data.abdomen],['乳房',data.breast],['骨盆腔',data.pelvic]].map(([label,n])=><div className="flex items-center justify-between gap-1 py-1" key={label as string}><dt className="text-[10px] text-slate-500">{label}</dt><dd className="font-bold tabular-nums">{number(n as number|null)}</dd></div>)}</dl>}
  </details>
  <p className="text-[10px] leading-relaxed text-slate-400">— 為未登錄，0 為已登錄零筆。{showUltrasound&&'US醫令扣除肝纖、心超另列；總醫令或肝纖未登錄時，扣除後顯示 —。'}</p>
 </section>;
}
