// @vitest-environment happy-dom
import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import {beforeEach,afterEach,it,expect,vi} from 'vitest';
import LeaveManpowerReview,{type LeaveManpowerSnapshot} from './LeaveManpowerReview';
import {db} from '../../services/store';
import {LeaveType,LeaveStatus,UserRole,type LeaveRequest} from '../../types';
(globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;
const leave={id:'leave',userId:'a',startDate:'2026-12-15',endDate:'2026-12-15',type:LeaveType.PRE_SCHEDULED,status:LeaveStatus.PENDING,createdAt:'2026-12-01',revision:'leave-v1'} as LeaveRequest;
const originalAlert=window.alert;
const store=db as any,old={users:store.users,shifts:store.shifts,leaves:store.leaves,settings:store.settings};
beforeEach(()=>{window.alert=vi.fn();store.users=['a','b'].map(id=>({id,name:id==='a'?'同仁甲':'同仁乙',role:UserRole.RADIOGRAPHER_STAFF,isRadiographer:true,isActive:true}));store.shifts=[{id:'a',userId:'a',date:leave.startDate,station:'CT',specialRoles:[],revision:'v1'},{id:'b',userId:'b',date:leave.startDate,station:'US1',specialRoles:[],revision:'v1'}];store.leaves=[leave];store.settings={...old.settings,stations:['CT','US1'],stationDisplayOrder:undefined};vi.spyOn(db,'loadStatisticsRanges').mockResolvedValue(undefined);vi.spyOn(db,'refreshSettings').mockResolvedValue({error:null} as any);vi.spyOn(db,'getUserStatusOnDate').mockReturnValue('WORK');vi.spyOn(db,'getDailyStats').mockReturnValue(undefined);});
afterEach(()=>{window.alert=originalAlert;Object.assign(store,old);vi.restoreAllMocks();});
it('previews before/after without writing and blocks approval when another editor changes the roster',async()=>{
 const host=document.createElement('div');document.body.append(host);const root=createRoot(host),approve=vi.fn(async(_snapshot:LeaveManpowerSnapshot)=>true),update=vi.spyOn(db,'updateLeaveStatus');
 const render=async(revision:number)=>act(async()=>root.render(<LeaveManpowerReview leave={leave} queue={[leave]} revision={revision} onSelect={()=>{}} onApprove={approve} onClose={()=>{}}/>));
 try{await render(1);expect(host.textContent).toContain('出勤總數：2 → 1 人');expect(host.textContent).toContain('尚無需求資料');expect(host.textContent).not.toContain('0.0%');expect(update).not.toHaveBeenCalled();
 const confirm=()=>Array.from(host.querySelectorAll('button')).find(b=>b.textContent==='確認核准')!;expect(confirm().disabled).toBe(false);
 store.shifts=[{...store.shifts[0],revision:'v2',station:'MR3T'},store.shifts[1]];await render(2);expect(confirm().disabled).toBe(true);expect(host.textContent).toContain('資料已變動');
 await act(async()=>Array.from(host.querySelectorAll('button')).find(b=>b.textContent==='更新預覽')!.click());expect(confirm().disabled).toBe(false);
 await act(async()=>confirm().click());expect(approve).toHaveBeenCalledTimes(1);expect(approve.mock.calls[0][0].shifts[0].revision).toBe('v2');expect(update).not.toHaveBeenCalled();
 }finally{await act(async()=>root.unmount());host.remove();}
});
it('refuses a changed roster discovered by the final HTTP check',async()=>{
 const host=document.createElement('div'),root=createRoot(host),approve=vi.fn(async(_snapshot:LeaveManpowerSnapshot)=>true);
 try{await act(async()=>root.render(<LeaveManpowerReview leave={leave} queue={[leave]} revision={1} onSelect={()=>{}} onApprove={approve} onClose={()=>{}}/>));
 vi.mocked(db.loadStatisticsRanges).mockImplementationOnce(async()=>{store.shifts=[{...store.shifts[0],revision:'v2'},store.shifts[1]];});
 await act(async()=>Array.from(host.querySelectorAll('button')).find(b=>b.textContent==='確認核准')!.click());expect(approve).not.toHaveBeenCalled();expect(host.textContent).toContain('更新預覽後再核准');
 }finally{await act(async()=>root.unmount());}
});
it('keeps approval disabled when the data read fails',async()=>{
 vi.mocked(db.loadStatisticsRanges).mockRejectedValue(new Error('班表讀取失敗'));const host=document.createElement('div'),root=createRoot(host);
 try{await act(async()=>root.render(<LeaveManpowerReview leave={leave} queue={[leave]} revision={1} onSelect={()=>{}} onApprove={async()=>true} onClose={()=>{}}/>));expect(host.querySelector('[role=alert]')?.textContent).toContain('班表讀取失敗');expect(Array.from(host.querySelectorAll('button')).find(b=>b.textContent==='確認核准')?.disabled).toBe(true);}finally{await act(async()=>root.unmount());}
});

it('routes a supervisor approval through the preview and preserves its original version tokens',async()=>{
 const {default:LeavePage}=await import('../../pages/LeavePage');
 const host=document.createElement('div');document.body.append(host);const root=createRoot(host);vi.spyOn(window,'alert').mockImplementation(()=>{});
 const update=vi.spyOn(db,'updateLeaveStatus').mockImplementation(async()=>{store.leaves=[{...leave,status:LeaveStatus.APPROVED}];});
 try{
 await act(async()=>root.render(<LeavePage currentUser={{id:'admin',name:'主管',role:UserRole.SYSTEM_ADMIN} as any}/>));
 const open=Array.from(host.querySelectorAll('button')).find(b=>b.textContent?.includes('人力預覽／核准'));expect(open).toBeDefined();await act(async()=>open!.click());expect(update).not.toHaveBeenCalled();expect(host.querySelector('dialog')).not.toBeNull();
 await act(async()=>Array.from(host.querySelectorAll('button')).find(b=>b.textContent==='確認核准')!.click());expect(update).toHaveBeenCalledTimes(1);expect(update.mock.calls[0][3]).toMatchObject({revision:'leave-v1',shifts:[{userId:'a',revision:'v1'},{userId:'b',revision:'v1'}]});expect(host.querySelector('dialog')).toBeNull();
 }finally{await act(async()=>root.unmount());host.remove();}
});
