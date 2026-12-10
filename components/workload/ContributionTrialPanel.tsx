import { writeContributionTrialWorkbook } from "../../services/contributionTrialExport";
import React,{useEffect,useState} from 'react';
import type {User} from '../../types';
import type {TalentContributionRow} from './TalentContribution';
import {calculateContributionTrial,summarizeContributions,managesContributions,type ContributionRecord,type TrialSettings} from '../../services/contributionTrial';
import {fetchContributions,contributionError} from '../../services/contributionData';
import ContributionLedger from './ContributionLedger';
import {loadExcelJS} from '../../services/exportLibraries';
import {downloadExcelBuffer} from '../../services/excelReportUtils';
export type ContributionTrialRow=TalentContributionRow&{from:string;to:string;groupId?:string};
export default function ContributionTrialPanel({rows,currentUser,estimated,workloadReady}:{rows:ContributionTrialRow[];currentUser:User;estimated:boolean;workloadReady:boolean}){
 const subjects=rows.filter(row=>!!row.user),manager=managesContributions(currentUser);
 const [records,setRecords]=useState<ContributionRecord[]>([]),[loadedScope,setLoadedScope]=useState<string|null>(null),[error,setError]=useState(''),[refresh,setRefresh]=useState(0),[workWeight,setWorkWeight]=useState(''),[extraWeight,setExtraWeight]=useState(''),[benchmark,setBenchmark]=useState(''),[confirmedScope,setConfirmedScope]=useState<string|null>(null),[trialSort,setTrialSort]=useState(false),[selectedId,setSelectedId]=useState('');
 const ranges=subjects.map(row=>({staffId:row.id,from:row.from,to:row.to})),rangeKey=JSON.stringify(ranges);
 const sourceKey=JSON.stringify(subjects.map(row=>[row.id,row.from,row.to,row.points,row.days]));
 const recordScope=JSON.stringify([rangeKey,currentUser.authUserId,currentUser.role]);
 const ready=loadedScope===recordScope;
 const sourceScope=JSON.stringify([sourceKey,estimated,workloadReady]);
 const confirmed=confirmedScope===sourceScope;

 useEffect(()=>{
  if(!manager)return;const controller=new AbortController();setLoadedScope(null);setRecords([]);setError('');
  fetchContributions(JSON.parse(rangeKey),currentUser.authUserId,controller.signal).then(data=>{if(!controller.signal.aborted){setRecords(data);setLoadedScope(recordScope);}}).catch(e=>{if(!controller.signal.aborted)setError(contributionError(e));});
  return()=>controller.abort();
 },[manager,currentUser.authUserId,currentUser.role,rangeKey,refresh]);
 useEffect(()=>{const updated=()=>setRefresh(v=>v+1);window.addEventListener('contribution-records-changed',updated);return()=>window.removeEventListener('contribution-records-changed',updated);},[]);
 if(!manager)return null;
 const number=(value:string)=>value.trim()===''?null:Number(value);
 const settings:TrialSettings={workloadWeight:number(workWeight),extraWeight:number(extraWeight),dailyBenchmark:number(benchmark)};
 const results=subjects.map(row=>{
  const summary=summarizeContributions(records,{staffId:row.id,from:row.from,to:row.to});
  const trial=calculateContributionTrial({units:row.points,days:row.days,extraScore:ready?summary.score:null,estimated,confirmed,workloadReady},settings);
  return {row,summary,trial};
 });
 const shown=trialSort?[...results].sort((a,b)=>{
  const ca=subjects.findIndex(r=>r.groupId===a.row.groupId),cb=subjects.findIndex(r=>r.groupId===b.row.groupId);
  return ca-cb||(b.trial.score??-1)-(a.trial.score??-1);
 }):results;
 const selected=subjects.find(row=>row.id===selectedId);
 const exportTrial=async()=>{
  try{
   const ExcelJS=await loadExcelJS(),book=new ExcelJS.Workbook();
   const note=`工作量權重 ${workWeight||'未填'}%；額外貢獻權重 ${extraWeight||'未填'}%；日均100分基準 ${benchmark||'未填'}；${estimated?(settings.workloadWeight===0?'工作量含預估（權重0，未計入）':'含預估，暫停試算'):'不含預估'}；工作量來源${workloadReady?'讀取完成':'未完整讀取'}；${confirmed?'已人工核對來源':'來源尚未核對'}`;
   writeContributionTrialWorkbook(book,shown.map(({row,summary,trial})=>({id:row.id,name:row.name,group:row.groupName||'未分類',from:row.from,to:row.to,units:row.points,days:row.days,workloadScore:trial.workloadScore,extraScore:ready?summary.score:null,score:trial.score,pending:ready?summary.pending:null,approved:ready?summary.approved:null,unrated:ready?summary.unrated:null,reason:trial.reason})),records,note);
   downloadExcelBuffer(await book.xlsx.writeBuffer(),'放射師本期貢獻試算.xlsx');
  }catch{setError('試算匯出失敗，請稍後重試。');}
 };
 return <section className="mb-4 space-y-4 rounded-2xl border border-teal-200 bg-teal-50/30 p-4">
  <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-bold text-teal-900">本期貢獻紀錄與績效試算</h3><button type="button" onClick={()=>setRefresh(v=>v+1)} className="rounded border bg-white px-3 py-2 text-xs">更新事件</button></div>
  <p className="text-xs leading-relaxed text-slate-600">年紀、年資、技能與 T 級不換算本期分數。工作量已有教學／場控點值，額外事件只記錄不同的具體成果。試算控制僅本次頁面有效，未保存為正式制度，不更動原月報及 LINE 排序。</p>
  <div className="grid gap-3 sm:grid-cols-3">{[{label:'工作量權重（%）',value:workWeight,set:setWorkWeight,max:100},{label:'額外貢獻權重（%）',value:extraWeight,set:setExtraWeight,max:100},{label:'每工作日單位：100分基準',value:benchmark,set:setBenchmark,max:undefined}].map(field=><label key={field.label} className="text-xs font-semibold text-slate-700">{field.label}<input type="number" min="0" max={field.max} step="0.01" placeholder="請自行設定" value={field.value} onChange={e=>field.set(e.target.value)} className="mt-1 w-full rounded-lg border border-amber-200 bg-amber-50 p-2 text-sm"/></label>)}</div>
  <p className="text-xs text-slate-600">工作量參考分＝日均 ÷ 自訂基準 × 100，上限100；額外貢獻＝已通過事件的最新覆核分平均。通過但未填分時整項待補；沒有事件也不當成零分。權重為0的項目不要求該項資料。總分＝兩項參考分按權重加總。</p>
  <label className="flex gap-2 text-sm"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmedScope(e.target.checked?sourceScope:null)}/>已核對本次採用的日期、工作量／工作日及已覆核事件，了解日均不代表操作速度。</label>
  {settings.workloadWeight!==0&&!workloadReady&&<p className="rounded-lg bg-amber-50 p-2 text-sm text-amber-900">工作量或教學來源讀取中／讀取失敗，工作量項目暫不產生分數。</p>}
  {settings.workloadWeight!==0&&estimated&&<p className="rounded-lg bg-amber-50 p-2 text-sm text-amber-900">目前含預估工作量，請先關閉頁面原有「預估」選項，才能產生試算分。</p>}
  {error&&<p role="alert" className="text-sm text-amber-900">{error}</p>}{!ready&&!error&&<p role="status" className="text-sm">正在讀取貢獻事件…</p>}
  <div className="flex flex-wrap gap-3"><label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={trialSort} onChange={e=>setTrialSort(e.target.checked)}/>預覽同分類內的試算順序（不變更原排序）</label><button type="button" disabled={!ready} onClick={exportTrial} className="rounded-lg border border-teal-200 bg-white px-3 py-2 text-xs font-bold text-teal-800 disabled:opacity-40">匯出試算與來源 Excel</button></div>
  <div className="overflow-x-auto rounded-lg border bg-white"><table className="w-full min-w-[760px] text-sm"><thead className="bg-slate-100 text-xs"><tr>{['姓名／分類','期間','工作量／工作日','工作量參考分','額外貢獻／來源','本次試算','事件'].map(label=><th key={label} className="p-2 text-left">{label}</th>)}</tr></thead><tbody>{shown.map(({row,summary,trial})=><tr key={row.id} className="border-t"><td className="p-2 font-bold">{row.name}<span className="block text-xs font-normal text-slate-500">{row.groupName}</span></td><td className="p-2 text-xs">{row.from}<br/>{row.to}</td><td className="p-2 tabular-nums">{row.points.toLocaleString()}／{row.days}天</td><td className="p-2">{trial.workloadScore?.toFixed(1)??'—'}</td><td className="p-2 text-xs">{ready?summary.score?.toFixed(1)??'待補':'資料未就緒'}{ready&&<span className="block text-slate-500">通過 {summary.approved}，待覆核 {summary.pending}，未評分 {summary.unrated}</span>}</td><td className="max-w-[220px] p-2">{trial.score===null?<span className="text-xs text-slate-500">{trial.reason}</span>:<strong className="text-teal-800">{trial.score.toFixed(1)}</strong>}</td><td className="p-2"><button type="button" onClick={()=>setSelectedId(selectedId===row.id?'':row.id)} className="min-h-11 whitespace-nowrap rounded border px-3 text-xs">紀錄／覆核</button></td></tr>)}</tbody></table></div>
  {selected&&<ContributionLedger key={`${currentUser.authUserId}:${selected.id}:${selected.from}:${selected.to}`} staff={selected.user!} currentUser={currentUser} range={{staffId:selected.id,from:selected.from,to:selected.to}}/>}
 </section>;
}
