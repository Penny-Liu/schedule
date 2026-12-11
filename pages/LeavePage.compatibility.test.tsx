import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import LeavePage from './LeavePage';
import {db} from '../services/store';
import {StaffGroup,UserRole,LeaveType,LeaveStatus,type User,type LeaveRequest} from '../types';
const store=db as any;
const original={users:store.users,shifts:store.shifts,leaves:store.leaves,settings:store.settings};
const admin:User={id:'admin',name:'主管',username:'admin',role:UserRole.SYSTEM_ADMIN,groupId:StaffGroup.GROUP_A};
beforeEach(()=>{
 vi.useFakeTimers();vi.setSystemTime(new Date(2026,11,11,12));
 store.users=[admin,{id:'a',name:'同仁甲',username:'a',role:UserRole.RADIOGRAPHER_STAFF,groupId:StaffGroup.GROUP_D,groupIndex:0,isRadiographer:true},{id:'b',name:'同仁乙',username:'b',role:UserRole.RADIOGRAPHER_STAFF,groupId:StaffGroup.GROUP_D,groupIndex:1,isRadiographer:true}];
 store.shifts=[];store.settings={...original.settings,cycleStartDate:'2024-01-01',cycles:[]};
 store.leaves=[{id:'a-leave',userId:'a',startDate:'2026-12-15',endDate:'2026-12-18',type:LeaveType.LONG_LEAVE,status:LeaveStatus.PENDING,reason:'測試',createdAt:'2026-12-10T00:00:00Z'},{id:'b-leave',userId:'b',startDate:'2026-12-16',endDate:'2026-12-19',type:LeaveType.LONG_LEAVE,status:LeaveStatus.PENDING,reason:'測試',createdAt:'2026-12-10T00:00:00Z'}] as LeaveRequest[];
});
afterEach(()=>{Object.assign(store,original);vi.restoreAllMocks();vi.useRealTimers();});
it.each(['slash-year-first','month-first'])('opens overlapping long-leave cards when locale formatting uses %s',format=>{
 const native=Date.prototype.toLocaleDateString;
 vi.spyOn(Date.prototype,'toLocaleDateString').mockImplementation(function(locale,options){
  if(locale==='en-CA')return format==='slash-year-first'?`${this.getFullYear()}/${String(this.getMonth()+1).padStart(2,'0')}/${String(this.getDate()).padStart(2,'0')}`:`${this.getMonth()+1}/${this.getDate()}/${this.getFullYear()}`;
  return native.call(this,locale,options);
 });
 const status=vi.spyOn(db,'getUserStatusOnDate');
 const html=renderToStaticMarkup(<LeavePage currentUser={admin}/>);
 expect(html).toContain('長假時段衝突與協調狀態');expect(html).toContain('新增申請');
 expect(status).toHaveBeenCalled();
 for(const [,date]of status.mock.calls)expect(date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
 expect(status.mock.calls.some(([,date])=>date==='2026-12-16')).toBe(true);
});
