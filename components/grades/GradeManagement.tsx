import { useTodayDate } from "../../hooks/useTodayDate";
import React,{useEffect,useState} from 'react';
import type {User} from '../../types';
import {blankGradeCriteria,canManageGrades,effectiveGrade,latestGradeRecord,validateGradeRubric,validateGradeApproval,gradeCriteriaFields,type GradeCriteria,type GradeRubric,type GradeApproval,type GradeRubricInput,type GradeApprovalInput} from '../../services/radiographerGrades';
import {fetchGradeRubrics,fetchGradeApprovals,saveGradeRubric,saveGradeApproval,gradeError} from '../../services/radiographerGradeData';
import {buildSkillReport} from '../../services/radiographerSkillReport';
const field='w-full rounded-lg border border-slate-200 bg-white p-2 text-sm';
function CriteriaRows({criteria}:{criteria:GradeCriteria[]}){
 return <div className="max-h-[420px] overflow-auto rounded-lg border"><table className="w-full min-w-[700px] text-xs"><thead className="sticky top-0 bg-slate-100"><tr><th className="p-2">職等</th>{Object.values(gradeCriteriaFields).map(label=><th key={label} className="p-2 text-left">{label}</th>)}</tr></thead><tbody>{criteria.map(row=><tr key={row.level} className="border-t"><th className="p-2 text-sky-800">T{row.level}</th>{Object.keys(gradeCriteriaFields).map(key=><td key={key} className="whitespace-pre-wrap break-words p-2 align-top">{row[key as keyof typeof gradeCriteriaFields]||'—'}</td>)}</tr>)}</tbody></table></div>;
}
function ApprovalEditor({person,currentUser,rubrics,records,onSaved}:{person:User;currentUser:User;rubrics:GradeRubric[];records:GradeApproval[];onSaved:()=>void}){
 const today=useTodayDate();
 const [dateOverride,setDateOverride]=useState<string|null>(null);
 const date=dateOverride??today;
 const [rubricId,setRubricId]=useState(''),[level,setLevel]=useState(''),[reason,setReason]=useState(''),[evidence,setEvidence]=useState(''),[confirmed,setConfirmed]=useState(false),[error,setError]=useState(''),[saving,setSaving]=useState(false);
 const [previousId]=useState(latestGradeRecord(records,person.id)?.id||null);
 const rubric=rubrics.find(r=>r.id===rubricId),criteria=rubric?.criteria.find(c=>c.level===Number(level));
 const submit=async(e:React.FormEvent)=>{
  e.preventDefault();if(saving)return;
  const input:GradeApprovalInput={staff_id:person.id,kind:'approve',level:level?Number(level):null,rubric_id:rubricId||null,effective_date:date||null,previous_id:previousId,target_id:null,reason,evidence};
  const invalid=validateGradeApproval(input);if(invalid){setError(invalid);return;}if(!confirmed){setError('請先確認已覆核資格條件及具體證據。');return;}
  setSaving(true);setError('');try{await saveGradeApproval(input,currentUser.authUserId);onSaved();}catch(e){setError(gradeError(e));}finally{setSaving(false);}
 };
 const skills=buildSkillReport(person);
 return <details className="rounded-xl border border-sky-200 bg-white p-3"><summary className="cursor-pointer text-sm font-bold text-sky-800">人工核定 {person.name} 的職等</summary><form onSubmit={submit} className="mt-3"><fieldset disabled={saving} className="space-y-3">
  <p className="text-xs text-slate-600">目前技能登錄 {skills?.coverage||'—'}，僅供參考。品質、獨立作業、帶教與 leadership 需依實際紀錄覆核，不能以技能數或工作量直接換等。</p>
  <label className="block text-xs">採用資格版本<select required value={rubricId} onChange={e=>{setRubricId(e.target.value);setConfirmed(false);}} className={field}><option value="">請選擇已發布版本</option>{rubrics.filter(r=>r.status==='published').map(r=><option key={r.id} value={r.id}>{r.title}／{new Date(r.created_at).toLocaleString('zh-TW',{timeZone:'Asia/Taipei'})}</option>)}</select></label>
  <label className="block text-xs">核定職等<select required value={level} onChange={e=>{setLevel(e.target.value);setConfirmed(false);}} className={field}><option value="">請人工選擇</option>{Array.from({length:10},(_,i)=><option key={i+1} value={i+1}>T{i+1}</option>)}</select></label>
  {criteria&&<div className="space-y-1 rounded-lg bg-sky-50 p-3 text-xs"><strong>T{level} 本版條件</strong>{Object.entries(gradeCriteriaFields).map(([key,label])=><p key={key} className="whitespace-pre-wrap break-words">{label}：{criteria[key as keyof typeof gradeCriteriaFields]||'未另訂'}</p>)}</div>}
  <label className="block text-xs">生效日期<input type="date" required value={date} onChange={e=>{setDateOverride(e.target.value);setConfirmed(false);}} className={field}/></label>
  <p className="text-xs text-slate-500">未來日期會列為預定生效，日期到達後才顯示為當時有效職等。回溯日期會影響該日期的職等參考。</p>
  <label className="block text-xs">核定原因<textarea required maxLength={2000} value={reason} onChange={e=>{setReason(e.target.value);setConfirmed(false);}} className={field}/></label>
  <label className="block text-xs">覆核依據（品質、獨立操作、培育／任務成果及相關紀錄日期；勿填病人個資）<textarea required rows={4} maxLength={4000} value={evidence} onChange={e=>{setEvidence(e.target.value);setConfirmed(false);}} className={field}/></label>
  <label className="flex gap-2 text-xs"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>已人工覆核所選資格版本與依據，確認此核定；不自動變更排班技能或薪資。</label>
  {error&&<p role="alert" className="text-sm text-amber-800">{error}</p>}
  <button type="submit" className="min-h-11 rounded-lg bg-sky-700 px-4 text-sm font-bold text-white">{saving?'儲存中…':'確認核定並保留歷程'}</button>
 </fieldset></form></details>;
}
export default function GradeManagement({people,currentUser}:{people:User[];currentUser:User}){
 const manager=canManageGrades(currentUser),today=useTodayDate();
 const candidates=people.filter(p=>p.isRadiographer&&(manager||p.id===currentUser.id));
 const ids=JSON.stringify(candidates.map(p=>p.id).sort());
 const [rubrics,setRubrics]=useState<GradeRubric[]>([]),[records,setRecords]=useState<GradeApproval[]>([]),[loaded,setLoaded]=useState(''),[error,setError]=useState(''),[notice,setNotice]=useState(''),[refresh,setRefresh]=useState(0),[selectedId,setSelectedId]=useState(currentUser.id),[asOfOverride,setAsOfOverride]=useState<string|null>(null);
 const asOf=asOfOverride??today;
 const [criteria,setCriteria]=useState(blankGradeCriteria),[title,setTitle]=useState(''),[versionNote,setVersionNote]=useState(''),[basedOn,setBasedOn]=useState<string|null>(null),[publishConfirmed,setPublishConfirmed]=useState(false),[saving,setSaving]=useState(false),[viewVersion,setViewVersion]=useState(''),[voidTarget,setVoidTarget]=useState(''),[voidReason,setVoidReason]=useState('');
 const scope=JSON.stringify([ids,currentUser.authUserId,currentUser.role]),ready=loaded===scope;
 useEffect(()=>{
  const controller=new AbortController();setLoaded('');setRubrics([]);setRecords([]);setError('');
  Promise.all([fetchGradeRubrics(currentUser.authUserId,controller.signal),fetchGradeApprovals(JSON.parse(ids),currentUser.authUserId,controller.signal)]).then(([rules,history])=>{if(!controller.signal.aborted){setRubrics(rules);setRecords(history);setLoaded(scope);}}).catch(e=>{if(!controller.signal.aborted)setError(gradeError(e));});
  return()=>controller.abort();
 },[ids,currentUser.authUserId,currentUser.role,refresh]);
 useEffect(()=>{const changed=()=>setRefresh(v=>v+1);window.addEventListener('radiographer-grade-changed',changed);return()=>window.removeEventListener('radiographer-grade-changed',changed);},[]);
 const saved=()=>{setNotice('已保存核定／版本歷程。');setVoidTarget('');setVoidReason('');window.dispatchEvent(new Event('radiographer-grade-changed'));};
 const selected=candidates.find(p=>p.id===selectedId)||candidates[0];
 const viewed=rubrics.find(r=>r.id===viewVersion)||rubrics.find(r=>r.status==='published')||rubrics[0];
 const own=selected?records.filter(r=>r.staff_id===selected.id):[],current=selected&&asOf?effectiveGrade(records,selected.id,asOf):null;
 const voided=new Set(own.filter(r=>r.kind==='void').map(r=>r.target_id));
 const saveRubric=async(status:'draft'|'published')=>{
  if(!manager||saving||!ready)return;
  const input:GradeRubricInput={title,status,criteria,based_on:basedOn,note:versionNote};const invalid=validateGradeRubric(input);if(invalid){setError(invalid);return;}if(status==='published'&&!publishConfirmed){setError('請先確認資格條件已完成主管審核。');return;}
  setSaving(true);setError('');try{await saveGradeRubric(input,currentUser.authUserId);setPublishConfirmed(false);saved();}catch(e){setError(gradeError(e));}finally{setSaving(false);}
 };
 const submitVoid=async(e:React.FormEvent)=>{
  e.preventDefault();if(!selected||saving||!manager||!ready)return;
  const input:GradeApprovalInput={staff_id:selected.id,kind:'void',level:null,rubric_id:null,effective_date:null,previous_id:latestGradeRecord(records,selected.id)?.id||null,target_id:voidTarget,reason:voidReason,evidence:null};
  const invalid=validateGradeApproval(input);if(invalid){setError(invalid);return;}
  setSaving(true);setError('');try{await saveGradeApproval(input,currentUser.authUserId);saved();}catch(e){setError(gradeError(e));}finally{setSaving(false);}
 };
 return <section className="space-y-4 rounded-2xl border border-violet-200 bg-violet-50/30 p-4">
  <div className="flex flex-wrap justify-between gap-2"><h3 className="font-bold text-violet-900">T1～T10 資格表與人工核定</h3><button type="button" disabled={saving} onClick={()=>setRefresh(v=>v+1)} className="rounded border bg-white px-3 py-2 text-xs">重新整理</button></div>
  <p className="text-xs text-slate-600">資格條件由主管訂定並發布。年紀、年資、技能數與工作量不自動換成職等；核定不連動薪資，也不改動排班資格。一般同仁僅能看已發布資格表與自己的核定歷程。</p>
  {error&&<p role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{error}</p>}{notice&&<p role="status" className="text-sm text-teal-800">{notice}</p>}{!ready&&!error&&<p role="status">讀取職等資料中…</p>}
  {ready&&<>
   <details className="rounded-xl border bg-white p-3" open><summary className="cursor-pointer text-sm font-bold text-violet-800">資格版本與條件</summary><div className="mt-3 space-y-3"><label className="block text-xs">查看版本<select value={viewed?.id||''} onChange={e=>setViewVersion(e.target.value)} className={field}><option value="">請選擇</option>{rubrics.map(r=><option key={r.id} value={r.id}>{r.status==='draft'?'草稿':'已發布'}：{r.title}／{new Date(r.created_at).toLocaleString('zh-TW',{timeZone:'Asia/Taipei'})}</option>)}</select></label>{viewed?<><p className="text-xs text-slate-600">{viewed.author_name}・{viewed.note}</p><CriteriaRows criteria={viewed.criteria}/>{manager&&<button type="button" disabled={saving} onClick={()=>{setCriteria(structuredClone(viewed.criteria));setTitle(viewed.title);setBasedOn(viewed.id);setVersionNote('');setPublishConfirmed(false);}} className="min-h-11 rounded border px-3 text-xs">複製此版作為修訂草稿</button>}</>:<p className="text-sm text-slate-500">尚無資格版本；不預設任何 T 級條件。</p>}</div></details>
   {manager&&<details className="rounded-xl border bg-white p-3"><summary className="cursor-pointer text-sm font-bold text-violet-800">編輯 T1～T10 資格表／建立新版本</summary><fieldset disabled={saving} className="mt-3 space-y-3"><label className="block text-xs">資格表名稱<input required maxLength={120} value={title} onChange={e=>{setTitle(e.target.value);setPublishConfirmed(false);}} className={field}/></label><p className="text-xs text-slate-500">{basedOn?'以既有版本修訂，儲存會新增版本，不覆寫原文。':'全新資格表；條件留白可先存草稿，正式發布前每一級至少要有一項條件。'}</p>
    <div className="max-h-[500px] space-y-3 overflow-auto">{criteria.map((row,index)=><div key={row.level} className="rounded-lg border bg-slate-50 p-3"><h4 className="font-bold text-violet-800">T{row.level}</h4><div className="mt-2 grid gap-2 md:grid-cols-2">{Object.entries(gradeCriteriaFields).map(([key,label])=><label key={key} className="text-xs">{label}<textarea rows={2} maxLength={2000} value={row[key as keyof typeof gradeCriteriaFields]} placeholder="尚未訂定，可先留白" onChange={e=>{setCriteria(previous=>previous.map((entry,i)=>i===index?{...entry,[key]:e.target.value}:entry));setPublishConfirmed(false);}} className={field}/></label>)}</div></div>)}</div>
    <label className="block text-xs">本版修訂／發布說明<textarea maxLength={2000} value={versionNote} onChange={e=>{setVersionNote(e.target.value);setPublishConfirmed(false);}} className={field}/></label><label className="flex gap-2 text-xs"><input type="checkbox" checked={publishConfirmed} onChange={e=>setPublishConfirmed(e.target.checked)}/>已確認本版 T1～T10 條件完成主管審核，正式發布後可供人工核定使用。</label><div className="flex flex-wrap gap-2"><button type="button" onClick={()=>saveRubric('draft')} className="min-h-11 rounded border px-4 text-sm">保存草稿版本</button><button type="button" onClick={()=>saveRubric('published')} className="min-h-11 rounded-lg bg-violet-700 px-4 text-sm font-bold text-white">發布新資格版本</button><button type="button" onClick={()=>{setCriteria(blankGradeCriteria());setTitle('');setBasedOn(null);setVersionNote('');setPublishConfirmed(false);}} className="min-h-11 px-3 text-xs text-slate-500">另建空白資格表</button></div>
   </fieldset></details>}
   <div className="grid gap-3 md:grid-cols-2"><label className="text-xs">檢視人員<select value={selected?.id||''} onChange={e=>{setSelectedId(e.target.value);setVoidTarget('');setVoidReason('');}} className={field}>{candidates.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label><label className="text-xs">職等檢視日期<input type="date" value={asOf} onChange={e=>setAsOfOverride(e.target.value===today?null:e.target.value)} className={field}/></label></div>
   {selected&&<>
    <div className="rounded-xl border bg-white p-4"><p className="text-sm font-bold">{selected.name}／{asOf||'未指定日期'}：{!asOf?'請指定檢視日期':current?`T${current.level}`:'未核定'}</p>{current&&<p className="mt-1 text-xs text-slate-600">生效 {current.effective_date}・核定 {current.author_name}・資格版本 {rubrics.find(r=>r.id===current.rubric_id)?.title||current.rubric_id}</p>}<p className="mt-2 text-xs text-slate-500">預定生效：{own.filter(r=>r.kind==='approve'&&!voided.has(r.id)&&r.effective_date!>today).map(r=>`T${r.level}（${r.effective_date}）`).join('、')||'無'}</p></div>
    {manager&&<ApprovalEditor key={`${selected.id}:${latestGradeRecord(records,selected.id)?.id||'new'}`} person={selected} currentUser={currentUser} rubrics={rubrics} records={records} onSaved={saved}/>}
    <details className="rounded-xl border bg-white p-3"><summary className="cursor-pointer text-sm font-bold">{selected.name} 的核定與更正歷程（{own.length} 筆）</summary><div className="mt-3 space-y-3">{own.map(record=><article key={record.id} className="rounded-lg border p-3 text-sm"><p className="font-bold">{record.kind==='approve'?`核定 T${record.level}，生效 ${record.effective_date}`:'撤銷原核定'}{voided.has(record.id)?'（已撤銷）':''}</p><p className="mt-1 text-xs text-slate-500">{record.author_name}／{new Date(record.created_at).toLocaleString('zh-TW',{timeZone:'Asia/Taipei'})}</p><p className="mt-2 whitespace-pre-wrap break-words">原因：{record.reason}</p>{record.evidence&&<p className="whitespace-pre-wrap break-words">依據：{record.evidence}</p>}{record.rubric_id&&<p className="mt-1 text-xs text-slate-500">資格版本：{rubrics.find(r=>r.id===record.rubric_id)?.title||record.rubric_id}</p>}{record.target_id&&<p className="text-xs text-slate-500">原核定：T{own.find(r=>r.id===record.target_id)?.level}／{own.find(r=>r.id===record.target_id)?.effective_date}</p>}{manager&&record.kind==='approve'&&!voided.has(record.id)&&<button type="button" disabled={saving} onClick={()=>{setVoidTarget(record.id);setVoidReason('');}} className="mt-2 min-h-11 rounded border px-3 text-xs">更正撤銷這筆核定</button>}</article>)}</div></details>
    {manager&&voidTarget&&<form onSubmit={submitVoid} className="space-y-3 rounded-lg border border-amber-200 bg-white p-3"><p className="text-sm font-bold">撤銷核定 T{own.find(r=>r.id===voidTarget)?.level}（原文保留，可能恢復先前有效職等）</p><textarea required maxLength={2000} value={voidReason} onChange={e=>setVoidReason(e.target.value)} placeholder="請填寫更正原因" className={field}/><button type="submit" disabled={saving} className="min-h-11 rounded border px-4 text-sm">確認撤銷並留下歷程</button></form>}
   </>}
  </>}
 </section>;
}
