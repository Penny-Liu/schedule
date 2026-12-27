import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {db} from './store';
import {UserRole,PERMISSIONS} from '../types';
const store=db as any;
const before={user:store.currentUser,shifts:store.healthMgmtShifts};
const range={startDate:'2026-11-30',endDate:'2026-12-03'};
beforeEach(()=>{
 store.currentUser={id:'hm',role:UserRole.HM_STAFF,healthMgmtLocation:'大直',permissions:[PERMISSIONS.VIEW_HEALTH_MGMT]};
 store.healthMgmtShifts=[];store.statisticsCoverage.clear();store.statisticsLoadQueue=Promise.resolve();
 vi.spyOn(store,'fetchHealthMgmtShiftsByRange').mockResolvedValue({data:[],error:null});
 vi.spyOn(store,'fetchDoctorShiftsByRange').mockResolvedValue({data:[],error:null});
});
afterEach(()=>{vi.restoreAllMocks();store.currentUser=before.user;store.healthMgmtShifts=before.shifts;store.statisticsCoverage.clear();store.loadedMonths.delete('2026-11');});
describe('health management statistics complete range loading',()=>{
 it('loads only health management shifts and bypasses rolling month markers',async()=>{
  store.loadedMonths.add('2026-11');
  store.fetchHealthMgmtShiftsByRange.mockResolvedValue({data:[{id:'a',userId:'p',date:'2026-11-30',station:'H',task:'專案@@北投'}],error:null});
  await Promise.all([db.loadStatisticsRanges('healthMgmt',[range]),db.loadStatisticsRanges('healthMgmt',[range])]);
  expect(store.fetchHealthMgmtShiftsByRange).toHaveBeenCalledTimes(1);
  expect(store.fetchDoctorShiftsByRange).not.toHaveBeenCalled();
  expect(store.healthMgmtShifts[0]).toMatchObject({task:'專案',location:'北投'});
 });
 it('does not accept partial reads and retries after failure',async()=>{
  store.fetchHealthMgmtShiftsByRange.mockResolvedValueOnce({data:[{id:'partial'}],error:{message:'network'}});
  await expect(db.loadStatisticsRanges('healthMgmt',[range])).rejects.toThrow('未完整載入');
  expect(store.healthMgmtShifts).toEqual([]);
  await db.loadStatisticsRanges('healthMgmt',[range]);
  expect(store.fetchHealthMgmtShiftsByRange).toHaveBeenCalledTimes(2);
 });
 it('refreshes deleted shifts while preserving data outside the requested cycle',async()=>{
  store.healthMgmtShifts=[{id:'old',date:'2026-10-31'},{id:'deleted',date:'2026-12-01'}];
  await db.loadStatisticsRanges('healthMgmt',[range],true);
  expect(store.healthMgmtShifts).toEqual([{id:'old',date:'2026-10-31'}]);
 });
 it('rejects a result after the account campus restriction changes',async()=>{
  let finish:any;
  store.fetchHealthMgmtShiftsByRange.mockImplementation(()=>new Promise(resolve=>{finish=resolve;}));
  const pending=db.loadStatisticsRanges('healthMgmt',[range]);
  await vi.waitUntil(()=>typeof finish==='function');
  store.currentUser={...store.currentUser,healthMgmtLocation:'北投'};
  finish({data:[{id:'stale',date:'2026-12-01'}],error:null});
  await expect(pending).rejects.toThrow('登入已變更');
  expect(store.healthMgmtShifts).toEqual([]);
 });
});
