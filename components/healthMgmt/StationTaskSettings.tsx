import React,{useEffect,useState} from 'react';
import {db} from '../../services/store';
import {DAZHI_STATION_TASKS,hmTaskStationKey} from '../../services/healthMgmtTasks';
function TaskGroup({campus,station}:{campus:string;station:string}){
 const [text,setText]=useState(()=>db.getHealthMgmtStationTasks(campus,station).filter(t=>t!=='專案').join('、'));
 const [saving,setSaving]=useState(false),[status,setStatus]=useState('');
 useEffect(()=>{setText(db.getHealthMgmtStationTasks(campus,station).filter(t=>t!=='專案').join('、'));setStatus('');},[campus,station]);
 const save=async()=>{setSaving(true);setStatus('');try{await db.updateHealthMgmtStationTasks(campus,station,text.split(/[、,，\n]+/));setStatus('已儲存');}catch(error){setStatus(error instanceof Error?error.message:'儲存失敗');}finally{setSaving(false);}};
 return <section className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2"><label className="block text-sm font-bold text-teal-800" htmlFor={`hm-tasks-${station}`}>{station} 任務</label><textarea id={`hm-tasks-${station}`} aria-label={`${station} 任務`} value={text} disabled={saving} onChange={e=>{setText(e.target.value);setStatus('尚未儲存');}} rows={3} className="w-full rounded-lg border border-slate-200 bg-white p-3 text-sm"/><div className="flex items-center gap-3"><button type="button" disabled={saving} onClick={()=>void save()} className="rounded-lg bg-teal-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">{saving?'儲存中…':`儲存 ${station} 任務`}</button><span role="status" className="text-xs text-slate-600">{status}</span></div></section>;
}
export default function StationTaskSettings({campus,stations}:{campus:string;stations:string[]}){
 const groups=[...new Set([...(campus==='大直'?Object.keys(DAZHI_STATION_TASKS):[]),...stations.map(s=>hmTaskStationKey(s,campus)).filter(s=>s&&s!=='假')])];
 return <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4"><h3 className="font-bold text-slate-800">{campus}健管業務任務管理（依崗位）</h3><p className="text-xs text-slate-500">任務用頓號、逗號或換行分隔，各區分別儲存。大直 H、HA 共用設定；專案為各崗位共用任務。修改清單不會更動已排班紀錄。</p><div className="grid gap-3 md:grid-cols-2">{groups.map(station=><TaskGroup key={`${campus}:${station}`} campus={campus} station={station}/>)}</div></section>;
}
