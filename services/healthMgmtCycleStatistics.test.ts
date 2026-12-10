import {describe,it,expect} from 'vitest';
import type {HealthMgmtStaff,HealthMgmtShift,RosterCycle} from '../types';
import {calculateHMCycleStatistics} from './healthMgmtCycleStatistics';
import {selectHMPeriodStaff} from './healthMgmtRoster';
import type {HMPersonalCycle} from './healthMgmtPersonalCycles';
const cycle:RosterCycle={id:'d',name:'第12週期',location:'大直',startDate:'2026-11-30',endDate:'2026-12-03',staffOrder:['b','a']};
const person=(id:string,extra:Partial<HealthMgmtStaff>={}):HealthMgmtStaff=>({id,name:id,isActive:true,designation:'健管師',location:'大直',...extra});
const shift=(id:string,date:string,extra:Partial<HealthMgmtShift>={}):HealthMgmtShift=>({id,userId:'a',date,station:'H',location:'大直',...extra});
const calc=(people:HealthMgmtStaff[],rows:HealthMgmtShift[],scope:'person'|'campus'='person',records:HMPersonalCycle[]=[])=>calculateHMCycleStatistics(people,rows,['H','G','R'],[],[],'大直',cycle,records,scope);
describe('health management cycle workload and home-campus membership',()=>{
 it('keeps the schedule order and excludes staff whose employment does not overlap the period',()=>{
  const people=[person('a'),person('left',{terminationDate:'2026-11-29'}),person('b'),person('inactive',{isActive:false}),person('future',{hireDate:'2026-12-04'})];
  expect(calc(people,[]).map(r=>r.staff.id)).toEqual(['b','a']);
  expect(selectHMPeriodStaff(people,[],'大直',cycle.startDate,cycle.endDate,cycle).map(p=>p.id)).toEqual(['b','a']);
 });
 it('uses home-campus personal dates but includes cross-campus project days in full-person totals',()=>{
  const records=[{staff_id:'a',campus:'大直',cycle_id:'d',start_date:'2026-11-29',end_date:'2026-12-02',memo:'主管跨院'}] as HMPersonalCycle[];
  const rows=[shift('1','2026-11-29',{location:'北投',task:'專案'}),shift('2','2026-11-30',{task:'問1'}),shift('3','2026-12-02',{location:'北投',task:'專案'}),shift('4','2026-12-03')];
  const result=calc([person('a')],rows,'person',records)[0];
  expect(result).toMatchObject({total:3,weekday:2,holidayCount:1,campusCounts:{北投:2,大直:1},effective:{customized:true,startDate:'2026-11-29',endDate:'2026-12-02'}});
  expect(result.staff.location).toBe('大直');
  expect(calc([person('a')],rows,'campus',records)[0].total).toBe(1);
 });
 it('keeps visiting staff support-only and does not borrow foreign personal periods',()=>{
  const rows=[shift('1','2026-11-30'),shift('2','2026-12-01',{location:'北投'})];
  const result=calc([person('a',{location:'北投'})],rows)[0];
  expect(result).toMatchObject({total:1,allCampuses:false,campusCounts:{大直:1,北投:0}});
  expect(calc([person('a',{location:'北投'})],[rows[1]])).toEqual([]);
 });
 it('merges front/back/outside flow once per day, and excludes endoscopy and unrelated tasks or notes',()=>{
  const rows=[shift('1','2026-11-30',{task:'前流,後流,外流動'}),shift('2','2026-12-01',{station:'07:30-15:30 H',task:'後流'}),shift('3','2026-12-02',{station:'G',task:'外流動,前流'}),shift('4','2026-12-03',{task:'流動,洗流,非前流'})];
  expect(calc([person('a')],rows)[0].roleCounts['外流動']).toBe(2);
  expect(calc([person('a')],[shift('5','2026-12-01',{task:'問診@@前流'})])[0].roleCounts['外流動']).toBe(0);
 });
 it('deduplicates workdays and roles and never counts leave tasks as work',()=>{
  const rows=[shift('1','2026-11-30',{task:'輔控,外流動'}),shift('dup','2026-11-30',{task:'輔控,前流'}),shift('2','2026-12-01',{station:'假',task:'前流,主控'}),shift('3','2026-12-02',{station:'休',task:'主控'}),shift('4','2026-12-03',{station:'',task:'外流動'})];
  expect(calc([person('a')],rows)[0]).toMatchObject({total:1,counts:{H:1},roleCounts:{輔控:1,主控:0,外流動:1}});
 });
 it('clips work to hire and termination dates and uses home campus for unmarked shifts',()=>{
  const rows=[shift('1','2026-11-30'),shift('2','2026-12-01',{location:undefined}),shift('3','2026-12-02'),shift('4','2026-12-03')];
  expect(calc([person('a',{hireDate:'2026-12-01',terminationDate:'2026-12-02'})],rows)[0]).toMatchObject({total:2,campusCounts:{大直:2}});
 });
 it('keeps same-day conflicting workplaces visible instead of doubling the total',()=>{
  const result=calc([person('a')],[shift('1','2026-11-30'),shift('2','2026-11-30',{location:'北投'})])[0];
  expect(result.total).toBe(1);expect(result.campusCounts['未指定']).toBe(1);
 });
});
