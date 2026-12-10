import React,{useEffect,useRef,useState} from 'react';
import type {User} from '../../types';
import {canManageDevelopment,canReadDevelopment,developmentLabels,recognitionLabels,reviewLabels,summarizeDevelopment,liveDevelopment,validateDevelopment,type DevelopmentInput,type DevelopmentKind,type DevelopmentRecord} from '../../services/skillDevelopment';
import {fetchDevelopment,saveDevelopment,developmentError} from '../../services/skillDevelopmentData';
import {toLocalISOString} from '../../services/utils';
export default function SkillDevelopmentPanel({staff,currentUser,people,skillId}:{staff:User;currentUser:User;people:User[];skillId:string}){
 const allowed=canReadDevelopment(currentUser,staff.id),manager=canManageDevelopment(currentUser),today=toLocalISOString(new Date());
 const [records,setRecords]=useState<DevelopmentRecord[]>([]),[ready,setReady]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[refresh,setRefresh]=useState(0),[saving,setSaving]=useState(false),[limit,setLimit]=useState(12);
 const [kind,setKind]=useState<DevelopmentKind>('quality'),[date,setDate]=useState(today),[note,setNote]=useState(''),[sample,setSample]=useState('1'),[acceptable,setAcceptable]=useState('1'),[mentor,setMentor]=useState(''),[due,setDue]=useState(''),[outcome,setOutcome]=useState('needs_support'),[parent,setParent]=useState(''),[confirmed,setConfirmed]=useState(false);
 const [formOpen,setFormOpen]=useState(false);
 const noteField=useRef<HTMLTextAreaElement>(null);
 useEffect(()=>{if(formOpen)noteField.current?.focus();},[formOpen,kind]);
 const alive=useRef(true);useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 useEffect(()=>{
  if(!allowed)return;
  const controller=new AbortController();setReady(false);setError('');setRecords([]);
  fetchDevelopment(staff.id,skillId,currentUser.authUserId,controller.signal).then(rows=>{if(!controller.signal.aborted){setRecords(rows);setReady(true);}}).catch(e=>{if(!controller.signal.aborted)setError(developmentError(e));});
  return()=>controller.abort();
 },[allowed,staff.id,skillId,currentUser.authUserId,currentUser.role,refresh]);
 if(!allowed)return <section className="rounded-xl border p-4 text-sm text-slate-500">品質與培育紀錄僅供本人與放射師主管查看。</section>;
 const summary=summarizeDevelopment(records,today),live=liveDevelopment(records),activeGoals=summary.goals.filter(g=>g.status==='continue');
 const voided=new Set(records.filter(r=>r.kind==='void').map(r=>r.parent_id));
 const options=kind==='void'?live.filter(r=>['quality','recognition','practice'].includes(r.kind)):activeGoals.map(g=>g.goal);
 const mentors=people.filter(u=>u.isRadiographer&&u.isActive!==false);
 const changeKind=(next:DevelopmentKind)=>{setKind(next);setParent('');setConfirmed(false);setOutcome(next==='review'?'continue':'needs_support');setError('');setFormOpen(true);};
 const submit=async(event:React.FormEvent)=>{
  event.preventDefault();if(saving||!ready||!manager)return;
  const input:DevelopmentInput={staff_id:staff.id,skill_id:skillId,kind,record_date:date,note,parent_id:['practice','review','void'].includes(kind)?parent||null:null,sample_count:['quality','practice'].includes(kind)?Number(sample):null,acceptable_count:kind==='quality'?Number(acceptable):null,mentor_id:kind==='goal'?mentor||null:null,review_date:kind==='goal'?due||null:null,outcome:['recognition','review'].includes(kind)?outcome:null};
  const validation=validateDevelopment(input,today);if(validation){setError(validation);return;}
  const linked=records.find(r=>r.id===input.parent_id);if(linked&&date<linked.record_date){setError('紀錄日期不能早於原始紀錄或目標日期。');return;}
  if(kind==='review'&&outcome==='completed'&&!confirmed){setError('請確認已覆核練習與回饋後，再完成目標。');return;}
  setSaving(true);setError('');setNotice('');
  try{await saveDevelopment(input,currentUser.authUserId);if(alive.current){setNote('');setConfirmed(false);setFormOpen(false);setNotice('已儲存，填寫者與時間已保留。');setRefresh(v=>v+1);window.dispatchEvent(new Event('skill-development-changed'));}}
  catch(e){if(alive.current)setError(developmentError(e));}finally{if(alive.current)setSaving(false);}
 };
 const field='w-full rounded-lg border border-slate-200 bg-white p-2 text-sm';
 return <section className="space-y-4 rounded-xl border border-sky-200 bg-sky-50/30 p-4">
  <div className="flex items-center justify-between gap-2"><h3 className="font-bold text-sky-900">品質覆核與培育追蹤</h3><button type="button" disabled={saving} onClick={()=>setRefresh(v=>v+1)} className="rounded border bg-white px-3 py-1 text-xs">重新整理</button></div>
  <p className="text-xs text-slate-600">此區為全部人工覆核歷程，與上方統計期間分開。技能認定不會自動變更技能矩陣、排班資格或 T 級。請勿輸入病人姓名、病歷號或其他個資。</p>
  {manager&&<div className="space-y-2"><p className="text-sm font-bold text-sky-900">隨手記錄</p><p className="text-xs text-slate-600">已選定 {staff.name}／{skillId}，日期預設今天。點選類型即可填寫，儲存後保留填寫者與時間。</p><div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{Object.entries(developmentLabels).map(([value,label])=><button key={value} type="button" disabled={!ready||saving} onClick={()=>changeKind(value as DevelopmentKind)} className={`min-h-11 rounded-lg border px-3 py-2 text-sm font-bold disabled:opacity-40 ${formOpen&&kind===value?'border-sky-600 bg-sky-700 text-white':'border-sky-200 bg-white text-sky-800 hover:bg-sky-50'}`}>{label}</button>)}</div>{!ready&&<p className="text-xs text-slate-500">紀錄資料讀取完成後即可新增；若提示尚未安裝，需先套用第二批 SQL。</p>}</div>}
  {!ready&&!error&&<p role="status" className="text-sm">正在讀取覆核紀錄…</p>}
  {error&&<p role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{error}</p>}
  {notice&&<p role="status" className="text-sm text-teal-700">{notice}</p>}
  {ready&&<>
   <div className="grid grid-cols-2 gap-2 text-sm"><div className="rounded-lg border bg-white p-3"><p className="text-xs text-slate-500">最新主管認定</p><strong>{recognitionLabels[summary.recognition?.outcome||'']||'尚待覆核'}</strong>{summary.recognition&&<p className="mt-1 text-xs text-slate-500">{summary.recognition.author_name}・{summary.recognition.record_date}</p>}</div><div className="rounded-lg border bg-white p-3"><p className="text-xs text-slate-500">全部有效品質抽核</p><strong>{summary.sampled?`${summary.acceptable}／${summary.sampled} 例符合`:'尚無紀錄'}</strong><p className="mt-1 text-xs text-slate-500">抽核範圍與標準見各筆紀錄，不自動評分。</p></div></div>
   <div className="space-y-2"><h4 className="text-sm font-bold">培育目標與複評</h4>{!summary.goals.length&&<p className="text-sm text-slate-500">尚未建立目標</p>}{summary.goals.map(({goal,status,overdue,practices})=><div key={goal.id} className="rounded-lg border bg-white p-3 text-sm"><div className="flex flex-wrap gap-2"><span className={`rounded px-2 text-xs ${overdue?'bg-red-50 text-red-700':'bg-slate-100 text-slate-700'}`}>{overdue?'複評逾期':reviewLabels[status]||status}</span><span className="text-xs text-slate-500">複評 {goal.review_date}・導師 {people.find(u=>u.id===goal.mentor_id)?.name||goal.mentor_id}</span></div><p className="mt-2 whitespace-pre-wrap break-words">{goal.note}</p><p className="mt-1 text-xs text-slate-500">有效練習 {practices.reduce((sum,p)=>sum+(p.sample_count||0),0)} 次／{practices.length} 筆回饋</p>{manager&&status==='continue'&&<div className="mt-2 flex gap-2"><button type="button" disabled={saving} onClick={()=>{changeKind('practice');setParent(goal.id);}} className="min-h-11 rounded border px-3 text-xs font-bold text-sky-800">記錄練習回饋</button><button type="button" disabled={saving} onClick={()=>{changeKind('review');setParent(goal.id);}} className="min-h-11 rounded border px-3 text-xs font-bold text-sky-800">記錄複評</button></div>}</div>)}</div>
   {manager&&formOpen&&<div className="rounded-lg border border-sky-300 bg-white p-3"><div className="flex items-center justify-between"><h4 className="text-sm font-bold text-sky-800">{developmentLabels[kind]}：{staff.name}／{skillId}</h4><button type="button" disabled={saving} onClick={()=>setFormOpen(false)} className="min-h-11 px-3 text-xs text-slate-500">收合（保留未儲存內容）</button></div><form onSubmit={submit} className="mt-3 space-y-3"><fieldset disabled={saving} className="space-y-3">
    <label className="block text-xs">紀錄類型<select value={kind} onChange={e=>changeKind(e.target.value as DevelopmentKind)} className={field}>{Object.entries(developmentLabels).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
    <label className="block text-xs">紀錄日期<input type="date" required max={today} value={date} onChange={e=>setDate(e.target.value)} className={field}/></label>
    {['practice','review','void'].includes(kind)&&<label className="block text-xs">{kind==='void'?'欲更正撤銷的原始紀錄':'培育目標'}<select required value={parent} onChange={e=>setParent(e.target.value)} className={field}><option value="">請選擇</option>{options.map(r=><option key={r.id} value={r.id}>{r.record_date} {developmentLabels[r.kind]}：{r.note.slice(0,50)}</option>)}</select></label>}
    {['quality','practice'].includes(kind)&&<label className="block text-xs">{kind==='quality'?'抽核例數':'練習次數'}<input type="number" min="1" max="10000" step="1" required value={sample} onChange={e=>setSample(e.target.value)} className={field}/></label>}
    {kind==='quality'&&<label className="block text-xs">符合例數<input type="number" min="0" max={sample} step="1" required value={acceptable} onChange={e=>setAcceptable(e.target.value)} className={field}/></label>}
    {kind==='goal'&&<><label className="block text-xs">指定導師<select required value={mentor} onChange={e=>setMentor(e.target.value)} className={field}><option value="">請選擇導師</option>{mentors.map(u=><option key={u.id} value={u.id}>{u.name}</option>)}</select></label><label className="block text-xs">複評日期<input type="date" min={date} required value={due} onChange={e=>setDue(e.target.value)} className={field}/></label></>}
    {['recognition','review'].includes(kind)&&<label className="block text-xs">{kind==='recognition'?'主管認定':'複評結果'}<select value={outcome} onChange={e=>{setOutcome(e.target.value);setConfirmed(false);}} className={field}>{Object.entries(kind==='recognition'?recognitionLabels:reviewLabels).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>}
    <label className="block text-xs">{kind==='quality'?'抽核項目、標準及改善建議':kind==='goal'?'目標、安排的練習機會與完成條件':kind==='practice'?'練習內容、觀察與導師回饋':kind==='void'?'更正撤銷原因（原文仍保留）':'具體覆核依據與後續建議'}<textarea ref={noteField} placeholder="請填寫具體觀察、依據或後續安排" required maxLength={2000} rows={4} value={note} onChange={e=>setNote(e.target.value)} className={field}/></label>
    {kind==='review'&&outcome==='completed'&&<label className="flex gap-2 text-xs"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>已核對練習與回饋，確認本目標完成；不代表自動取得排班資格。</label>}
    <button type="submit" className="w-full rounded-lg bg-sky-700 p-2 text-sm font-bold text-white disabled:opacity-50">{saving?'儲存中…':'儲存並保留歷程'}</button>
   </fieldset></form></div>}
   <details className="rounded-lg border bg-white p-3"><summary className="cursor-pointer text-sm font-bold">全部紀錄歷程（{records.length} 筆）</summary><ol className="mt-3 space-y-3">{records.slice(0,limit).map(record=><li key={record.id} className={`border-l-2 pl-3 text-sm ${voided.has(record.id)?'border-slate-200 text-slate-400':'border-sky-200'}`}><p className="font-bold">{developmentLabels[record.kind]}{voided.has(record.id)?'（已更正撤銷）':''} {recognitionLabels[record.outcome||'']||reviewLabels[record.outcome||'']||''}</p><p className="text-xs">{record.record_date}・填寫 {record.author_name}・{new Date(record.created_at).toLocaleString('zh-TW',{timeZone:'Asia/Taipei'})}</p>{record.kind==='quality'&&<p className="text-xs">符合 {record.acceptable_count}／抽核 {record.sample_count} 例</p>}{record.kind==='practice'&&<p className="text-xs">練習 {record.sample_count} 次</p>}{record.parent_id&&<p className="text-xs text-slate-500">關聯：{records.find(r=>r.id===record.parent_id)?.note.slice(0,80)||record.parent_id}</p>}<p className="mt-1 whitespace-pre-wrap break-words">{record.note}</p></li>)}</ol>{records.length>limit&&<button type="button" onClick={()=>setLimit(v=>v+12)} className="mt-3 text-sm text-sky-700">顯示更多紀錄</button>}</details>
  </>}
 </section>;
}
