import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {db} from './store';
import {LeaveType,LeaveStatus,SPECIAL_ROLES} from '../types';
const store=db as any;
const original={users:store.users,shifts:store.shifts};
const leave={id:'test',type:LeaveType.DUTY_SWAP,status:LeaveStatus.APPROVED,userId:'a',targetUserId:'b',startDate:'2026-12-02',endDate:'2026-12-02',roleToSwap:SPECIAL_ROLES.OPENING};
beforeEach(()=>{
 store.users=[{id:'a',name:'甲'},{id:'b',name:'乙',capabilities:['開機','輔班','晚班','排班']}];
 store.shifts=[{id:'a-shift',userId:'a',date:leave.startDate,station:'CT',specialRoles:['開機']},{id:'b-shift',userId:'b',date:leave.startDate,station:'場控',specialRoles:['排班'],workTime:'08:00-16:00'}];
 vi.spyOn(db,'logOperation').mockImplementation(()=>{});
 vi.spyOn(db,'upsertShift').mockResolvedValue({error:null});
});
afterEach(()=>{Object.assign(store,original);vi.restoreAllMocks();});
it('transfers opening while preserving the receiver station, other duties and time',async()=>{
 await store.applyLeaveToShifts(leave);
 expect(db.upsertShift).toHaveBeenNthCalledWith(1,expect.objectContaining({userId:'a',station:'CT',specialRoles:[]}));
 expect(db.upsertShift).toHaveBeenNthCalledWith(2,expect.objectContaining({userId:'b',station:'場控',specialRoles:['排班','開機'],workTime:'08:00-16:00'}));
});
it.each([['輔班','晚班'],['晚班','輔班']])('rejects transferring %s to an existing %s before writing shifts',async(outgoing,existing)=>{
 store.shifts[0].specialRoles=[outgoing];store.shifts[1].specialRoles=[existing];
 await expect(store.applyLeaveToShifts({...leave,roleToSwap:outgoing})).rejects.toThrow('輔班及晚班');
 expect(db.upsertShift).not.toHaveBeenCalled();
});
it('rejects a lost qualification before removing the original task',async()=>{
 store.users[1].capabilities=[];
 await expect(store.applyLeaveToShifts(leave)).rejects.toThrow('資格');
 expect(db.upsertShift).not.toHaveBeenCalled();
});
