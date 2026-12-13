import {it,expect} from 'vitest';
import {LeaveType,LeaveStatus,UserRole,StationDefault,type Shift,type LeaveRequest,type User} from '../types';
import {leaveReviewDates,previewApprovedLeave,previewDay,sameDayLeaveRequests} from './leaveManpowerPreview';
import {calculateDailyLoadRate} from './radiographerDailyLoad';
const date='2026-12-15',person=(id:string)=>({id,name:id,role:UserRole.RADIOGRAPHER_STAFF,isRadiographer:true,isActive:true} as User);
const leave=(type=LeaveType.PRE_SCHEDULED)=>({id:'leave',userId:'a',startDate:date,endDate:date,type,status:LeaveStatus.PENDING,createdAt:'2026-12-01'} as LeaveRequest);
const shift=(userId:string,station:string,specialRoles:string[]=[])=>({id:userId,date,userId,station,specialRoles,revision:'v1'} as Shift);
it('simulates pre-leave without mutating shifts or double-counting concurrent coverage',()=>{
 const original=[shift('a','MR3T',['兼CT']),shift('b','US1')],users=[person('a'),person('b')];
 const p=previewDay(leave(),date,users,original,()=>true,['MR3T','CT','US1']);expect(p.before).toHaveLength(2);expect(p.after).toHaveLength(1);expect(p.positions.find(r=>r.station==='CT')?.before.map(u=>u.id)).toEqual(['a']);expect(p.positions.find(r=>r.station==='CT')?.after).toHaveLength(0);expect(original[0].station).toBe('MR3T');expect(original[0].specialRoles).toEqual(['兼CT']);
});
it('cancel-leave returns a genuinely absent person as unassigned, without inventing examination capacity',()=>{
 const original=[shift('a',StationDefault.OFF),shift('b','CT')],users=[person('a'),person('b')];
 const p=previewDay(leave(LeaveType.CANCEL_LEAVE),date,users,original,id=>id==='b',['CT']);expect(p.before).toHaveLength(1);expect(p.after).toHaveLength(2);expect(p.unassigned.map(u=>u.id)).toEqual(['a']);
 expect(calculateDailyLoadRate(date,'beitou',p.afterShifts,users,{}).supply).toBe(48);
});
it('does not add another person when cancelled leave already has an actual station',()=>{
 const rows=[shift('a','CT',['開機'])];const result=previewApprovedLeave(leave(LeaveType.CANCEL_LEAVE),rows);expect(result[0].station).toBe('CT');expect(result[0].specialRoles).toEqual(['開機']);expect(previewDay(leave(LeaveType.CANCEL_LEAVE),date,[person('a')],rows,()=>true,['CT']).after).toHaveLength(1);
});
it('excludes pre-hire, resigned and unscheduled part-time people from headcount',()=>{
 const users=[person('a'),{...person('new'),hireDate:'2026-12-16'},{...person('former'),isActive:false,resignationDate:'2026-12-14'},{...person('part'),isPartTime:true}];expect(previewDay(leave(),date,users,[shift('a','CT')],()=>true,['CT']).before.map(u=>u.id)).toEqual(['a']);
});
it('keeps multi-day dates inclusive across a month boundary and rejects invalid dates',()=>{
 expect(leaveReviewDates({...leave(),startDate:'2026-11-30',endDate:'2026-12-02'})).toEqual(['2026-11-30','2026-12-01','2026-12-02']);expect(()=>leaveReviewDates({...leave(),startDate:'2026-02-30'})).toThrow('日期');
});
it('lists same-day approved and pending requests by recorded priority without treating them all as approved',()=>{
 const a={...leave(),id:'a',preLeavePriority:2},b={...leave(),id:'b',preLeavePriority:1,status:LeaveStatus.APPROVED},c={...leave(),id:'c',status:LeaveStatus.REJECTED};expect(sameDayLeaveRequests(date,[a,b,c]).map(l=>l.id)).toEqual(['b','a']);
});
it('counts a part-time cancellation as one returning unassigned person',()=>{
 const user={...person('a'),isPartTime:true};const p=previewDay(leave(LeaveType.CANCEL_LEAVE),date,[user],[shift('a',StationDefault.OFF)],()=>false,['CT']);expect(p.before).toHaveLength(0);expect(p.after).toHaveLength(1);expect(p.unassigned.map(u=>u.id)).toEqual(['a']);
});
