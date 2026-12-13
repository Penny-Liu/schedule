import LeaveDailyDemand from "./LeaveDailyDemand";
import {canViewUltrasoundOrders} from "../../services/ultrasoundOrderVisibility";
import {ArrowRight,CalendarDays,Check,LayoutGrid,RefreshCw,Users,X} from "lucide-react";
import {getStationChipStyle} from "../shared/radiographerStationStyles";
import React,{useState,useEffect,useRef} from 'react';
import {db} from '../../services/store';
import {LeaveStatus,LeaveType,SPECIAL_ROLES,type LeaveRequest,type Shift,type User} from '../../types';
import {leaveReviewDates,previewDay,sameDayLeaveRequests} from '../../services/leaveManpowerPreview';
import {calculateDailyLoadRate,isUserLearningStationOnDate} from '../../services/radiographerDailyLoad';
export interface LeaveManpowerSnapshot {leave:LeaveRequest;shifts:Shift[];users:User[];token:string;working:Record<string,boolean>;checkedAt:string;stats:Record<string,any>;stations:string[];leaves:LeaveRequest[];}
export default function LeaveManpowerReview({leave,queue,revision,onSelect,onApprove,onClose,currentUser={}}:{leave:LeaveRequest;queue:LeaveRequest[];revision:number;currentUser?:Pick<User,'permissions'>;onSelect:(id:string)=>void;onApprove:(snapshot:LeaveManpowerSnapshot)=>Promise<boolean|undefined>;onClose:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null),request=useRef(0);
 const [snapshot,setSnapshot]=useState<LeaveManpowerSnapshot|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(false),[saving,setSaving]=useState(false),[date,setDate]=useState(leave.startDate);
 let dates:string[]=[];let rangeError='';try{dates=leaveReviewDates(leave);}catch(e){rangeError=e instanceof Error?e.message:'日期無效';}
 const token=()=>JSON.stringify([db.getPageReadEpoch(),db.getUsers(),db.settings,db.getShifts(leave.startDate,leave.endDate),db.getLeaves().filter(l=>l.startDate<=leave.endDate&&l.endDate>=leave.startDate)]);
 const read=async()=>{const id=++request.current;setLoading(true);setError('');setSnapshot(null);
  try{if(rangeError)throw Error(rangeError);await db.loadStatisticsRanges('radiographer',[{startDate:leave.startDate,endDate:leave.endDate}],true);const settings=await db.refreshSettings();if(settings.error)throw Error(settings.error.message);if(id!==request.current)return;
   const current=db.getLeaves().find(l=>l.id===leave.id);if(!current||current.status!==LeaveStatus.PENDING)throw Error('此申請已處理或不存在，請選擇其他申請。');
   const users=structuredClone(db.getUsers()),shifts=structuredClone(db.getShifts(leave.startDate,leave.endDate)),working:Record<string,boolean>={};for(const d of dates)for(const u of users)working[JSON.stringify([u.id,d])]=db.getUserStatusOnDate(u.id,d)==='WORK';
   setSnapshot({leave:structuredClone(current),users,shifts,working,token:token(),checkedAt:new Date().toISOString(),stats:structuredClone(Object.fromEntries(dates.map(d=>[d,db.getDailyStats(d)]))),stations:[...(db.settings.stationDisplayOrder?.length?db.settings.stationDisplayOrder:db.settings.stations)||[]],leaves:structuredClone(db.getLeaves().filter(l=>l.startDate<=leave.endDate&&l.endDate>=leave.startDate))});
  }catch(e){if(id===request.current)setError(e instanceof Error?e.message:'人力讀取失敗，請重試。');}finally{if(id===request.current)setLoading(false);}
 };
 useEffect(()=>{dialog.current?.showModal();return()=>dialog.current?.close();},[]);
 useEffect(()=>{setDate(leave.startDate);void read();return()=>{request.current++;};},[leave.id,leave.startDate,leave.endDate]);
 // Parent revision makes changes from other editors visible, without rebasing the reviewed snapshot.
 void revision;
 const stale=!!snapshot&&(snapshot.leave.id!==leave.id||snapshot.token!==token());
 const stations=snapshot?.stations||db.settings.stations;
 const preview=snapshot?previewDay(snapshot.leave,date,snapshot.users,snapshot.shifts,(id,d)=>snapshot.working[JSON.stringify([id,d])]===true,[...(stations||[]),SPECIAL_ROLES.OPENING,SPECIAL_ROLES.ASSIST,SPECIAL_ROLES.LATE,SPECIAL_ROLES.SCHEDULER]):null;
 const name=(id:string)=>snapshot?.users.find(u=>u.id===id)?.name||db.getUsers().find(u=>u.id===id)?.name||id;
 const confirm=async()=>{if(!snapshot||loading||stale||saving)return;setSaving(true);setError('');try{
   await db.loadStatisticsRanges('radiographer',[{startDate:leave.startDate,endDate:leave.endDate}],true);
   if(snapshot.token!==token()){setError('班表或申請已更新，請更新預覽後再核准。');return;}
   const approved=await onApprove(snapshot);if(!approved)setError("核准未完成，請核對提示並更新預覽後重試。");
  }catch(e){setError(e instanceof Error?e.message:'核准失敗，請重試。');}finally{setSaving(false);}};
 const requestBadge=(type:LeaveType)=>type===LeaveType.CANCEL_LEAVE?'bg-emerald-50 text-emerald-700 border-emerald-200':'bg-blue-50 text-blue-700 border-blue-200';
 const staffChip=(u:User,station:string,index:number)=>{
   const shift=(index?preview!.afterShifts:snapshot!.shifts).find(s=>s.userId===u.id&&s.date===date);
   const concurrent=!!shift&&shift.station!==station&&(shift.specialRoles||[]).includes('兼'+station);
   const learning=!!shift&&(!!shift.learningStation||isUserLearningStationOnDate(u,shift.station,date));
   return <span key={u.id} className={`inline-flex min-w-[84px] items-center justify-center gap-1 rounded-md border px-2.5 py-1.5 text-center font-bold whitespace-nowrap shadow-sm ${getStationChipStyle(station)} ${u.id===leave.userId?'ring-2 ring-amber-400 ring-offset-1':''}`}>
     {u.name}{concurrent&&<small className="text-[10px] opacity-70">兼</small>}{learning&&<small className="rounded bg-white/70 px-1 text-[10px]">學習</small>}
   </span>;
 };
 return (
  <dialog ref={dialog} onCancel={e=>{if(saving)e.preventDefault();else onClose();}} aria-labelledby="leave-manpower-title" className="m-auto w-[98vw] max-w-6xl max-h-[94vh] overflow-hidden rounded-2xl border border-slate-200 p-0 shadow-2xl backdrop:bg-slate-900/40 backdrop:backdrop-blur-sm">
   <div className="flex max-h-[94vh] flex-col bg-slate-50 text-slate-800">
    <header className="flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-4 sm:px-5">
     <div className="flex items-center gap-3 min-w-0">
      <div className="hidden sm:flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-teal-100 bg-teal-50 text-teal-600"><LayoutGrid size={23}/></div>
      <div className="min-w-0"><h2 id="leave-manpower-title" className="text-lg font-extrabold tracking-tight">核假與當日人力</h2>
       <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500"><strong className="text-sm text-slate-800">{name(leave.userId)}</strong><span className={`rounded-md border px-1.5 py-0.5 font-bold ${requestBadge(leave.type)}`}>{leave.type}</span><span>{leave.startDate} ～ {leave.endDate}</span></div>
      </div>
     </div>
     <button type="button" disabled={saving} onClick={onClose} className="flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-500 transition hover:bg-slate-50 disabled:opacity-40"><X size={15}/>關閉</button>
    </header>
    <div className="flex min-h-0 flex-1 flex-col md:flex-row">
     <aside className="shrink-0 border-b border-slate-200 bg-white p-3 md:w-52 md:overflow-auto md:border-b-0 md:border-r">
      <div className="flex items-center justify-between"><label className="text-xs font-bold text-slate-500" htmlFor="leave-review-person">待核預假／銷假</label><span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-500">{queue.length} 筆</span></div>
      <select id="leave-review-person" className="mt-2 w-full rounded-lg border border-slate-200 bg-white p-2 text-sm outline-none focus:border-teal-400 md:sr-only" value={leave.id} disabled={saving} onChange={e=>onSelect(e.target.value)}>
       {!queue.some(l=>l.id===leave.id)&&<option value={leave.id}>此申請已不在待核清單</option>}
       {queue.map(l=><option key={l.id} value={l.id}>{name(l.userId)}・{l.type}・{l.startDate}</option>)}
      </select>
      <div className="mt-3 hidden flex-col gap-2 md:flex">{queue.map(l=><button aria-pressed={l.id===leave.id} disabled={saving} type="button" key={l.id} onClick={()=>onSelect(l.id)} className={`rounded-xl border p-3 text-left transition disabled:opacity-40 ${l.id===leave.id?'border-teal-400 bg-teal-50/50 shadow-sm ring-1 ring-teal-100':'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'}`}>
       <div className="flex items-center justify-between gap-1"><strong className="text-sm">{name(l.userId)}</strong><span className={`rounded border px-1 py-0.5 text-[10px] font-bold ${requestBadge(l.type)}`}>{l.type}</span></div>
       <p className="mt-1.5 text-[11px] text-slate-500">{l.startDate}</p>{l.preLeavePriority&&<p className="mt-1.5 text-[10px] font-bold text-blue-600">優先休 {l.preLeavePriority}</p>}
      </button>)}</div>
     </aside>
     <main className="min-w-0 flex-1 space-y-4 overflow-auto p-3 sm:p-5">
      {loading&&<p role="status" className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-500"><RefreshCw size={16} className="animate-spin"/>正在核對當日班表與需求…</p>}
      {error&&<p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {stale&&!loading&&<p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">資料已變動，請更新預覽後再核准。</p>}
      {snapshot&&snapshot.leave.id===leave.id&&preview&&<>
       <div className="flex flex-wrap items-center gap-2">{dates.map(d=>{const p=previewDay(snapshot.leave,d,snapshot.users,snapshot.shifts,(id,x)=>snapshot.working[JSON.stringify([id,x])]===true,[]);return <button type="button" aria-pressed={date===d} key={d} onClick={()=>setDate(d)} className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-bold transition ${date===d?'border-teal-300 bg-teal-50 text-teal-800 shadow-sm':'border-slate-200 bg-white text-slate-500 hover:border-slate-300'}`}><CalendarDays size={14}/>{d}<span className="text-[10px] opacity-70">{p.before.length} → {p.after.length} 人</span></button>;})}</div>
       <div className="grid gap-3 sm:grid-cols-3">
        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"><div className="flex items-center gap-1.5 text-xs font-bold text-slate-500"><Users size={14}/>出勤總數</div><strong className="mt-2 flex items-center gap-2 text-2xl font-extrabold tabular-nums"><span className="sr-only">出勤總數：</span>{preview.before.length}<span className="sr-only"> → </span><ArrowRight size={18} className="text-slate-300"/><span className="text-teal-700">{preview.after.length}</span><span className="text-xs font-medium text-slate-400"> 人</span></strong><p className="mt-2 text-[10px] leading-relaxed text-slate-400">含學習、行政及未分配；兼任只計一人。不是檢查可用人力。</p></section>
        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"><p className="text-xs font-bold text-slate-500">核准後未分配</p><p className="mt-3 text-sm font-bold text-slate-700">{preview.unassigned.map(u=>u.name).join('、')||'—'}</p><p className="mt-2 text-[10px] text-slate-400">尚未計入檢查崗位供給</p></section>
        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"><p className="text-xs font-bold text-slate-500">核准後學習人員</p><div className="mt-3 flex flex-wrap gap-1">{preview.learning.length?preview.learning.map(u=><span key={u.id} className="rounded border border-amber-200 bg-amber-50 px-2 py-1 text-xs font-bold text-amber-800">{u.name}</span>):<span className="text-sm text-slate-400">—</span>}</div></section>
       </div>
       {snapshot.leave.type===LeaveType.CANCEL_LEAVE&&<p className="rounded-lg border border-sky-100 bg-sky-50 px-3 py-2 text-xs text-sky-700">銷假回補依現有規則保留已排崗位，休假者回補為未分配，不會自動補到檢查崗位。</p>}
       <div className="grid gap-3 sm:grid-cols-2">{(['beitou','dazhi'] as const).map(campus=>{const stats=snapshot.stats[date],known=stats&&Object.keys(stats).some(k=>k.startsWith(campus+'_')&&typeof (stats as any)[k]==='number');const before=calculateDailyLoadRate(date,campus,snapshot.shifts,preview.before,stats),after=calculateDailyLoadRate(date,campus,preview.afterShifts,preview.after,stats);return <section key={campus} className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className={`flex items-center justify-between border-b px-3 py-2 text-xs font-bold ${campus==='beitou'?'border-teal-100 bg-teal-50/70 text-teal-800':'border-violet-100 bg-violet-50/70 text-violet-800'}`}><span>{campus==='beitou'?'北投':'大直'}檢查負載</span><span className="text-[10px] font-medium opacity-60">核准後</span></div>
        <div className="p-3"><LeaveDailyDemand stats={stats} campus={campus} showUltrasound={canViewUltrasoundOrders(currentUser)}/>{known?<><p className={`inline-flex rounded-md border border-current/10 px-2 py-1 text-base font-extrabold ${after.color}`}>{after.rateStr}</p><p className="mt-2 text-xs text-slate-500">供給 {before.supply} → {after.supply} slot<span className="mx-2 text-slate-200">｜</span>核准後需求 {after.demand}</p></>:<p className="text-xs leading-relaxed text-slate-400">尚無需求資料，無法判定人力是否足夠。</p>}</div>
       </section>;})}</div>
       <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3"><h3 className="flex items-center gap-2 text-sm font-bold"><LayoutGrid size={16} className="text-teal-600"/>當日崗位</h3><span className="flex items-center gap-1 text-[10px] text-slate-400"><span className="h-2 w-2 rounded-full bg-amber-400"/>橘框為申請人</span></div>
        <table className="w-full table-fixed text-left text-sm"><thead><tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] text-slate-500"><th className="w-24 px-3 py-2.5 sm:w-28">崗位／任務</th><th className="px-3 py-2.5">目前</th><th className="px-3 py-2.5">核准後預覽</th></tr></thead>
         <tbody>{preview.positions.map(row=><tr key={row.station} className="border-b border-slate-100 last:border-b-0"><td className="px-2 py-2.5 align-top"><span className={`flex min-h-8 items-center justify-center rounded-md border px-1 py-1 text-center text-xs font-extrabold ${getStationChipStyle(row.station)}`}>{row.station}</span></td>{[row.before,row.after].map((people,index)=><td key={index} className={`px-2 py-2.5 align-top ${index?'bg-slate-50/40':''}`}><div className="flex flex-wrap gap-1.5">{people.length?people.map(u=>staffChip(u,row.station,index)):index&&row.before.length>0?<span className="rounded-md border border-dashed border-rose-300 bg-rose-50 px-2 py-1.5 text-xs font-bold text-rose-600">核准後空缺</span>:<span className="px-2 py-1.5 text-slate-300">—</span>}</div></td>)}</tr>)}</tbody>
        </table>
       </section>
       <div className="rounded-xl border border-slate-200 bg-white p-4"><h3 className="text-xs font-bold text-slate-500">同日請假與優先休</h3><div className="mt-2 flex flex-wrap gap-2">{sameDayLeaveRequests(date,snapshot.leaves).map(l=><div key={l.id} className={`flex flex-wrap items-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs ${l.id===leave.id?'border-teal-200 bg-teal-50/50':'border-slate-200 bg-white'}`}><strong>{name(l.userId)}</strong><span className={`rounded border px-1 py-0.5 text-[10px] ${requestBadge(l.type)}`}>{l.type}</span><span className="text-[10px] text-slate-400">{l.status}</span>{l.preLeavePriority&&<span className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-bold text-blue-700">優先休 {l.preLeavePriority}</span>}</div>)}</div></div>
       <details className="px-1 text-[11px] leading-relaxed text-slate-400"><summary className="cursor-pointer">資料與計算說明</summary><div className="mt-2 space-y-1"><p>讀取確認：{new Date(snapshot.checkedAt).toLocaleString('zh-TW',{timeZone:'Asia/Taipei',hour12:false})}</p><p>負載與崗位視角使用相同公式，依目前已登錄檢查量；未登錄／未同步不等於零。</p><p>崗位人名含學習與兼任，請同時核對標記；空缺只是預覽，尚未調整其他同仁。</p></div></details>
      </>}
     </main>
    </div>
    <footer className="flex items-center justify-between gap-3 border-t border-slate-200 bg-white px-4 py-3 sm:px-5"><button type="button" disabled={loading||saving} onClick={()=>void read()} className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-40"><RefreshCw size={14}/>更新預覽</button><p className="hidden text-[11px] text-slate-400 sm:block">僅預覽，不會自動移動崗位或補人。</p><button type="button" disabled={!snapshot||loading||saving||stale||!!error} onClick={()=>void confirm()} className="flex items-center gap-1.5 rounded-lg bg-teal-600 px-4 py-2 text-sm font-bold text-white shadow-sm shadow-teal-100 transition hover:bg-teal-700 disabled:opacity-40"><Check size={16}/>{saving?'核准中…':'確認核准'}</button></footer>
   </div>
  </dialog>
 );
}
