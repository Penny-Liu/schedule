import { describe, expect, it } from "vitest";
import { Shift } from "../types";
import { coversStation, normalizeConcurrentRoles, uniqueDailyShifts } from "./radiographerConcurrentStations";
import { calculateDailyLoadRate } from "../pages/DashboardPage";
const makeShift = (station: string, roles: string[]): Shift => ({id:'s1',userId:'u1',date:'2026-11-14',station,specialRoles:roles});
describe('radiographer concurrent stations', () => {
  it.each([['MR3T','CT'],['BMD/DX','US3'],['CT','US4']])('%s can cover %s while keeping one assignment', (main, secondary) => {
    const shift = makeShift(main, [`兼${secondary}`]);
    expect(coversStation(shift, main)).toBe(true);
    expect(coversStation(shift, secondary)).toBe(true);
    expect(shift.station).toBe(main);
    expect(uniqueDailyShifts([shift, {...shift,id:'duplicate'}],shift.date)).toHaveLength(1);
  });
  it('drops concurrent assignments when moved off clinical work and removes self-assignment', () => {
    expect(normalizeConcurrentRoles('休假',['兼CT','排班'])).toEqual(['排班']);
    expect(normalizeConcurrentRoles('CT',['兼CT','兼US4','兼US4'])).toEqual(['兼US4']);
    expect(coversStation(makeShift('休假',['兼CT']), 'CT')).toBe(false);
  });
  it('uses exactly the same actual supply with or without concurrent stations, including duplicate records', () => {
    const shift = makeShift('MR3T', []);
    const user = {id:'u1',name:'測試',capabilities:['MR3T','CT','US4']} as any;
    const base = calculateDailyLoadRate(shift.date,'beitou',[shift],[user],{});
    expect(base.supply).toBe(48);
    const concurrent = {...shift,specialRoles:['兼CT','兼US4']};
    expect(calculateDailyLoadRate(shift.date,'beitou',[concurrent],[user],{})).toEqual(base);
    expect(calculateDailyLoadRate(shift.date,'beitou',[concurrent,{...concurrent,id:'dup'}],[user],{})).toEqual(base);
  });
});

it('covers assistant work while retaining the main station, hours and single-person supply',async()=>{
 const {canCoverAssistant,isExamStation}=await import('./radiographerConcurrentStations');
 const shift={...makeShift('CT',[]),workTime:'08:00-16:00'};
 const user={id:'u1',name:'甲',role:'RADIOGRAPHER_STAFF',isActive:true,capabilities:['CT']} as any;
 expect(canCoverAssistant(shift,user,shift.date)).toBe(true);
 const covered={...shift,specialRoles:['兼助理']};
 expect(coversStation(covered,'助理')).toBe(true);expect(isExamStation('助理')).toBe(false);
 expect(covered.station).toBe('CT');expect(covered.workTime).toBe(shift.workTime);
 expect(calculateDailyLoadRate(shift.date,'beitou',[covered],[user],{})).toEqual(calculateDailyLoadRate(shift.date,'beitou',[shift],[user],{}));
 expect(normalizeConcurrentRoles('休假',['兼助理'])).toEqual([]);
 expect(normalizeConcurrentRoles('行政',['兼助理','兼CT'])).toEqual(['兼助理']);
 expect(coversStation({...covered,specialRoles:[]},'助理')).toBe(false);
});
it('does not offer assistant cover for leave, unassigned, other departments or inactive dates',async()=>{
 const {canCoverAssistant}=await import('./radiographerConcurrentStations');
 const user={id:'u1',role:'RADIOGRAPHER_STAFF',isActive:true} as any;
 for(const station of ['休假','OFF','未分配',''])expect(canCoverAssistant(makeShift(station,[]),user,'2026-11-14')).toBe(false);
 const shift=makeShift('MR3T',[]);
 for(const change of [{isActive:false},{hireDate:'2026-12-01'},{resignationDate:'2026-11-14'},{role:'HM_STAFF',isRadiographer:false},{isRadiographer:false}])expect(canCoverAssistant(shift,{...user,...change},shift.date)).toBe(false);
 expect(canCoverAssistant(shift,user,'2026-11-15')).toBe(false);
 expect(canCoverAssistant(undefined,user,shift.date)).toBe(false);
});
