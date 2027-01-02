import {expect,it,beforeEach,afterEach,vi} from 'vitest';
import {db} from './store';
import {supabase} from './supabaseClient';
import {UserRole,type DoctorShift,type HealthMgmtShift} from '../types';
import {departmentGroup,validateDepartmentReceipt,mergeDepartmentReceipt,hmShiftPatch,departmentWriteError} from './departmentShiftWrites';
const store=db as any,original={hm:store.healthMgmtShifts,ds:store.doctorShifts,user:store.currentUser,cloud:store.cloudScheduleEntries};
const hm:HealthMgmtShift={id:'h',userId:'a',date:'2026-12-15',station:'H',task:'專案',location:'北投',time:'08:30-17:30',revision:'v1'};
const doc:DoctorShift={id:'d',doctorId:'a',date:hm.date,station:'影像',scheduled_station:'CT',revision:'v1'};
const raw=(s:any)=>s.doctorId?{...s,doctor_id:s.doctorId}:{...s,task:s.location?`${s.task||''}@@${s.location}`:s.task};
const receipt=(rows:any[],personId='a')=>({groups:[{personId,date:hm.date,rows:rows.map(raw)}],cloud_changes:[]});
beforeEach(()=>{store.healthMgmtShifts=[{...hm}];store.doctorShifts=[{...doc}];store.currentUser={id:'admin',role:UserRole.SYSTEM_ADMIN};store.cloudScheduleEntries=[];store.departmentDeleted.health_mgmt.clear();store.departmentDeleted.physician.clear();vi.spyOn(db,'logOperation').mockImplementation(()=>{});});
afterEach(()=>{store.healthMgmtShifts=original.hm;store.doctorShifts=original.ds;store.currentUser=original.user;store.cloudScheduleEntries=original.cloud;vi.restoreAllMocks();});
it('publishes only confirmed HM rows with packed worksite and preserved time',async()=>{
 let finish!:(v:any)=>void;const rpc=vi.spyOn(supabase,'rpc').mockImplementation(()=>new Promise(resolve=>{finish=resolve;}) as any);
 const pending=db.upsertHealthMgmtShift({...hm,station:'HA'});expect(store.healthMgmtShifts[0].station).toBe('H');
 expect((rpc.mock.calls[0][1] as any).p_groups[0].expected_rows).toEqual([{id:'h',revision:'v1'}]);
 finish({data:receipt([{...hm,station:'HA',revision:'v2'}]),error:null});await pending;
 expect(store.healthMgmtShifts[0]).toMatchObject({station:'HA',task:'專案',location:'北投',time:hm.time,revision:'v2'});
 expect(hmShiftPatch({...hm,time:undefined})).not.toHaveProperty('time');
});
it('keeps draft versions and unchanged local state on a conflict',async()=>{
 store.doctorShifts=[{...doc,revision:'v3'}];const rpc=vi.spyOn(supabase,'rpc').mockResolvedValue({data:null,error:{code:'PT409',message:'班表已更新'}} as any);
 await expect(db.assignDoctorSchedule('a',hm.date,'MR',undefined,undefined,undefined,undefined,[doc])).rejects.toThrow('未覆寫');
 expect((rpc.mock.calls[0][1] as any).p_groups[0].expected_rows[0].revision).toBe('v1');expect(store.doctorShifts[0].revision).toBe('v3');expect(db.logOperation).not.toHaveBeenCalled();
});
it('does not replace newer realtime physician edits with a delayed success',async()=>{
 let finish!:(v:any)=>void;vi.spyOn(supabase,'rpc').mockImplementation(()=>new Promise(resolve=>{finish=resolve;}) as any);
 const pending=db.assignDoctor('a',hm.date,'遠');store.handleRealtimeDoctorShiftUpdate({eventType:'UPDATE',new:raw({...doc,station:'支援',revision:'v3'}),old:{}});
 finish({data:receipt([{...doc,station:'遠',revision:'v2'}]),error:null});await pending;expect(store.doctorShifts[0].station).toBe('支援');
});
it('does not resurrect a new HM row deleted before its response arrives',async()=>{
 store.healthMgmtShifts=[];let finish!:(v:any)=>void;vi.spyOn(supabase,'rpc').mockImplementation(()=>new Promise(resolve=>{finish=resolve;}) as any);
 const pending=db.upsertHealthMgmtShift({...hm,id:'draft',revision:undefined},[]);store.handleRealtimeHMShiftUpdate({eventType:'DELETE',new:{},old:{id:'server'}});
 finish({data:receipt([{...hm,id:'server',revision:'v2'}]),error:null});await pending;expect(store.healthMgmtShifts).toEqual([]);
});
it('rejects missing versions and incomplete multirow receipts',async()=>{
 const rpc=vi.spyOn(supabase,'rpc');await expect(db.upsertHealthMgmtShift({...hm,revision:undefined})).rejects.toThrow('缺少');expect(rpc).not.toHaveBeenCalled();
 const second={...doc,id:'explanation',station:'解說'};store.doctorShifts=[doc,second];rpc.mockResolvedValue({data:receipt([{...doc,revision:'v2'}]),error:null} as any);
 await expect(db.assignDoctor('a',hm.date,'遠')).rejects.toThrow('完整');expect(store.doctorShifts).toEqual([doc,second]);
});
it('does not accept deleted rows or a receipt with no newly created row',()=>{
 const g=departmentGroup('physician','a',hm.date,[doc],[{id:doc.id,delete:true}]);expect(validateDepartmentReceipt('physician',[g],receipt([doc]))).toBe(false);
 const fresh=departmentGroup('health_mgmt','a',hm.date,[],[{patch:{station:'H'}}]);expect(validateDepartmentReceipt('health_mgmt',[fresh],receipt([]))).toBe(false);
});
it('retains unedited physician rows and allows own partial realtime updates',()=>{
 const second={...doc,id:'second',station:'解說'};const g=departmentGroup('physician','a',hm.date,[doc,second],[{id:doc.id,patch:{station:'遠'}}]);const saved=receipt([{...doc,station:'遠',revision:'v2'},second]);
 expect(validateDepartmentReceipt('physician',[g],saved)).toBe(true);
 expect(mergeDepartmentReceipt('physician',[{...doc,station:'遠',revision:'v2'},second],[g],saved.groups,new Set())).toHaveLength(2);
 expect(mergeDepartmentReceipt('physician',[second],[g],saved.groups,new Set())).toEqual([second]);
});
it('batches multiple generated same-day rows without targeting one row twice',async()=>{
 vi.spyOn(supabase,'rpc').mockResolvedValue({data:receipt([{...doc,revision:'v2'}, {...doc,id:'new',station:'解說',revision:'v2'}]),error:null} as any);
 await db.saveDoctorShifts([{...doc,id:'generated1'}, {...doc,id:'generated2',station:'解說'}],[doc],true);
 const changes=(vi.mocked(supabase.rpc).mock.calls[0][1] as any).p_groups[0].changes;expect(changes[0].id).toBe(doc.id);expect(changes[1].id).toBeUndefined();
});
it('does not publish an old-account response into another login',async()=>{
 let finish!:(v:any)=>void;vi.spyOn(supabase,'rpc').mockImplementation(()=>new Promise(resolve=>{finish=resolve;}) as any);
 const pending=db.assignDoctor('a',hm.date,'遠');store.currentUser={id:'other',role:UserRole.SYSTEM_ADMIN};finish({data:receipt([{...doc,revision:'v2'}]),error:null});await expect(pending).rejects.toThrow('登入');expect(store.doctorShifts[0]).toEqual(doc);
});

it('explains the anonymous RPC denial without presenting it as a concurrent edit',()=>{
 const message=departmentWriteError({code:'42501',message:'permission denied for function save_department_shift_changes'}).message;
 expect(message).toContain('安全登入');expect(message).toContain('登出後重新登入');expect(message).toContain('對應部門的排班編輯權限');
 expect(departmentWriteError({code:'42501',message:'沒有此人員所屬院區的修改權限'}).message).toBe('沒有此人員所屬院區的修改權限');
});

it('logs a confirmed HM clear, but never logs a rejected stale clear',async()=>{
 const rpc=vi.spyOn(supabase,'rpc').mockResolvedValue({data:receipt([]),error:null} as any);
 await db.deleteHealthMgmtShift(hm.userId,hm.date,[hm]);expect(db.logOperation).toHaveBeenCalledWith('clear','health_mgmt',expect.objectContaining({date:hm.date,personId:hm.userId,location:'北投'}));
 vi.mocked(db.logOperation).mockClear();store.healthMgmtShifts=[hm];rpc.mockResolvedValueOnce({data:null,error:{code:'PT409',message:'資料已更新'}} as any);
 await expect(db.deleteHealthMgmtShift(hm.userId,hm.date,[hm])).rejects.toThrow('未覆寫');expect(db.logOperation).not.toHaveBeenCalled();expect(store.healthMgmtShifts).toEqual([hm]);
});
