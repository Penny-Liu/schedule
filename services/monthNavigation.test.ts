import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { db } from './store';
import { supabase } from './supabaseClient';
import { UserRole } from '../types';
vi.mock('./assistantService', () => ({fetchAssistantData: vi.fn(async()=>({}))}));
const store=db as any;
const original={user:store.currentUser,doctors:store.doctorShifts};
afterEach(()=>{vi.restoreAllMocks();vi.useRealTimers();store.currentUser=original.user;store.doctorShifts=original.doctors;store.loadedMonths.clear();store.statisticsCoverage.clear();});
describe('month navigation after loading historical data',()=>{
 it('keeps month changes from running destructive login initialization',()=>{
  const source=readFileSync(new URL('../pages/PhysicianSchedulePage.tsx',import.meta.url),'utf8');
  expect(source).not.toContain('db.initializeDataForUser(');
  expect(source).toContain('db.loadStatisticsRanges("doctor"');
 });
 it('reloads an old month after a module reset, and retains it on subsequent month returns',async()=>{
  vi.useFakeTimers();vi.setSystemTime(new Date('2026-12-10T04:00:00Z'));
  const actor={id:'month-test',role:UserRole.SYSTEM_ADMIN,permissions:[]};
  store.currentUser=actor;
  store.doctorShifts=[{id:'oct',date:'2026-10-31'}];
  store.loadedMonths.add('2026-10');
  vi.spyOn(store,'setupRealtimeSubscription').mockResolvedValue(undefined);
  vi.spyOn(store,'fetchPaginated').mockResolvedValue({data:[],error:null});
  vi.spyOn(store,'loadCloudScheduleData').mockResolvedValue(undefined);
  const query:any={select:vi.fn().mockReturnThis(),gte:vi.fn().mockReturnThis(),lte:vi.fn().mockResolvedValue({data:[],error:null})};
  vi.spyOn(supabase,'from').mockReturnValue(query);
  const fetch=vi.spyOn(store,'fetchDoctorShiftsByRange').mockResolvedValue({data:[],error:null});
  await db.initializeDataForUser(actor as any,true);
  expect(store.doctorShifts).toEqual([]);
  expect(store.loadedMonths.has('2026-10')).toBe(false);
  fetch.mockImplementation(async(start:string,end:string)=>({data:start<='2026-10-31'&&end>='2026-10-31'?[{id:'oct',date:'2026-10-31'}]:[],error:null}));
  await db.loadDataForMonth(2026,10,{requireComplete:true});
  await db.loadDataForMonth(2026,11,{requireComplete:true});
  await db.loadDataForMonth(2026,10,{requireComplete:true});
  await db.loadDataForMonth(2026,12,{requireComplete:true});
  await db.loadDataForMonth(2026,10,{requireComplete:true});
  expect(store.doctorShifts.filter((row:any)=>row.date==='2026-10-31')).toHaveLength(1);
  expect(fetch).toHaveBeenCalledTimes(3); // December is already complete from initialization; October/November load once.
 });
});
