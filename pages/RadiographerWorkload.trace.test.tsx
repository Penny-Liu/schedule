// @vitest-environment happy-dom
import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import {it,expect,vi} from 'vitest';
import {db} from '../services/store';
import {UserRole,type User,type Shift} from '../types';
import RadiographerWorkloadPage from './RadiographerWorkloadPage';
import {fetchTeachingAllocationsByRange} from '../services/radiographerTeachingAllocations';
const captured=vi.hoisted(()=>({model:null as any}));
vi.mock('../components/workload/WorkloadTraceDialog',()=>({default:(props:any)=>{captured.model=props.model;return null;}}));
vi.mock('../hooks/useRadiographerGradeLabels',()=>({useRadiographerGradeLabels:()=>({})}));
vi.mock('../services/supabaseAuth',async original=>({...await original<any>(),hasProtectedEditorSession:async()=>false}));
vi.mock('../services/radiographerTeachingAllocations',async original=>({...await original<any>(),fetchTeachingAllocationsByRange:vi.fn()}));
(globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;
it('traces the actual page calculations across a month boundary, including manual credit and automatic remainder',async()=>{
 vi.useFakeTimers();vi.setSystemTime(new Date(2026,11,1,12));
 const store=db as any,old={workloads:store.workloads,settings:store.settings,user:store.currentUser,page:store.activeDataPage,realtime:store.realtime};
 const people=[{id:'teacher1',name:'老師甲',capabilities:['US1']},{id:'teacher2',name:'老師乙',capabilities:['US2']},{id:'student',name:'學員',learningCapabilities:['US1'],capabilities:[]}].map(p=>({...p,role:UserRole.RADIOGRAPHER_STAFF,isRadiographer:true,isActive:true,hireDate:'2026-11-30'})) as User[];
 const shifts=people.map((p,i)=>({id:p.id,userId:p.id,date:'2026-11-30',station:i===1?'US2':'US1',specialRoles:[]})) as Shift[];
 vi.spyOn(db,'getUsers').mockReturnValue(people);vi.spyOn(db,'getCycles').mockReturnValue([{id:'cycle',name:'2026/12',startDate:'2026-11-30',endDate:'2026-12-02'}]);vi.spyOn(db,'getShifts').mockReturnValue(shifts);vi.spyOn(db,'getCloudScheduleEntries').mockReturnValue([]);
 vi.spyOn(db,'getUserStatusOnDate').mockImplementation((_id,date)=>date==='2026-11-30'?'WORK':'OFF');vi.spyOn(db,'loadDataForMonth').mockResolvedValue(undefined as any);vi.spyOn(db,'loadStatisticsRanges').mockResolvedValue(undefined);vi.spyOn(db,'fetchDailyWorkloadsByRange').mockResolvedValue([{id:'daily',date:'2026-11-30',radiographerName:'學員',us:4}] as any);
 vi.mocked(fetchTeachingAllocationsByRange).mockResolvedValue([{date:'2026-11-30',studentUserId:'student',teacherUserId:'teacher2',workloadField:'us',amount:1}]);
 store.currentUser={id:'admin',name:'管理員',role:UserRole.SYSTEM_ADMIN,permissions:[]};store.activeDataPage='statistics';
 store.workloads=[];store.settings={...old.settings,radiographerWorkloadWeights:{us:1,usTeaching:1}};
 const host=document.createElement('div');document.body.append(host);const root=createRoot(host);
 try{
 await act(async()=>{root.render(<RadiographerWorkloadPage currentUser={{id:'admin',name:'管理員',role:UserRole.SYSTEM_ADMIN,permissions:[]} as User}/>);});
 for(let i=0;i<4;i++)await act(async()=>{await Promise.resolve();});
 const open=async(name:string)=>{const row=Array.from(host.querySelectorAll('tr')).find(row=>row.textContent?.includes(name));expect(row).toBeDefined();const button=Array.from(row!.querySelectorAll('button')).find(b=>b.textContent==='計算來源');expect(button).toBeDefined();await act(async()=>button!.click());return captured.model;};
 let model=await open('老師甲');expect(model.ready).toBe(true);expect(model.workDays).toBe(1);expect(model.days.map((d:any)=>[d.date,d.included])).toEqual([['2026-11-30',true],['2026-12-01',false],['2026-12-02',false]]);
 expect(model.teaching).toEqual([{date:'2026-11-30',student:'學員',field:'us',amount:3,source:'自動分攤'}]);expect(model.teachingTotals.find((t:any)=>t.field==='usTeaching').amount).toBe(3);expect(model.units.reduce((sum:number,u:any)=>sum+u.units,0)).toBe(3);
 model=await open('老師乙');expect(model.teaching).toEqual([{date:'2026-11-30',student:'學員',field:'us',amount:1,source:'人工分配'}]);expect(model.teachingTotals.find((t:any)=>t.field==='usTeaching').amount).toBe(1);
 // Another editor's teaching change is invalidated immediately and caught up automatically.
 store.currentUser={id:'admin',name:'管理員',role:UserRole.SYSTEM_ADMIN,permissions:[]};store.activeDataPage='statistics';store.foreground=true;store.online=true;store.realtime={isConnected:true,stop:async()=>{}};
 vi.spyOn(store,'initializeAuthData').mockResolvedValue(undefined);vi.spyOn(store,'applyAccessRefresh').mockReturnValue('unchanged');vi.spyOn(store,'initializeDataForUser').mockResolvedValue(undefined);
 vi.mocked(fetchTeachingAllocationsByRange).mockResolvedValue([{date:'2026-11-30',studentUserId:'student',teacherUserId:'teacher2',workloadField:'us',amount:2}]);
 await act(async()=>{store.receivePageChange('statistics_source_notifications',{eventType:'UPDATE',new:{source:'teaching',version:'other-editor-v2'},old:{}});});expect(captured.model.ready).toBe(false);
 await act(async()=>{await vi.advanceTimersByTimeAsync(801);});expect(captured.model.ready).toBe(true);expect(captured.model.teachingTotals.find((t:any)=>t.field==='usTeaching').amount).toBe(2);

 }finally{await act(async()=>root.unmount());host.remove();store.cancelStatisticsSourceTimer();store.statisticsSourcePending=false;store.statisticsSourceSeen.clear();store.currentUser=old.user;store.activeDataPage=old.page;store.realtime=old.realtime;store.workloads=old.workloads;store.settings=old.settings;vi.restoreAllMocks();vi.useRealTimers();}
});
