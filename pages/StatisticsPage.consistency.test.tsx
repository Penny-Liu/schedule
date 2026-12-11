// @vitest-environment happy-dom
import React,{act} from 'react';
import {createRoot,type Root} from 'react-dom/client';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import StatisticsPage from './StatisticsPage';
import {db} from '../services/store';
import {StaffGroup,UserRole,type User} from '../types';
vi.mock('../components/statistics/StatisticsFeaturePanel',()=>({default:()=> <div>子功能測試畫面</div>}));
const store=db as any;
const admin:User={id:'admin',name:'管理員',username:'admin',role:UserRole.SYSTEM_ADMIN,groupId:StaffGroup.GROUP_A,permissions:[]};
const person:User={id:'person',name:'測試同仁',username:'person',role:UserRole.RADIOGRAPHER_STAFF,groupId:StaffGroup.GROUP_A,isRadiographer:true,isActive:true,isPartTime:false,personalCycles:{'2026-11':{startDate:'2026-10-31',endDate:'2026-12-02',memo:''}}};
const original={users:store.users,shifts:store.shifts,cloudScheduleEntries:store.cloudScheduleEntries,doctorShifts:store.doctorShifts};
let root:Root,container:HTMLDivElement,epoch:number,active:boolean;
const refreshers=new Set<()=>Promise<unknown>>();
beforeEach(()=>{
 (globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;
 vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(new Date(2026,10,30,12));epoch=1;active=true;
 store.users=[admin,person];store.cloudScheduleEntries=[];store.doctorShifts=[];
 store.shifts=[{id:'oct',date:'2026-10-31',userId:person.id,station:'MR',specialRoles:[]},{id:'dec',date:'2026-12-01',userId:person.id,station:'CT',specialRoles:[]}];
 vi.spyOn(db,'getCycles').mockReturnValue([{id:'nov',name:'2026/11',startDate:'2026-11-03',endDate:'2026-12-02'}]);
 vi.spyOn(db,'loadStatisticsRanges').mockResolvedValue(undefined);
 vi.spyOn(db,'getPageReadEpoch').mockImplementation(()=>epoch);
 vi.spyOn(db,'isPageActive').mockImplementation(()=>active);
 vi.spyOn(db,'getUserStatusOnDate').mockImplementation((id,date)=>{const shift=db.getShift(id,date);return shift&&shift.station!=='休假'?'WORK':'OFF';});
 vi.spyOn(db,'registerPageRefresher').mockImplementation(run=>{refreshers.add(run);return()=>{refreshers.delete(run);};});
 container=document.createElement('div');document.body.appendChild(container);root=createRoot(container);
});
afterEach(async()=>{
 await act(async()=>root.unmount());container.remove();Object.assign(store,original);refreshers.clear();vi.restoreAllMocks();vi.useRealTimers();
});
async function mount(){await act(async()=>root.render(<StatisticsPage currentUser={admin}/>));}
function workDays(){const row=[...container.querySelectorAll('#stats-table tbody tr')].find(row=>row.querySelector('td')?.textContent===person.name);return row?.querySelectorAll('td')[1]?.textContent;}
async function click(label:string){const button=[...container.querySelectorAll('button')].find(button=>button.textContent?.trim()===label);expect(button).toBeTruthy();await act(async()=>button!.dispatchEvent(new MouseEvent('click',{bubbles:true})));}
it('updates visible cross-month counts after another user inserts, edits and deletes shifts',async()=>{
 await mount();expect(workDays()).toBe('2');
 await act(async()=>store.handleRealtimeShiftUpdate({eventType:'INSERT',new:{id:'new',user_id:person.id,date:'2026-12-02',station:'US1',specialRoles:[]},old:{}}));expect(workDays()).toBe('3');
 await act(async()=>store.handleRealtimeShiftUpdate({eventType:'UPDATE',new:{id:'oct',user_id:person.id,date:'2026-10-31',station:'休假',specialRoles:[]},old:{}}));expect(workDays()).toBe('2');
 await act(async()=>store.handleRealtimeShiftUpdate({eventType:'DELETE',new:{},old:{id:'new'}}));expect(workDays()).toBe('1');
});
it('hides the old completion marker after sleep until the complete personal cycle is rechecked',async()=>{
 await mount();expect(workDays()).toBe('2');
 let finish!:()=>void;vi.mocked(db.loadStatisticsRanges).mockImplementationOnce(()=>new Promise<void>(resolve=>{finish=resolve;}));
 await act(async()=>{epoch++;active=false;store.notifyListeners();});expect(container.querySelector('#stats-table')).toBeNull();
 await act(async()=>{active=true;store.notifyListeners();});expect(container.querySelector('#stats-table')).toBeNull();
 expect(db.loadStatisticsRanges).toHaveBeenLastCalledWith('radiographer',[{startDate:'2026-10-31',endDate:'2026-12-02'}],false);
 await act(async()=>finish());expect(workDays()).toBe('2');
});
it('rechecks range coverage when returning from a lazy subview with the same dates',async()=>{
 await mount();expect(db.loadStatisticsRanges).toHaveBeenCalledTimes(1);
 await click('工作量統計');expect(refreshers.size).toBe(0);
 await click('統計表');expect(db.loadStatisticsRanges).toHaveBeenCalledTimes(2);expect(workDays()).toBe('2');expect(refreshers.size).toBe(1);
});
it('blocks the table if a manual/recovery refresh fails, rather than presenting stale totals as current',async()=>{
 await mount();expect(workDays()).toBe('2');
 vi.mocked(db.loadStatisticsRanges).mockRejectedValueOnce(new Error('週期讀取失敗'));
 const refresh=[...refreshers][0];expect(refresh).toBeTypeOf('function');
 await act(async()=>{await expect(refresh()).rejects.toThrow('週期讀取失敗');});
 expect(container.querySelector('#stats-table')).toBeNull();expect(container.textContent).toContain('週期讀取失敗');
});

it('never briefly inserts the previous table while rechecking a returned tab',async()=>{
 await mount();await click('工作量統計');
 let finish!:()=>void;vi.mocked(db.loadStatisticsRanges).mockImplementationOnce(()=>new Promise<void>(resolve=>{finish=resolve;}));
 let insertions=0;
 const observer=new MutationObserver(records=>{for(const record of records)for(const node of record.addedNodes){if(node instanceof HTMLElement&&(node.id==='stats-table'||node.querySelector('#stats-table')))insertions++;}});
 observer.observe(container,{childList:true,subtree:true});
 try{
  await click('統計表');await new Promise(resolve=>setTimeout(resolve,0));
  expect(container.querySelector('#stats-table')).toBeNull();expect(insertions).toBe(0);
 }finally{observer.disconnect();}
 await act(async()=>finish());expect(workDays()).toBe('2');
});
