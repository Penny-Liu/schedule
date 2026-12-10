import React from 'react';
import { buildSkillReport, contributionPerDay } from '../../services/radiographerSkillReport';
import type { User } from '../../types';
export interface TalentContributionRow { id:string;name:string;groupName?:string;age:number|null;tenure:string;points:number;user?:User;days:number;teaching:string;learning:string; }
export default function TalentContribution({rows,date,range,estimated,error,gradeLabels,gradeAsOf}: {rows:TalentContributionRow[];date:string;range:string;estimated:boolean;error?:string;gradeLabels?:Record<string,string>;gradeAsOf?:string}) {
 return <section className="mb-4 rounded-2xl border border-sky-200 bg-sky-50/40 p-4">
  <h3 className="font-bold text-slate-800">職等參考與本期貢獻</h3>
  <p className="mt-1 text-xs text-slate-600">工作量期間：{range}（沿用目前篩選及個人週期）。技能為 {date} 目前登錄狀態，非歷史月底快照。技能涵蓋數不代表熟練度；職等採人工核定，績效試算另列，不連動津貼。</p>
  {error&&<p role="status" className="mt-2 text-sm text-amber-700">{error}</p>}
  <div className="mt-3 space-y-3">{rows.map(row=>{
   const skills=buildSkillReport(row.user),perDay=contributionPerDay(row.points,row.days);
   return <article key={row.id} className="overflow-hidden rounded-xl border border-slate-200 bg-white"><header className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-4 py-2"><span className="font-bold">{row.name}</span><span className="rounded bg-violet-50 px-2 py-0.5 text-xs text-violet-700">{row.groupName||'未分類'}</span></header>
    <div className="grid divide-y divide-slate-100 md:grid-cols-2 md:divide-x md:divide-y-0">
     <div className="space-y-2 p-4"><h4 className="text-sm font-bold text-sky-800">職等參考</h4><p className="text-sm">年紀 {row.age==null?'—':`${row.age}歲`}　年資 {row.tenure||'—'}</p><p className="text-sm font-semibold">已具備技能 {skills?.coverage||'待核對人員'}</p><p className="text-xs leading-relaxed text-slate-600">{skills?.distribution||'姓名無法唯一對應，暫不歸屬技能。'}</p><p className="text-xs text-slate-500">學習中：{skills?.learning||'—'}</p><p className="text-xs text-slate-500">核定職等（{gradeAsOf || date}）：{row.user ? gradeLabels?.[row.id] || '核定資料尚未讀取' : '不適用／待核對人員'}。品質、獨立作業與 leadership 見人工覆核紀錄；年紀不換算加分。</p></div>
     <div className="space-y-2 p-4"><h4 className="text-sm font-bold text-teal-800">本期貢獻{estimated?'（含預估）':''}</h4><p className="text-sm">總單位 <strong className="text-lg tabular-nums">{row.points.toLocaleString()}</strong>　工作日 {row.days}</p><p className="text-sm">每工作日單位：{perDay==null?'—':perDay.toFixed(1)}</p><p className="text-xs text-slate-600">教學：{row.teaching||'—'}<br/>學習：{row.learning||'—'}</p><p className="text-xs text-slate-500">日均＝上方總單位 ÷ 工作日，不是操作速度；{estimated?'預估模式採排定工作日。':'有估算起日且停用預估時，採截至該日（含）的已上班日。'} 額外事件請至「貢獻紀錄／試算」登錄與覆核；品質不自動轉成分數。</p></div>
    </div></article>;
  })}</div>
 </section>;
}
