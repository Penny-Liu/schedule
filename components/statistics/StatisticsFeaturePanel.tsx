import React,{lazy,Suspense,useMemo,useState} from 'react';
import type {User} from '../../types';
type Feature='workload'|'duration'|'physician'|'equipment';
type Module={default:React.ComponentType<{currentUser:User}>};
const features:Record<Feature,{label:string;load:()=>Promise<Module>}>= {
 workload:{label:'工作量統計',load:()=>import('../../pages/RadiographerWorkloadPage')},
 duration:{label:'檢查耗時',load:()=>import('../dashboard/ExamDurationAnalysis')},
 physician:{label:'醫師工作量分析',load:()=>import('../dashboard/PhysicianWorkloadAnalysis')},
 equipment:{label:'設備分析',load:()=>import('../dashboard/EquipmentDemandAnalysis')},
};
class FeatureBoundary extends React.Component<{label:string;onRetry:()=>void;children:React.ReactNode},{failed:boolean}>{
 state={failed:false};
 static getDerivedStateFromError(){return {failed:true};}
 render(){return this.state.failed?<div role="alert" className="m-4 rounded-xl border border-amber-200 bg-amber-50 p-5 text-amber-900"><p className="font-semibold">無法開啟{this.props.label}</p><p className="text-sm mt-2">請重試此功能；若剛更新版本或連線中斷，可重新整理 App。</p><div className="mt-3 flex gap-3"><button type="button" className="rounded border px-3 py-2" onClick={this.props.onRetry}>重試此功能</button><button type="button" className="underline" onClick={()=>window.location.reload()}>重新整理 App</button></div></div>:this.props.children;}
}
export default function StatisticsFeaturePanel({feature,currentUser}:{feature:Feature;currentUser:User}){
 const [attempt,setAttempt]=useState(0);
 const Panel=useMemo(()=>lazy(features[feature].load),[feature,attempt]);
 return <FeatureBoundary key={`${feature}:${attempt}`} label={features[feature].label} onRetry={()=>setAttempt(value=>value+1)}><Suspense fallback={<div role="status" aria-live="polite" className="p-8 text-center text-slate-500">正在載入{features[feature].label}…</div>}><Panel currentUser={currentUser}/></Suspense></FeatureBoundary>;
}
