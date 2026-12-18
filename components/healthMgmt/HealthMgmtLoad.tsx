import StatisticsDataStatus from '../shared/StatisticsDataStatus';
import {statisticsDataState} from '../../services/statisticsDataState';
import type {StatisticsSyncAttempt} from '../../services/statisticsSyncStatus';
import {db} from "../../services/store";
import {formatHealthMgmtSlotLineSummary,healthMgmtPendingQuestion} from '../../services/healthMgmtLoadLineSummary';
import HealthMgmtSlotLineReport from './HealthMgmtSlotLineReport';
import React,{useEffect,useState} from 'react';
import {createPortal} from 'react-dom';
import type {HealthMgmtShift,HealthMgmtStaff} from '../../types';
import {fetchHealthMgmtLoad} from '../../services/healthMgmtLoadData';
import {calculateHealthMgmtCapacity,calculateHealthMgmtLoad,isHealthMgmtSnapshotReady,type HMHSupportShift,type HMLoadSnapshot,type HMLoadSyncDay,type HealthMgmtCampus} from '../../services/healthMgmtLoad';
import {HM_LOAD_RULES,HM_LOAD_ALGORITHM} from '../../services/healthMgmtLoadRules.mjs';
const number=(n:number|null)=>n===null?'—':Number.isInteger(n)?String(n):n.toFixed(1);
const style=(status:string)=>status==='紅區'||status==='無可用人力'?'bg-red-50 text-red-700':status==='綠區'?'bg-emerald-50 text-emerald-800':'bg-amber-50 text-amber-800';
export default function HealthMgmtLoad({dates,location,shifts,staff,authUserId,cards=false,supportShifts=[],supportReady=true}:{dates:string[];location:string;shifts:HealthMgmtShift[];staff:HealthMgmtStaff[];authUserId?:string;cards?:boolean;supportShifts?:HMHSupportShift[];supportReady?:boolean}){
 const [rows,setRows]=useState<HMLoadSnapshot[]>([]),[days,setDays]=useState<HMLoadSyncDay[]>([]),[error,setError]=useState(''),[loading,setLoading]=useState(false),[refresh,setRefresh]=useState(0);
 const [syncStatus,setSyncStatus]=useState<StatisticsSyncAttempt[]>([]),[syncNotice,setSyncNotice]=useState('');
 const [selected,setSelected]=useState<{date:string;location:HealthMgmtCampus}|null>(null);
 const [detailSnapshot,setDetailSnapshot]=useState<HMLoadSnapshot|null>(null),[detailError,setDetailError]=useState(''),[detailLoading,setDetailLoading]=useState(false),[detailRetry,setDetailRetry]=useState(0);
 const selectedSummary=selected?rows.find(r=>r.exam_date===selected.date&&r.location===selected.location):undefined;
 useEffect(()=>{
  setDetailSnapshot(null);setDetailError('');if(!selected||!selectedSummary)return;
  const controller=new AbortController();const epoch=db.getPageReadEpoch();setDetailLoading(true);
  fetchHealthMgmtLoad(selected.date,selected.date,authUserId,controller.signal,selected.location).then(data=>{
   if(controller.signal.aborted||epoch!==db.getPageReadEpoch())return;
   const snapshot=data.rows.find(r=>r.location===selected.location);
   if(!snapshot||!isHealthMgmtSnapshotReady(snapshot,data.days.find(day=>day.exam_date===selected.date&&day.algorithm===snapshot.algorithm))||snapshot.synced_at!==selectedSummary.synced_at||snapshot.algorithm!==selectedSummary.algorithm)throw new Error('同步資料已更新，請重新讀取摘要後再查看明細。');
   setDetailSnapshot(snapshot);
  }).catch(e=>{if(!controller.signal.aborted&&epoch===db.getPageReadEpoch())setDetailError(e.message||'明細讀取失敗');}).finally(()=>{if(!controller.signal.aborted)setDetailLoading(false);});
  return()=>controller.abort();
 },[selected?.date,selected?.location,selectedSummary,authUserId,detailRetry]);
 const from=dates[0]||'',to=dates.at(-1)||'';
 useEffect(()=>{
  if(!from||!to)return;const controller=new AbortController();let pending:Promise<void>|null=null,pendingEpoch=-1;
  const load=()=>{
   const epoch=db.getPageReadEpoch();if(pending&&pendingEpoch===epoch)return pending;pendingEpoch=epoch;
   setLoading(true);setError('');setRows([]);setDays([]);setSyncStatus([]);setSyncNotice('');
   pending=fetchHealthMgmtLoad(from,to,authUserId,controller.signal).then(data=>{if(!controller.signal.aborted&&epoch===db.getPageReadEpoch()){setRows(data.rows);setDays(data.days);setSyncStatus(data.syncStatus);setSyncNotice(data.syncStatusNotice);}})
    .catch(error=>{if(!controller.signal.aborted&&epoch===db.getPageReadEpoch()){setError(error.message||'健管負載讀取失敗');throw error;}})
    .finally(()=>{if(pendingEpoch===epoch)pending=null;if(!controller.signal.aborted&&epoch===db.getPageReadEpoch())setLoading(false);});return pending;
  };
  void load().catch(()=>{});const unregister=db.registerPageRefresher(load);
  return()=>{controller.abort();unregister();};
 },[from,to,authUserId,refresh]);

 const campuses:HealthMgmtCampus[]=location==='全部'?['北投','大直']:location==='北投'||location==='大直'?[location]:[];
 const value=(date:string,campus:HealthMgmtCampus)=>{
  const snapshot=rows.find(r=>r.exam_date===date&&r.location===campus&&r.algorithm===HM_LOAD_ALGORITHM);
  const synced=!loading&&!error&&isHealthMgmtSnapshotReady(snapshot,days.find(d=>d.exam_date===date&&d.algorithm===HM_LOAD_ALGORITHM));
  const capacity=calculateHealthMgmtCapacity(date,campus,shifts,staff,supportShifts);
  if(!supportReady)capacity.excluded.push({id:'support-not-ready',name:'H 支援',reason:'H 支援名單未就緒，請重新整理頁面確認'});
  const state=statisticsDataState({date,ready:synced,zero:snapshot?.source_count===0,syncedAt:days.find(d=>d.exam_date===date)?.synced_at,attempt:syncStatus.find(s=>s.exam_date===date)});
  return {snapshot,synced,state,...calculateHealthMgmtLoad(snapshot,synced,capacity)};
 };
 const detail=selected?value(selected.date,selected.location):null;
 const pendingText=(r:ReturnType<typeof value>)=>r.state.kind==='failed'?'同步失敗':r.state.kind==='running'?'同步中／未完成':'未同步';
 const rateText=(r:ReturnType<typeof value>)=>`${!r.synced?pendingText(r):r.rate===null?r.status:`${r.rate.toFixed(1)}%${r.unresolved||r.unknownCapacity?'（待確認）':''}`}${r.synced&&r.state.warning?'（上次資料）':''}`;
 const statusDays=dates.map(date=>({date,ready:campuses.length>0&&campuses.every(c=>isHealthMgmtSnapshotReady(rows.find(r=>r.exam_date===date&&r.location===c&&r.algorithm===HM_LOAD_ALGORITHM),days.find(d=>d.exam_date===date&&d.algorithm===HM_LOAD_ALGORITHM))),zero:campuses.every(c=>rows.find(r=>r.exam_date===date&&r.location===c)?.source_count===0),syncedAt:days.find(d=>d.exam_date===date)?.synced_at,attempt:syncStatus.find(s=>s.exam_date===date)}));
 const statusPanel=<StatisticsDataStatus onRetry={()=>setRefresh(n=>n+1)} days={statusDays} loading={loading} error={error} notice={syncNotice}/>;
 const modal=selected&&detail&&typeof document!=='undefined'?createPortal(<div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-3" onClick={()=>setSelected(null)}><section role="dialog" aria-modal="true" aria-label="健管負載計算明細" className="max-w-3xl w-full max-h-[90vh] overflow-auto rounded-2xl bg-white shadow-xl p-5 space-y-4" onClick={e=>e.stopPropagation()}>
  <div className="sticky top-0 bg-white flex justify-between items-center py-2"><h3 className="font-bold text-lg">{selected.location}・{selected.date} 健管負載</h3><button type="button" className="border rounded px-3 py-1" onClick={()=>setSelected(null)}>關閉</button></div>
  <p className="text-sm text-amber-800">{detail.state.label}</p><p className={`p-3 rounded-lg font-bold ${style(detail.status)}`}>S／T {rateText(detail)}｜S {number(detail.demand)} slot｜T {detail.supplySlots} slot（{detail.staffCount} 人）</p>
  <p className="text-sm text-slate-600">1 slot＝10 分鐘；每人 T＝30 slot。計入 H／HA 及已對應的 H 支援，行政、場控、主控排除，輔控計入。依已安排的有效醫令估算，不代表實際完成或等候時間。</p>
  {(detail.unresolved||detail.unknownCapacity)&&<p className="bg-amber-50 text-amber-900 p-3 rounded text-sm">存在待確認資料，目前需求可能低估或人力未完整分配，請先核對明細，再判斷人力是否充足。</p>}
  {!detail.synced&&<p className="text-amber-800">{loading?'正在讀取':error||'此日尚未同步，不能視為零檢查量。'}</p>}
  {detail.synced&&<><p className="text-sm">已辨識服務客戶 {detail.snapshot?.customer_count||0} 位｜需求 {number((detail.demand||0)*10)} 分鐘｜{detail.remainingSlots!==null&&detail.remainingSlots<0?'缺口':'餘裕'} {number(Math.abs(detail.remainingSlots||0))} slot｜依目前已辨識需求至少再需 {detail.additionalStaff} 人</p>
  <table className="w-full text-sm text-left"><thead><tr><th className="py-2">服務分類</th><th>客戶／組數</th><th>每組 slot</th><th>需求 slot</th></tr></thead><tbody>{HM_LOAD_RULES.map(rule=><tr key={rule.key} className="border-t"><td className="py-2">{rule.label}</td><td>{detail.snapshot?.counts[rule.key]||0}</td><td>{rule.slots}</td><td>{number((detail.snapshot?.counts[rule.key]||0)*rule.slots)}</td></tr>)}</tbody></table>
  <p className="text-xs text-slate-500">同一客戶／日期／院區每類最多計一次；檢備多項合計 2 slot，基礎 A 多項合計 1.5 slot。基礎 B 各項分開計，抹片不同醫令變體仍合併一次。</p>
  <details open={Boolean(detail.snapshot?.unmapped_count)}><summary className="font-semibold cursor-pointer">醫令對照／待確認（{detail.snapshot?.unmapped_count||0} 筆）</summary><div className="overflow-x-auto">{detailLoading&&<p>醫令明細讀取中…</p>}{detailError&&<p className="text-red-700">{detailError} <button type="button" className="underline" onClick={()=>setDetailRetry(n=>n+1)}>重試明細</button></p>}<table className="text-sm w-full text-left mt-2"><thead><tr><th>醫令名稱</th><th>資源類別</th><th>原始筆數</th><th>分類</th></tr></thead><tbody>{detailSnapshot?.items.map((item,i)=><tr key={i} className={`border-t ${item.kind==='unmapped'?'text-amber-800':''}`}><td className="py-2">{item.name}</td><td>{item.category}</td><td>{item.order_count}</td><td>{item.kind==='report'?'報告用醫令・不計 Slot':item.kind==='unmapped'?`待確認・未計 slot：${healthMgmtPendingQuestion(item.name)}`:HM_LOAD_RULES.find(rule=>rule.key===item.key)?.label}</td></tr>)}</tbody></table></div><p className="text-xs mt-2">缺少客戶／預約識別 {detail.snapshot?.missing_identity_count||0} 筆未計入；以預約代替客戶去重 {detail.snapshot?.fallback_identity_count||0} 筆需核對。</p></details>
  <p className="text-xs text-slate-500">最近成功確認：{new Date(detail.state.checkedAt||days.find(d=>d.exam_date===selected.date)!.synced_at).toLocaleString('zh-TW',{timeZone:'Asia/Taipei'})}</p></>}
  {!cards&&<HealthMgmtSlotLineReport text={formatHealthMgmtSlotLineSummary(selected.date,[{location:selected.location,synced:detail.synced,snapshot:detailSnapshot||undefined,capacity:detail}])+(detail.state.warning?`\n同步註記：${detail.state.label}；數值依上次成功資料。`:'')} ready={detail.synced&&Boolean(detailSnapshot)&&!detailLoading&&!detailError}/>}
  <details><summary className="font-semibold cursor-pointer">可用人力與排除原因</summary><p className="text-sm mt-2">計入：{detail.included.map(s=>`${s.name}（${s.station}）`).join('、')||'無'}</p>{detail.excluded.map(s=><p className="text-sm text-amber-800" key={s.id}>{s.name}：{s.reason}</p>)}<p className="text-xs text-slate-500 mt-2">同人同院區不重複計算；跨院區或未指定院區暫不分配。H 支援以姓名／別名對應健管人員後合併去重；未對應或同名不明者列待確認，不自動增加 T。</p></details>
  <details><summary className="cursor-pointer text-sm">檢查醫令分類規則</summary>{HM_LOAD_RULES.map(rule=><p key={rule.key} className="text-xs mt-2"><strong>{rule.label}（{rule.slots} slot）</strong>：{rule.names.join('、')}</p>)}</details>
  <button type="button" className="text-sky-800 underline text-sm" onClick={()=>setRefresh(n=>n+1)}>重新讀取同步資料</button>
 </section></div>,document.body):null;
 if(cards)return <>{statusPanel}<div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-3">{campuses.map(campus=>{const r=value(from,campus);return <button type="button" key={campus} onClick={()=>setSelected({date:from,location:campus})} className="overflow-hidden rounded-xl border border-slate-200 bg-white text-left shadow-sm hover:border-slate-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-600">
  <div className={`flex items-center justify-between border-b px-3 py-2 text-xs font-bold ${campus==='北投'?'border-teal-100 bg-teal-50 text-teal-800':'border-violet-100 bg-violet-50 text-violet-800'}`}><span>{campus} H／HA 負載</span><span className="text-[10px] font-medium opacity-70">檢查需求／可用人力</span></div>
  <div className="p-3"><span className={`inline-flex rounded-md px-2 py-1 text-lg font-extrabold ${style(r.status)}`}>{loading?'讀取中…':error?'讀取失敗':rateText(r)}</span><div className="mt-3 grid grid-cols-2 divide-x divide-slate-100"><div><p className="text-[10px] font-bold text-slate-400">需求 S</p><p className="mt-1 text-sm font-bold text-slate-700">{number(r.demand)} <span className="text-[10px] font-normal text-slate-400">slot</span></p></div><div className="pl-3"><p className="text-[10px] font-bold text-slate-400">人力 T・{r.staffCount} 人</p><p className="mt-1 text-sm font-bold text-slate-700">{r.supplySlots} <span className="text-[10px] font-normal text-slate-400">slot</span></p></div></div><p className="mt-3 border-t border-slate-100 pt-2 text-[10px] text-slate-400">點此查看檢查分類、人力與待確認醫令</p></div>
 </button>;})}</div>{modal}</>;
 return <><tr><td colSpan={dates.length+1} className="p-1"><details className="rounded-lg border border-slate-200 bg-slate-50"><summary className="cursor-pointer px-3 py-1.5 text-xs font-bold text-slate-600">統計期間／資料同步狀態{loading?"・讀取中":error?"・讀取失敗":"（點選展開）"}</summary><div className="p-2 pt-0">{statusPanel}</div></details></td></tr>{campuses.flatMap(campus=>['需求 S','人力 T','負載 S／T'].map((label,index)=><tr key={campus+label} className="border-b"><th className={`sticky left-0 z-30 text-xs p-2 text-left whitespace-nowrap ${campus==='北投'?'bg-teal-50 text-teal-900':'bg-violet-50 text-violet-900'}`}>{campus}・{label}{index===0&&<span className="block text-[10px] font-normal">點數值看統計明細</span>}</th>{dates.map(date=>{const r=value(date,campus);return <td className="p-1 text-center border-r" key={date}><button type="button" title={r.state.label} aria-label={`${campus} ${date} ${label}明細`} onClick={()=>setSelected({date,location:campus})} className={`rounded px-1 py-1 text-[10px] font-bold whitespace-nowrap ${index===2?style(r.status):'text-cyan-900'}`}>{index===1?`${r.supplySlots} (${r.staffCount}人)${!supportReady?'・待確認':''}`:loading?'讀取中':error?'讀取失敗':!r.synced?pendingText(r):index===0?number(r.demand):rateText(r)}</button></td>;})}</tr>))}
  {error&&<tr><td colSpan={dates.length+1} className="text-xs p-2 text-amber-800">{error} <button type="button" className="underline font-bold ml-2" onClick={()=>setRefresh(n=>n+1)}>重新讀取</button>{error.includes('登入')&&<button type="button" className="underline font-bold ml-3" onClick={()=>window.location.reload()}>重新登入</button>}</td></tr>}
  {rows.some(r=>r.location==='未辨識'&&r.source_count>0)&&<tr><td colSpan={dates.length+1} className="text-xs p-2 text-amber-800">有檢查醫令未辨識院區，未併入任一院區需求，請管理者核對同步稽核。</td></tr>}{modal}</>;
}
