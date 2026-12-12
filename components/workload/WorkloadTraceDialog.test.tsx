// @vitest-environment happy-dom
import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import {it,expect,vi} from 'vitest';
import WorkloadTraceDialog,{type WorkloadTraceModel} from './WorkloadTraceDialog';
(globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;
const model:WorkloadTraceModel={name:'同仁',from:'2026-11-30',to:'2026-12-02',workDays:2,workedDaysSoFar:1,cutoff:'2026-11-30',includeEstimation:false,estimated:30,ready:true,readAt:'2026-12-12T04:00:00Z',singleDate:false,days:[{date:'2026-11-30',station:'US1',roles:[],included:true,throughCutoff:true,reason:'出勤規則判定上班'},{date:'2026-12-01',station:'OFF',roles:[],included:false,throughCutoff:false,reason:'出勤規則判定休假'}],teaching:[{date:'2026-11-30',student:'學員',field:'us',amount:1.5,source:'人工分配'},{date:'2026-11-30',student:'學員',field:'us',amount:.5,source:'自動分攤'}],teachingTotals:[{field:'usTeaching',amount:2}],units:[{field:'usTeaching',quantity:2,weight:1.5,units:3,source:'教學分配'}]};
it('shows cross-month days and lets the reader navigate without modifying data',async()=>{
 const host=document.createElement('div');document.body.append(host);const root=createRoot(host),tab=vi.fn(),close=vi.fn();
 await act(async()=>root.render(<WorkloadTraceDialog model={model} tab="days" onTab={tab} onClose={close} labels={{usTeaching:'US教學'}}/>));
 expect(host.textContent).toContain('2026-11-30 ～ 2026-12-02');expect(host.textContent).toContain('出勤規則判定休假');expect(host.textContent).toContain('上班 2 天');
 await act(async()=>Array.from(host.querySelectorAll('button')).find(b=>b.textContent==='教學量')!.click());expect(tab).toHaveBeenCalledWith('teaching');expect(host.querySelector('input')).toBeNull();
 await act(async()=>root.render(<WorkloadTraceDialog model={model} tab="teaching" onTab={tab} onClose={close} labels={{us:'US',usTeaching:'US教學'}}/>));expect(host.textContent).toContain('人工分配');expect(host.textContent).toContain('自動分攤');expect(host.textContent).toContain('US教學：2');
 await act(async()=>root.render(<WorkloadTraceDialog model={model} tab="units" onTab={tab} onClose={close} labels={{usTeaching:'US教學'}}/>));expect(host.textContent).toContain('總點值 3');expect(host.textContent).toContain('未計入');
 await act(async()=>root.unmount());host.remove();
});
it('does not present stale calculations as confirmed when source reads are incomplete',async()=>{
 const host=document.createElement('div'),root=createRoot(host);
 await act(async()=>root.render(<WorkloadTraceDialog model={{...model,ready:false}} tab="units" onTab={()=>{}} onClose={()=>{}} labels={{}}/>));expect(host.querySelector('[role=alert]')).not.toBeNull();expect(host.textContent).not.toContain('總點值 3');await act(async()=>root.unmount());
});
