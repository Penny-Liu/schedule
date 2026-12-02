import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {afterEach,describe,expect,it,vi} from 'vitest';
import StatisticsPage from './StatisticsPage';
import RadiographerWorkloadPage from './RadiographerWorkloadPage';
import {db} from '../services/store';
import {UserRole,type User,type RosterCycle} from '../types';
const admin={id:'admin',name:'測試',role:UserRole.SYSTEM_ADMIN,permissions:[]} as User;
const cycles:RosterCycle[]=[
 {id:'december',name:'2026/12',startDate:'2026-12-03',endDate:'2026-12-31'},
 {id:'november',name:'2026/11',startDate:'2026-11-03',endDate:'2026-12-02'},
];
afterEach(()=>{vi.restoreAllMocks();vi.useRealTimers();});
describe('radiographer statistics initial periods',()=>{
 it('shows the active cycle in both statistics and workload on its inclusive final day',()=>{
  vi.useFakeTimers();vi.setSystemTime(new Date(2026,11,2,23,59));vi.spyOn(db,'getCycles').mockReturnValue(cycles);
  const stats=renderToStaticMarkup(<StatisticsPage currentUser={admin}/>);
  expect(stats).toContain('value="november" selected=""');
  expect(stats).toContain('2026-11-03 ~ 2026-12-02');
  const workload=renderToStaticMarkup(<RadiographerWorkloadPage currentUser={admin}/>);
  expect(workload).toContain('value="2026-11" selected=""');
  expect(workload).toContain('2026/11/03 ~ 2026/12/02');
 });
 it('switches the initial workload selection when the next cycle starts',()=>{
  vi.useFakeTimers();vi.setSystemTime(new Date(2026,11,3,0,0));vi.spyOn(db,'getCycles').mockReturnValue(cycles);
  const workload=renderToStaticMarkup(<RadiographerWorkloadPage currentUser={admin}/>);
  expect(workload).toContain('value="2026-12" selected=""');
  expect(workload).toContain('2026/12/03 ~ 2026/12/31');
 });
 it('uses normalized values and exact ranges for production Chinese cycle names',()=>{
  vi.useFakeTimers();vi.setSystemTime(new Date(2027,0,30,12));
  vi.spyOn(db,'getCycles').mockReturnValue([
   {id:'january',name:'2027年第01週期',startDate:'2027-01-01',endDate:'2027-01-29'},
   {id:'february',name:'2027年第02週期',startDate:'2027-01-30',endDate:'2027-03-04'},
  ]);
  const html=renderToStaticMarkup(<RadiographerWorkloadPage currentUser={admin}/>);
  expect(html).toContain('value="2027-02" selected=""');
  expect(html).toContain('2027/01/30 ~ 2027/03/04');
 });
});
