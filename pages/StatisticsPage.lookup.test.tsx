import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {afterEach,expect,it,vi} from 'vitest';
import StatisticsPage from './StatisticsPage';
import {db} from '../services/store';
import {UserRole,StaffGroup,type User} from '../types';
afterEach(()=>{vi.restoreAllMocks();vi.useRealTimers();});
it('checks every date of a personal cycle crossing three calendar months',()=>{
 vi.useFakeTimers();vi.setSystemTime(new Date(2026,10,30,12));
 vi.spyOn(db,'getCycles').mockReturnValue([{id:'nov',name:'2026/11',startDate:'2026-11-03',endDate:'2026-12-02'}]);
 const person={id:'a',name:'同仁',username:'test-a',groupId:StaffGroup.GROUP_A,role:UserRole.RADIOGRAPHER_STAFF,isRadiographer:true,isPartTime:false,isActive:true,personalCycles:{'2026-11':{startDate:'2026-10-31',endDate:'2026-12-02',memo:''}}} as User;
 vi.spyOn(db,'getUsers').mockReturnValue([person]);
 vi.spyOn(db,'getShifts').mockReturnValue([
  {id:'oct',date:'2026-10-31',userId:'a',station:'MR',specialRoles:[]},
  {id:'dec',date:'2026-12-02',userId:'a',station:'CT',specialRoles:[]},
 ]);
 const status=vi.spyOn(db,'getUserStatusOnDate').mockReturnValue('WORK');
 renderToStaticMarkup(<StatisticsPage currentUser={{id:'admin',name:'管理員',role:UserRole.SYSTEM_ADMIN,permissions:[]} as User}/>);
 const dates=status.mock.calls.filter(call=>call[0]==='a').map(call=>call[1]);
 expect(dates).toHaveLength(33);expect(dates[0]).toBe('2026-10-31');expect(dates.at(-1)).toBe('2026-12-02');
});
