import React,{useEffect,useRef} from 'react';
import type {UnitTrace,TeachingTrace,WorkdayTrace} from '../../services/workloadTrace';
export type WorkloadTraceTab='days'|'teaching'|'units';
export interface WorkloadTraceModel {name:string;from:string;to:string;days:WorkdayTrace[];teaching:TeachingTrace[];units:UnitTrace[];teachingTotals:{field:string;amount:number}[];workDays:number;workedDaysSoFar:number;cutoff:string;includeEstimation:boolean;estimated:number;ready:boolean;readAt:string;singleDate:boolean;}
const num=(n:number)=>Number(n.toFixed(4)).toLocaleString('zh-TW',{maximumFractionDigits:4});
export default function WorkloadTraceDialog({model,tab,field,onTab,onClose,labels}:{model:WorkloadTraceModel;tab:WorkloadTraceTab;field?:string;onTab:(tab:WorkloadTraceTab)=>void;onClose:()=>void;labels:Record<string,string>}){
 const dialog=useRef<HTMLDialogElement>(null);
 useEffect(()=>{const element=dialog.current;element?.showModal();return()=>{element?.close();};},[]);
 const label=(key:string)=>labels[key]||key;
 const total=model.units.reduce((s,r)=>s+r.units,0)+(model.includeEstimation?model.estimated:0);
 const teaching=field?model.teaching.filter(r=>r.field===field):model.teaching;
 const throughCutoff=!model.includeEstimation&&!!model.cutoff;
 return <dialog ref={dialog} onCancel={onClose} aria-labelledby="workload-trace-title" className="m-auto w-[96vw] max-w-4xl max-h-[90vh] rounded-2xl p-0 shadow-2xl backdrop:bg-slate-900/40">
  <div className="flex flex-col max-h-[90vh] bg-white text-slate-800">
   <header className="p-4 border-b bg-teal-50 flex justify-between gap-3"><div><h2 id="workload-trace-title" className="font-bold text-lg">{model.name}・計算明細</h2><p className="text-xs mt-1">{model.from} ～ {model.to}｜{model.singleDate?'單日':'個人／預設週期'}</p>{model.readAt&&<p className="text-xs">資料讀取確認：{new Date(model.readAt).toLocaleString('zh-TW',{timeZone:'Asia/Taipei',hour12:false})}</p>}</div><button autoFocus type="button" onClick={onClose} className="self-start rounded border px-3 py-1 bg-white">關閉</button></header>
   <nav aria-label="計算明細分類" className="flex gap-2 px-4 py-3 border-b">{(['days','teaching','units'] as const).map(t=><button type="button" aria-pressed={tab===t} key={t} onClick={()=>onTab(t)} className={`rounded-lg px-3 py-2 text-sm ${tab===t?'bg-teal-700 text-white':'bg-slate-100'}`}>{({days:'上班天數',teaching:'教學量',units:'總點值'})[t]}</button>)}</nav>
   <div className="p-4 overflow-auto text-sm space-y-3">
   {!model.ready?<p role="alert" className="text-amber-800">統計資料讀取或更新中，完成後將顯示計算明細；若讀取失敗，請關閉視窗後重新核對。</p>:<>
    {tab==='days'&&<><p className="font-bold">上班 {model.workDays} 天{model.cutoff&&`｜截至 ${model.cutoff}：${model.workedDaysSoFar} 天`}</p><p className="text-xs text-slate-500">依目前班表出勤判定；包含系統輪班規則，不只計算畫面已填崗位。{throughCutoff?'日平均分母使用截至日期的工作天數。':'日平均分母使用完整週期工作天數。'}</p><table className="w-full text-left"><thead><tr><th>日期</th><th>崗位／任務</th><th>計入上班天數</th><th>判定</th></tr></thead><tbody>{model.days.map(d=><tr key={d.date} className={`border-t ${d.included?'':'text-slate-400'}`}><td className="py-2 whitespace-nowrap">{d.date}</td><td>{d.station||'未填崗位'}{d.roles.length>0&&`／${d.roles.join('、')}`}</td><td>{d.included?'1':'—'}{d.included&&model.cutoff&&!d.throughCutoff&&'（截至日後）'}</td><td>{d.reason}</td></tr>)}</tbody></table></>}
    {tab==='teaching'&&<><p className="font-bold">{field?`${label(field+'Teaching')}明細`:'教學分配明細'}</p><p className="text-xs text-slate-500">原始分配逐筆列出；US 等教學量先彙總再取整，MR 保留既有精度。醫令總數與部位數為不同欄位，請勿相加當作人次。</p><div className="flex flex-wrap gap-2">{model.teachingTotals.filter(t=>(!field||t.field===field+'Teaching')&&(t.amount!==0||!!field)).map(t=><span key={t.field} className="bg-orange-50 text-orange-800 rounded px-2 py-1">{label(t.field)}：{num(t.amount)}</span>)}</div>{teaching.length===0?<p>此範圍沒有分配明細；教學天數與教學數量不同，若僅有帶教日期，數量仍可能為零。</p>:<table className="w-full text-left"><thead><tr><th>日期</th><th>學員</th><th>項目</th><th>原始分配量</th><th>來源</th></tr></thead><tbody>{teaching.map((t,i)=><tr key={i} className="border-t"><td className="py-2 whitespace-nowrap">{t.date}</td><td>{t.student}</td><td>{label(t.field)}</td><td>{num(t.amount)}</td><td>{t.source}</td></tr>)}</tbody></table>}</>}
    {tab==='units'&&<><p className="font-bold text-teal-800">總點值 {Math.round(total)}（四捨五入前 {num(total)}）</p><p className="text-xs text-slate-500">與表格使用相同數量及權重。{!model.singleDate&&'影像校對依週期前移 5 天計算；其他項目依個人週期。'}</p><table className="w-full text-left"><thead><tr><th>項目</th><th>數量</th><th>權重</th><th>點值</th><th>來源</th></tr></thead><tbody>{model.units.filter(u=>u.quantity!==0||u.units!==0).map(u=><tr className="border-t" key={u.field}><td className="py-2">{label(u.field)}</td><td>{num(u.quantity)}</td><td>{num(u.weight)}</td><td className="font-bold">{num(u.units)}</td><td className="text-xs">{u.source}</td></tr>)}</tbody></table><p className="bg-emerald-50 rounded p-3">預估量：{num(model.estimated)} 點（{model.includeEstimation?'已計入':'未計入'}總點值；依未來已排工作日，每日 30 點）</p></>}
   </>}
   </div>
  </div>
 </dialog>;
}
