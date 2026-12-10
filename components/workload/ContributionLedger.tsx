import React,{useEffect,useState} from 'react';
import type {User} from '../../types';
import {contributionCategories,managesContributions,summarizeContributions,validateContribution,type ContributionInput,type ContributionRecord,type ContributionRange,type ContributionCategory} from '../../services/contributionTrial';
import {fetchContributions,saveContribution,contributionError} from '../../services/contributionData';
import {toLocalISOString} from '../../services/utils';
const statusLabels:Record<string,string>={pending:'待覆核',approved:'已通過',rejected:'未通過',void:'已撤銷'};
export default function ContributionLedger({staff,currentUser,range}:{staff:Pick<User,'id'|'name'>;currentUser:User;range:ContributionRange}){
 const manager=managesContributions(currentUser),allowed=manager||currentUser.id===staff.id,today=toLocalISOString(new Date());
 const defaultDate=today<range.from?today:today>range.to?range.to:today;
 const [records,setRecords]=useState<ContributionRecord[]>([]),[ready,setReady]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[refresh,setRefresh]=useState(0),[saving,setSaving]=useState(false),[open,setOpen]=useState(false);
 const [kind,setKind]=useState<'event'|'review'|'void'>('event'),[date,setDate]=useState(defaultDate),[category,setCategory]=useState<ContributionCategory>('support'),[title,setTitle]=useState(''),[action,setAction]=useState(''),[result,setResult]=useState(''),[note,setNote]=useState(''),[parent,setParent]=useState(''),[decision,setDecision]=useState<'approved'|'rejected'>('approved'),[score,setScore]=useState('');
 useEffect(()=>{
  if(!allowed)return;const controller=new AbortController();setReady(false);setRecords([]);setError('');
  fetchContributions([range],currentUser.authUserId,controller.signal).then(data=>{if(!controller.signal.aborted){setRecords(data);setReady(true);}}).catch(e=>{if(!controller.signal.aborted)setError(contributionError(e));});
  return()=>controller.abort();
 },[allowed,staff.id,range.from,range.to,currentUser.authUserId,currentUser.role,refresh]);
 if(!allowed)return <p className="text-sm text-slate-500">貢獻紀錄僅供本人與放射師主管查看。</p>;
 const summary=summarizeContributions(records,range);
 const start=(next:'event'|'review'|'void',id='')=>{setKind(next);setParent(id);setDate(next==='event'?defaultDate:today);setOpen(true);setNote('');setScore('');setError('');};
 const submit=async(e:React.FormEvent)=>{
  e.preventDefault();if(!ready||saving)return;
  const input:ContributionInput={staff_id:staff.id,kind,parent_id:kind==='event'?null:parent,record_date:date,category:kind==='event'?category:null,title:kind==='event'?title:null,action_text:kind==='event'?action:null,result_text:kind==='event'?result:null,note:kind==='event'?null:note,decision:kind==='review'?decision:null,trial_score:kind==='review'&&decision==='approved'&&score!==''?Number(score):null};
  if(kind==='event'&&(date<range.from||date>range.to)){setError('事件日期不在目前期間，請切換至對應期間再登錄。');return;}
  const invalid=validateContribution(input,today);if(invalid){setError(invalid);return;}
  setSaving(true);setError('');setNotice('');
  try{await saveContribution(input,currentUser.authUserId);setOpen(false);setTitle('');setAction('');setResult('');setNotice('已保存事件與填寫歷程；試算分不是核定績效或獎金。');setRefresh(v=>v+1);window.dispatchEvent(new Event('contribution-records-changed'));}catch(e){setError(contributionError(e));}finally{setSaving(false);}
 };
 const field='w-full rounded-lg border border-slate-200 bg-white p-2 text-sm';
 return <section className="space-y-3 rounded-xl border border-teal-200 bg-white p-4">
  <div className="flex flex-wrap justify-between gap-2"><h3 className="font-bold text-teal-900">{staff.name}：貢獻事件與覆核</h3><button type="button" disabled={saving} onClick={()=>setRefresh(v=>v+1)} className="rounded border px-3 py-1 text-xs">重新整理</button></div>
  <p className="text-xs text-slate-600">事件期間 {range.from}～{range.to}；後補覆核歸屬原事件日期。記錄具體行動與結果，勿填病人個資。教學與場控已有工作量計算，勿重複登記相同成果來加分。</p>
  <button type="button" disabled={!ready||saving||range.from>today} onClick={()=>start('event')} className="min-h-11 rounded-lg bg-teal-700 px-4 text-sm font-bold text-white disabled:opacity-40">新增貢獻事件</button>
  {range.from>today&&<p className="text-xs text-amber-800">此期間尚未開始，請切換至事件發生的期間登錄。</p>}
  {!ready&&!error&&<p role="status" className="text-sm">讀取中…</p>}{error&&<p role="alert" className="rounded bg-amber-50 p-2 text-sm text-amber-900">{error}</p>}{notice&&<p role="status" className="text-sm text-teal-800">{notice}</p>}
  {ready&&<p className="text-sm">待覆核 {summary.pending} 件・已通過 {summary.approved} 件・通過但未填試算分 {summary.unrated} 件。{summary.score===null?'額外貢獻試算分待補。':`已通過事件平均參考分 ${summary.score.toFixed(1)}。`}</p>}
  {ready&&open&&<form onSubmit={submit} className="rounded-lg border border-teal-200 bg-teal-50/30 p-3"><fieldset disabled={saving} className="space-y-3"><h4 className="font-bold">{kind==='event'?'新增事件':kind==='review'?'追加主管覆核':'更正撤銷事件'}</h4>
   <label className="block text-xs">{kind==='event'?'事件日期':'覆核／更正日期'}<input type="date" required max={today} value={date} onChange={e=>setDate(e.target.value)} className={field}/></label>
   {kind==='event'?<><label className="block text-xs">事件類型<select value={category} onChange={e=>setCategory(e.target.value as ContributionCategory)} className={field}>{Object.entries(contributionCategories).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label><label className="block text-xs">事件名稱<input required maxLength={120} value={title} onChange={e=>setTitle(e.target.value)} className={field}/></label><label className="block text-xs">具體行動<textarea required maxLength={2000} value={action} onChange={e=>setAction(e.target.value)} className={field}/></label><label className="block text-xs">結果與可核對成果<textarea required maxLength={2000} value={result} onChange={e=>setResult(e.target.value)} className={field}/></label></>:<><p className="text-sm font-semibold">原事件：{records.find(r=>r.id===parent)?.title}</p>{kind==='review'&&<><label className="block text-xs">覆核結果<select value={decision} onChange={e=>setDecision(e.target.value as 'approved'|'rejected')} className={field}><option value="approved">通過</option><option value="rejected">未通過</option></select></label>{decision==='approved'&&<label className="block text-xs">試算參考分（可留白，0～100；需在依據說明評分標準）<input type="number" min="0" max="100" step="0.01" value={score} onChange={e=>setScore(e.target.value)} className={field}/></label>}</>}<label className="block text-xs">{kind==='review'?'覆核依據、評分標準與後續建議':'更正撤銷原因'}<textarea required maxLength={2000} value={note} onChange={e=>setNote(e.target.value)} className={field}/></label></>}
   <div className="flex gap-2"><button type="submit" className="min-h-11 rounded-lg bg-teal-700 px-4 text-sm font-bold text-white">{saving?'儲存中…':'儲存並保留歷程'}</button><button type="button" onClick={()=>setOpen(false)} className="min-h-11 px-3 text-sm">收合</button></div>
  </fieldset></form>}
  <div className="space-y-2">{summary.events.map(({event,review,status})=><article key={event.id} className={`rounded-lg border p-3 ${status==='void'?'bg-slate-50 text-slate-500':'bg-white'}`}><div className="flex flex-wrap justify-between gap-2"><strong className="text-sm">{event.title}</strong><span className={`text-xs ${status==='pending'?'text-amber-700':status==='approved'?'text-teal-700':'text-slate-500'}`}>{statusLabels[status]}</span></div><p className="mt-1 text-xs text-slate-500">{event.event_date}・{contributionCategories[event.category!]}・填寫 {event.author_name}</p><p className="mt-2 whitespace-pre-wrap break-words text-sm">行動：{event.action_text}<br/>結果：{event.result_text}</p>{review&&<p className="mt-2 whitespace-pre-wrap break-words text-xs text-slate-600">最新覆核：{review.author_name}／{review.record_date}；參考分 {review.trial_score??'未填'}<br/>{review.note}</p>}
   {manager&&status!=='void'&&<div className="mt-2 flex gap-2"><button type="button" disabled={saving} onClick={()=>start('review',event.id)} className="min-h-11 rounded border px-3 text-xs">{review?'追加覆核／修正評分':'主管覆核'}</button><button type="button" disabled={saving} onClick={()=>start('void',event.id)} className="min-h-11 px-3 text-xs text-slate-500">更正撤銷</button></div>}
   <details className="mt-2 text-xs"><summary className="cursor-pointer text-slate-500">原始紀錄與覆核歷程</summary>{records.filter(r=>r.id===event.id||r.parent_id===event.id).map(r=><p key={r.id} className="mt-2 whitespace-pre-wrap break-words">{r.kind==='event'?'建立事件':r.kind==='review'?'覆核':'撤銷'}：{r.author_name} {new Date(r.created_at).toLocaleString('zh-TW',{timeZone:'Asia/Taipei'})} {r.decision?statusLabels[r.decision]:''} {r.trial_score===null?'':`參考分 ${r.trial_score}`}<br/>{r.note||r.action_text}</p>)}</details>
  </article>)}</div>
 </section>;
}
