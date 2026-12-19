import {expect,it} from 'vitest';
import {countHMWorkingDays,isHMWorkingStation} from './healthMgmtAttendance';
import type {HealthMgmtShift} from '../types';
it('excludes leave regardless of tasks, workplace and embedded work time',()=>{
 for(const station of ['假','07:30-15:30 假','休','OFF','休假','未分配','病',''])expect(isHMWorkingStation(station)).toBe(false);
 for(const station of ['H','HA','G','A','R','D','M','P','07:30-15:30 H'])expect(isHMWorkingStation(station)).toBe(true);
});
it('counts each working date once in the visible period and employment range',()=>{
 const rows=[{userId:'a',date:'2026-12-01',station:'假',task:'供餐',location:'北投'},{userId:'a',date:'2026-12-02',station:'H'},{userId:'a',date:'2026-12-02',station:'H',task:'問診'},{userId:'a',date:'2026-12-03',station:'',task:'主控'},{userId:'b',date:'2026-12-04',station:'H'},{userId:'a',date:'2026-12-05',station:'H'}] as HealthMgmtShift[];
 expect(countHMWorkingDays(rows,{id:'a'},['2026-12-01','2026-12-02','2026-12-03','2026-12-04'])).toBe(1);
 expect(countHMWorkingDays(rows,{id:'a',terminationDate:'2026-12-01'},['2026-12-01','2026-12-02'])).toBe(0);
});
