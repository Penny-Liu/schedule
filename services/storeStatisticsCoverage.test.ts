import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from './store';
import { UserRole } from '../types';
const store = db as any;
const range = {startDate:'2026-10-27',endDate:'2026-11-30'};
const initial = {user: store.currentUser, shifts: store.shifts, doctors:store.doctorShifts, leaves:store.leaves, cloud:store.cloudScheduleEntries};
beforeEach(() => {
  store.statisticsCoverage.clear(); store.statisticsLoadQueue = Promise.resolve();
  store.currentUser = {id:'statistics-test',role:UserRole.SYSTEM_ADMIN,permissions:[]};
  store.shifts=[];store.doctorShifts=[];store.leaves=[];store.cloudScheduleEntries=[];
  vi.spyOn(store,'fetchPaginated').mockResolvedValue({data:[],error:null});
});
afterEach(() => {
  vi.restoreAllMocks();store.currentUser=initial.user;store.shifts=initial.shifts;store.doctorShifts=initial.doctors;
  store.leaves=initial.leaves;store.cloudScheduleEntries=initial.cloud;store.statisticsCoverage.clear();
});
describe('statistics-specific loading', () => {
  it('bypasses loaded month markers and shares concurrent doctor reads',async()=>{
    store.loadedMonths.add('2026-10');
    const fetch = vi.spyOn(store,'fetchDoctorShiftsByRange').mockResolvedValue({data:[{id:'oct',date:'2026-10-31'}],error:null});
    await Promise.all([db.loadStatisticsRanges('doctor',[range]),db.loadStatisticsRanges('doctor',[range])]);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith(range.startDate,range.endDate);
    expect(store.doctorShifts).toEqual([{id:'oct',date:'2026-10-31'}]);
    expect(store.fetchPaginated).not.toHaveBeenCalled();
    store.loadedMonths.delete('2026-10');
  });
  it('does not mark failed partial data complete; retries and fetches only the missing prefix',async()=>{
    const fetch = vi.spyOn(store,'fetchDoctorShiftsByRange')
      .mockResolvedValueOnce({data:[{id:'partial',date:'2026-11-01'}],error:{message:'network'}})
      .mockResolvedValue({data:[],error:null});
    const november = {startDate:'2026-11-01',endDate:'2026-11-30'};
    await expect(db.loadStatisticsRanges('doctor',[november])).rejects.toThrow('network');
    expect(store.doctorShifts).toEqual([]);
    await db.loadStatisticsRanges('doctor',[november]);
    await db.loadStatisticsRanges('doctor',[range]);
    expect(fetch.mock.calls.at(-1)).toEqual(['2026-10-27','2026-10-31']);
  });
  it('keeps radiographer coverage independent and bounds overlapping leaves',async()=>{
    vi.spyOn(store,'fetchDoctorShiftsByRange').mockResolvedValue({data:[],error:null});
    await db.loadStatisticsRanges('doctor',[range]);
    const shifts=vi.spyOn(store,'fetchShiftsByRange').mockResolvedValue({data:[{id:'work',date:'2026-10-27'}],error:null});
    await db.loadStatisticsRanges('radiographer',[range]);
    expect(shifts).toHaveBeenCalledTimes(1);
    const leafCall = store.fetchPaginated.mock.calls.find((call:any[])=>call[0]==='leaves');
    const query:any={gte:vi.fn().mockReturnThis(),lte:vi.fn().mockReturnThis(),order:vi.fn().mockReturnThis()};
    leafCall[1](query);
    expect(query.gte).toHaveBeenCalledWith('endDate',range.startDate);
    expect(query.lte).toHaveBeenCalledWith('startDate',range.endDate);
  });
  it('rejects old session results and removes deleted rows on forced refresh',async()=>{
    const fetch=vi.spyOn(store,'fetchDoctorShiftsByRange').mockResolvedValue({data:[{id:'work',date:'2026-10-31'}],error:null});
    await db.loadStatisticsRanges('doctor',[range]);
    fetch.mockResolvedValue({data:[],error:null});
    await db.loadStatisticsRanges('doctor',[range],true);
    expect(store.doctorShifts).toEqual([]);
    let finish:any;
    fetch.mockImplementation(()=>new Promise(resolve=>{finish=resolve;}));
    const pending=db.loadStatisticsRanges('doctor',[range],true);
    await vi.waitUntil(()=>typeof finish==='function');
    store.currentUser={id:'different',role:UserRole.SYSTEM_ADMIN};
    finish({data:[{id:'stale',date:'2026-10-31'}],error:null});
    await expect(pending).rejects.toThrow('登入已變更');
    expect(store.doctorShifts).toEqual([]);
  });
  it('preserves loaded October shifts when refreshing the current rolling window', async () => {
    store.doctorShifts = [{id:'historical',date:'2026-10-31'},{id:'deleted',date:'2026-11-15'}];
    vi.spyOn(store,'getWindowDates').mockReturnValue({startDate:'2026-11-01',endDate:'2027-06-30'});
    vi.spyOn(store,'fetchDoctorShiftsByRange').mockResolvedValue({data:[{id:'current',date:'2026-11-20'}],error:null});
    await db.refreshDoctorShifts();
    expect(store.doctorShifts.map((shift:any)=>shift.id)).toEqual(['historical','current']);
  });

});
