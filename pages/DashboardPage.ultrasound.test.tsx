// @vitest-environment happy-dom
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import DashboardPage from './DashboardPage';
import {db} from '../services/store';
import {PERMISSIONS,UserRole,StaffGroup,type User} from '../types';
const person:User={id:'test',name:'測試人員',username:'test',role:UserRole.RADIOGRAPHER_STAFF,groupId:StaffGroup.GROUP_A,isRadiographer:true};
beforeEach(()=>{
 vi.useFakeTimers();vi.setSystemTime(new Date(2026,11,2,12));
 vi.spyOn(db,'getShifts').mockReturnValue([
 {id:'a',userId:'test',date:'2026-12-02',station:'US1',specialRoles:[]},
 {id:'b',userId:'other',date:'2026-12-02',station:'大直',specialRoles:[]},
 ]);
 vi.spyOn(db,'getUsers').mockReturnValue([person,{...person,id:'other'}]);
 vi.spyOn(db,'getUserStatusOnDate').mockReturnValue('WORK');
 vi.spyOn(db,'getShift').mockImplementation((id,date)=>({id:id+date,userId:id,date,station:id==='test'?'US1':'大直',specialRoles:[]}));
 vi.spyOn(db,'getDailyStats').mockReturnValue({beitou_clients:15,beitou_cta:2,beitou_ultrasound:783,beitou_ultrasound_heart:67,dazhi_clients:10,dazhi_ultrasound:491,dazhi_ultrasound_heart:29} as any);
 vi.spyOn(db,'getCycles').mockReturnValue([{id:'test',name:'測試週期',startDate:'2026-12-01',endDate:'2026-12-03'}]);
});
afterEach(()=>{vi.restoreAllMocks();vi.useRealTimers();});
it.each(['station','daily'] as const)('honors visibility for a non-supervisor in the %s view',view=>{
 const permission=view==='station'?PERMISSIONS.VIEW_DASHBOARD_STATION:PERMISSIONS.VIEW_DASHBOARD_TODAY;
 const html=renderToStaticMarkup(<DashboardPage currentUser={{...person,permissions:[permission]}}/>);
 expect(html.includes('783/67')).toBe(true);expect(html.includes('491/29')).toBe(true);
 const hidden=renderToStaticMarkup(<DashboardPage currentUser={{...person,permissions:[permission,PERMISSIONS.HIDE_ULTRASOUND_ORDERS]}}/>);
 expect(hidden).not.toContain('783/67');expect(hidden).not.toContain('491/29');
});
