import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {db} from './store';
import {supabase} from './supabaseClient';
import {LeaveStatus,LeaveType,UserRole,type LeaveRequest} from '../types';
import {normalizeLeaveRejectionReason} from './leaveRejection';
const store=db as any;const original={leaves:store.leaves,currentUser:store.currentUser,shifts:store.shifts};
const leave={id:'request',userId:'staff',startDate:'2026-12-16',endDate:'2026-12-16',type:LeaveType.PRE_SCHEDULED,status:LeaveStatus.PENDING,reason:'原申請理由',revision:'v1'} as LeaveRequest;
beforeEach(()=>{store.currentUser={id:'admin',role:UserRole.SYSTEM_ADMIN};store.leaves=[{...leave}];store.shifts=[{id:'shift',station:'CT'}];});
afterEach(()=>{Object.assign(store,original);vi.restoreAllMocks();});
it('requires a nonempty explanation and trims it without altering its lines',()=>{
 expect(normalizeLeaveRejectionReason(' 人力不足\n請調整日期 ')).toBe('人力不足\n請調整日期');
 for(const text of [undefined,'  ','字'.repeat(501)])expect(()=>normalizeLeaveRejectionReason(text)).toThrow('1～500');
 expect(normalizeLeaveRejectionReason('字'.repeat(500))).toHaveLength(500);
});
function query(data:any,error:any=null){const q:any={update:vi.fn(()=>q),eq:vi.fn(()=>q),select:vi.fn(()=>q),single:vi.fn(async()=>({data,error}))};vi.spyOn(supabase,'from').mockReturnValue(q);return q;}
it('saves reason and decision together against the reviewed revision, without editing shifts or applicant reason',async()=>{
 const q=query({...leave,status:LeaveStatus.REJECTED,rejection_reason:'人力不足',approverId:'admin',revision:'v2'});
 await db.updateLeaveStatus(leave.id,LeaveStatus.REJECTED,'admin',{revision:'v1',shifts:[]},' 人力不足 ');
 expect(q.update).toHaveBeenCalledWith(expect.objectContaining({status:LeaveStatus.REJECTED,rejection_reason:'人力不足',approverId:'admin'}));expect(q.eq).toHaveBeenCalledWith('revision','v1');expect(q.eq).toHaveBeenCalledWith('status',LeaveStatus.PENDING);
 expect(store.leaves[0]).toMatchObject({reason:'原申請理由',rejectionReason:'人力不足',revision:'v2'});expect(store.shifts).toEqual([{id:'shift',station:'CT'}]);
});
it('rejects stale reviews, blank explanations and non-supervisors before writing',async()=>{
 const from=vi.spyOn(supabase,'from');
 await expect(db.updateLeaveStatus(leave.id,LeaveStatus.REJECTED,'admin',{revision:'old',shifts:[]},'人力不足')).rejects.toThrow('其他人更新');
 await expect(db.updateLeaveStatus(leave.id,LeaveStatus.REJECTED,'admin',{revision:'v1',shifts:[]},' ')).rejects.toThrow('1～500');
 store.currentUser={id:'staff',role:UserRole.RADIOGRAPHER_STAFF};await expect(db.updateLeaveStatus(leave.id,LeaveStatus.REJECTED,'staff',undefined,'原因')).rejects.toThrow('只有');expect(from).not.toHaveBeenCalled();
});
it('does not mark local data rejected after conflict or an incomplete server receipt',async()=>{
 query(null,{code:'PGRST116'});await expect(db.updateLeaveStatus(leave.id,LeaveStatus.REJECTED,'admin',undefined,'原因')).rejects.toThrow('已被處理');expect(store.leaves[0].status).toBe(LeaveStatus.PENDING);
 vi.restoreAllMocks();query({...leave,status:LeaveStatus.REJECTED,revision:'v2'});await expect(db.updateLeaveStatus(leave.id,LeaveStatus.REJECTED,'admin',undefined,'原因')).rejects.toThrow('完整駁回確認');expect(store.leaves[0].status).toBe(LeaveStatus.PENDING);
});
