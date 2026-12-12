import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {db} from './store';
import {supabase} from './supabaseClient';
import {LeaveType,LeaveStatus,UserRole} from '../types';
const store=db as any;
const original={users:store.users,shifts:store.shifts,leaves:store.leaves,currentUser:store.currentUser};
const leave={id:'test',revision:'leave-v1',type:LeaveType.DUTY_SWAP,status:LeaveStatus.PENDING,userId:'a',targetUserId:'b',startDate:'2026-12-15',endDate:'2026-12-15',roleToSwap:'開機'};
beforeEach(()=>{
 store.currentUser={id:'admin',role:UserRole.SYSTEM_ADMIN};store.users=[];
 store.shifts=[{id:'a-shift',revision:'a-v1',userId:'a',date:leave.startDate,station:'CT',specialRoles:['開機']},{id:'b-shift',revision:'b-v1',userId:'b',date:leave.startDate,station:'US1',specialRoles:['晚班']}];store.leaves=[{...leave}];
 vi.spyOn(db,'logOperation').mockImplementation(()=>{});
});
afterEach(()=>{Object.assign(store,original);vi.restoreAllMocks();});
it('submits all affected versions and publishes only the complete atomic approval receipt',async()=>{
 const rpc=vi.spyOn(supabase,'rpc').mockResolvedValue({data:{leave:{...leave,revision:'leave-v2',status:LeaveStatus.APPROVED},rows:store.shifts.map((s:any)=>({...s,revision:s.revision+'new',specialRoles:s.userId==='a'?[]:['晚班','開機']})),deleted:[]},error:null} as any);
 await db.updateLeaveStatus(leave.id,LeaveStatus.APPROVED,'admin');
 expect(rpc).toHaveBeenCalledWith('approve_radiographer_leave_atomic',expect.objectContaining({p_expected_revision:'leave-v1',p_expected_shifts:[{userId:'a',date:leave.startDate,expected_revision:'a-v1'},{userId:'b',date:leave.startDate,expected_revision:'b-v1'}]}));
 expect(store.leaves[0].status).toBe(LeaveStatus.APPROVED);expect(store.shifts[1].specialRoles).toEqual(['晚班','開機']);
});
it.each(['中途寫入失敗','接班人不具備任務資格','同一人同日不可兼任輔班與晚班'])('keeps both shifts and pending status after server rejection: %s',async message=>{
 vi.spyOn(supabase,'rpc').mockResolvedValue({data:null,error:{message}} as any);
 const before=JSON.stringify({shifts:store.shifts,leaves:store.leaves});
 await expect(db.updateLeaveStatus(leave.id,LeaveStatus.APPROVED,'admin')).rejects.toThrow(message);
 expect(JSON.stringify({shifts:store.shifts,leaves:store.leaves})).toBe(before);expect(db.logOperation).not.toHaveBeenCalled();
});
it('rejects a partial receipt without showing approval',async()=>{
 vi.spyOn(supabase,'rpc').mockResolvedValue({data:{leave:{...leave,status:LeaveStatus.APPROVED},rows:[],deleted:[]},error:null} as any);
 await expect(db.updateLeaveStatus(leave.id,LeaveStatus.APPROVED,'admin')).rejects.toThrow('完整核准確認');expect(store.leaves[0].status).toBe(LeaveStatus.PENDING);
});

it('does not approve a newer request that the supervisor has not reviewed',async()=>{
 const rpc=vi.spyOn(supabase,'rpc');store.leaves[0].revision='leave-v2';
 await expect(db.updateLeaveStatus(leave.id,LeaveStatus.APPROVED,'admin',{revision:'leave-v1',shifts:[]})).rejects.toThrow('申請已被其他人更新');
 expect(rpc).not.toHaveBeenCalled();
});
it('sends the reviewed shift versions, never silently adopting a newer store version',async()=>{
 const reviewed=store.shifts.map((s:any)=>({userId:s.userId,date:s.date,revision:s.revision}));store.shifts[0]={...store.shifts[0],revision:'a-v2'};
 const rpc=vi.spyOn(supabase,'rpc').mockResolvedValue({data:null,error:{code:'40001',message:'班表已被其他人更新'}} as any);
 await expect(db.updateLeaveStatus(leave.id,LeaveStatus.APPROVED,'admin',{revision:leave.revision,shifts:reviewed})).rejects.toThrow('其他人更新');
 expect((rpc.mock.calls[0][1] as any).p_expected_shifts[0].expected_revision).toBe('a-v1');expect(store.leaves[0].status).toBe(LeaveStatus.PENDING);
});
