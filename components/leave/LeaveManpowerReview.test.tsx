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
it('requires a supervisor explanation, preserves the reviewed version, and shows it to the applicant',async()=>{
 const {default:LeavePage}=await import('../../pages/LeavePage');
 const host=document.createElement('div');document.body.append(host);const root=createRoot(host);
 const update=vi.spyOn(db,'updateLeaveStatus').mockImplementation(async(_id,_status,_actor,_reviewed,reason)=>{store.leaves=[{...leave,status:LeaveStatus.REJECTED,rejectionReason:reason,approverId:'admin',revision:'leave-v2'}];});
 try{
 await act(async()=>root.render(<LeavePage currentUser={{id:'admin',name:'主管',role:UserRole.SYSTEM_ADMIN} as any}/>));
 await act(async()=>Array.from(host.querySelectorAll('button')).find(b=>b.textContent?.trim()==='駁回')!.click());
 expect(update).not.toHaveBeenCalled();expect(host.querySelector('textarea')).not.toBeNull();
 const confirm=()=>Array.from(host.querySelectorAll('button')).find(b=>b.textContent==='確認駁回')!;expect(confirm().disabled).toBe(true);
 await act(async()=>Array.from(host.querySelectorAll('button')).find(b=>b.textContent==='當日人力不足，請調整休假日期')!.click());
 await act(async()=>confirm().click());
 expect(update).toHaveBeenCalledWith(leave.id,LeaveStatus.REJECTED,'admin',expect.objectContaining({revision:'leave-v1'}),'當日人力不足，請調整休假日期');expect(host.querySelector('dialog')).toBeNull();
 await act(async()=>root.render(<LeavePage currentUser={{id:'a',name:'同仁甲',role:UserRole.RADIOGRAPHER_STAFF} as any}/>));
 expect(host.textContent).toContain('主管駁回原因');expect(host.textContent).toContain('當日人力不足，請調整休假日期');
 }finally{await act(async()=>root.unmount());host.remove();}
});
it('cancels the rejection dialog without changing an application',async()=>{
 const {default:LeaveRejectionDialog}=await import('./LeaveRejectionDialog');
 const host=document.createElement('div'),root=createRoot(host),confirm=vi.fn(),close=vi.fn();
 try{await act(async()=>root.render(<LeaveRejectionDialog leave={leave} name="同仁甲" onConfirm={confirm} onClose={close}/>));
 await act(async()=>Array.from(host.querySelectorAll('button')).find(b=>b.textContent==='取消')!.click());expect(close).toHaveBeenCalledOnce();expect(confirm).not.toHaveBeenCalled();
 }finally{await act(async()=>root.unmount());}
});
it('retains the explanation and allows retry when rejection cannot be saved',async()=>{
 const {default:LeaveRejectionDialog}=await import('./LeaveRejectionDialog');
 const host=document.createElement('div'),root=createRoot(host),confirm=vi.fn(async()=>{throw new Error('版本已變更');}),close=vi.fn();
 try{await act(async()=>root.render(<LeaveRejectionDialog leave={leave} name="同仁甲" onConfirm={confirm} onClose={close}/>));
 await act(async()=>Array.from(host.querySelectorAll('button')).find(b=>b.textContent==='當日人力不足，請調整休假日期')!.click());
 await act(async()=>host.querySelector('form')!.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})));
 expect(host.querySelector('textarea')!.value).toBe('當日人力不足，請調整休假日期');expect(host.textContent).toContain('版本已變更');expect(close).not.toHaveBeenCalled();expect(Array.from(host.querySelectorAll('button')).find(b=>b.textContent==='確認駁回')!.disabled).toBe(false);
 }finally{await act(async()=>root.unmount());}
});
