import React,{useEffect,useState} from 'react';
import type {User} from '../../types';
import {canManageDevelopment,summarizeDevelopment,reviewLabels,type DevelopmentRecord} from '../../services/skillDevelopment';
import {fetchDevelopmentGoals,developmentError} from '../../services/skillDevelopmentData';
import {RADIOGRAPHER_SKILLS} from '../../services/skills';
import {toLocalISOString} from '../../services/utils';
export default function SkillDevelopmentGoals({people,currentUser,onOpen}:{people:User[];currentUser:User;onOpen:(staffId:string,skillId:string)=>void}){
 const [rows,setRows]=useState<DevelopmentRecord[]>([]),[ready,setReady]=useState(false),[error,setError]=useState(''),[refresh,setRefresh]=useState(0),[closed,setClosed]=useState(false);
 const ids=people.filter(person=>canManageDevelopment(currentUser)||person.id===currentUser.id).map(p=>p.id).sort();
 const idKey=JSON.stringify(ids);
 useEffect(()=>{
  const controller=new AbortController();setReady(false);setRows([]);setError('');
  fetchDevelopmentGoals(JSON.parse(idKey),currentUser.authUserId,controller.signal).then(data=>{if(!controller.signal.aborted){setRows(data);setReady(true);}}).catch(e=>{if(!controller.signal.aborted)setError(developmentError(e));});
  return()=>controller.abort();
 },[idKey,currentUser.authUserId,currentUser.role,refresh]);
 useEffect(()=>{const update=()=>setRefresh(v=>v+1);window.addEventListener('skill-development-changed',update);return()=>window.removeEventListener('skill-development-changed',update);},[]);
 const all=summarizeDevelopment(rows,toLocalISOString(new Date())).goals;
 const goals=all.filter(g=>closed||g.status==='continue').sort((a,b)=>Number(b.overdue)-Number(a.overdue)||(a.goal.review_date||'').localeCompare(b.goal.review_date||''));
 return <section className="rounded-xl border border-sky-200 bg-white p-4 space-y-3">
  <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-bold text-sky-900">{canManageDevelopment(currentUser)?'在職放射師培育待辦':'我的培育待辦'}</h3><button type="button" onClick={()=>setRefresh(v=>v+1)} className="rounded border px-3 py-1 text-xs">重新整理</button></div>
  <p className="text-xs text-slate-500">依複評日期安排追蹤，逾期優先；不依工作量排名。非主管僅顯示本人。</p>
  <label className="flex gap-2 text-sm"><input type="checkbox" checked={closed} onChange={e=>setClosed(e.target.checked)}/>包含已完成／取消</label>
  {error?<p role="alert" className="text-sm text-amber-800">{error}</p>:!ready?<p role="status" className="text-sm">正在讀取培育待辦…</p>:<>
   <p className="text-sm">進行中 {all.filter(g=>g.status==='continue').length} 項・複評逾期 {all.filter(g=>g.overdue).length} 項</p>
   {!goals.length&&<p className="text-sm text-slate-500">目前沒有符合條件的目標，可從個人技能明細建立。</p>}
   <div className="max-h-96 space-y-2 overflow-auto">{goals.map(({goal,status,overdue})=><button key={goal.id} type="button" onClick={()=>onOpen(goal.staff_id,goal.skill_id)} className="block w-full rounded-lg border border-slate-200 p-3 text-left hover:bg-sky-50"><div className="flex flex-wrap gap-2 text-sm"><strong>{people.find(p=>p.id===goal.staff_id)?.name||goal.staff_id}・{goal.skill_id} {RADIOGRAPHER_SKILLS.find(s=>s.id===goal.skill_id)?.name}</strong><span className={overdue?'text-red-700':'text-slate-500'}>{overdue?'複評逾期':reviewLabels[status]} {goal.review_date}</span></div><p className="mt-1 whitespace-pre-wrap break-words text-xs text-slate-600">{goal.note}</p></button>)}</div>
  </>}
 </section>;
}
