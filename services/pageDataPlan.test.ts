import {describe,it,expect} from 'vitest';
import {pageDataPlan,pageDateWindow,workloadMonthFilter,landingPage,dataUserKey,visibleMonthKeys} from './pageDataPlan';
import {UserRole,PERMISSIONS as P,type User,type SystemSettings} from '../types';
const admin={id:'admin',role:UserRole.SYSTEM_ADMIN,permissions:[]} as User;
const settings={cycles:[{id:'c',name:'週期',startDate:'2026-10-31',endDate:'2026-11-30'}],healthMgmtCycles:[]} as SystemSettings;
describe('page-specific data scope',()=>{
 it('does not load other modules simply because an administrator can access them',()=>{
  expect(pageDataPlan(admin,'health_mgmt')).toMatchObject({hm:true,hmStaff:true,radio:false,doctorShifts:false,workloads:false,meeting:false,gene:false,cloud:false});
  expect(pageDataPlan(admin,'meeting_room')).toMatchObject({meeting:true,hm:false,radio:false,doctorShifts:false,workloads:false,gene:false});
  expect(Object.values(pageDataPlan(admin,'settings')).some(Boolean)).toBe(false);
 });
 it('keeps physician cross-department support dependencies without loading full other modules',()=>{
  expect(pageDataPlan(admin,'physician_schedule')).toMatchObject({doctors:true,doctorShifts:true,radio:false,radioSupport:true,hm:false,hmSupport:true,hmStaff:true,workloads:false});
 });
 it('does not grant module permissions through navigation',()=>{
  expect(pageDataPlan({id:'v',role:UserRole.VIEWER,permissions:[P.VIEW_PHYSICIAN]} as User,'statistics').workloads).toBe(false);
  expect(pageDataPlan({id:'v',role:UserRole.VIEWER,permissions:[]} as User,'gene').gene).toBe(false);
 });
 it('keeps the same landing pages and scopes cache identity by account and permissions',()=>{
  expect(landingPage({...admin,role:UserRole.HM_STAFF})).toBe('health_mgmt');
  expect(landingPage({...admin,role:UserRole.FINANCE})).toBe('doctor_statistics');
  expect(dataUserKey(admin)).not.toBe(dataUserKey({...admin,permissions:[P.VIEW_HEALTH_MGMT]}));
 });
 it('loads the full overlapping cycle without reading the next six months',()=>{
  expect(pageDateWindow(2026,11,'dashboard',settings)).toMatchObject({startDate:'2026-10-31',endDate:'2026-11-30'});
  expect(pageDateWindow(2026,11,'physician_schedule',settings)).toMatchObject({startDate:'2026-11-01',endDate:'2026-11-30'});
  expect(pageDateWindow(2026,11,'leave',settings)).toMatchObject({startDate:'2026-10-01',endDate:'2027-05-31'});
 });
 it('matches only requested workload month/year pairs, including New Year',()=>{
  expect(workloadMonthFilter('2026-12','2027-01')).toBe('and(year.eq.2026,month.eq.12),and(year.eq.2027,month.eq.1)');
  expect(workloadMonthFilter('2026-11','2026-11')).toBe('and(year.eq.2026,month.eq.11)');
  expect(()=>workloadMonthFilter('2026-13','2027-01')).toThrow();
 });
});

describe('visible calendar range loading',()=>{
 it('includes both months when a week straddles New Year',()=>{
  expect(visibleMonthKeys('2026-12-28','2027-01-03')).toEqual(['2026-12','2027-01']);
  expect(visibleMonthKeys('2026-12-01','2026-12-31')).toEqual(['2026-12']);
 });
 it('rejects invalid and reversed visible dates',()=>{
  expect(()=>visibleMonthKeys('2026-02-30','2026-03-03')).toThrow();
  expect(()=>visibleMonthKeys('2027-01-03','2026-12-28')).toThrow();
 });
});
