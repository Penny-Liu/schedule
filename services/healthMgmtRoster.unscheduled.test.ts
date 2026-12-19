import {expect,it} from 'vitest';
import {selectHMUnscheduledStaff} from './healthMgmtRoster';
import type {HealthMgmtStaff,HealthMgmtShift} from '../types';
const date='2026-12-18';
const staff=(id:string,extra:Partial<HealthMgmtStaff>={}):HealthMgmtStaff=>({id,name:id,isActive:true,location:'大直',...extra});
it('excludes leave, assigned staff, other campuses and employment dates outside the day',()=>{
 const people=[staff('empty'),staff('off'),staff('assigned'),staff('blank'),staff('other',{location:'北投'}),staff('inactive',{isActive:false}),staff('future',{hireDate:'2027-01-01'}),staff('ended',{terminationDate:'2026-12-17'}),staff('lab',{designation:'醫檢師'}),staff('pharmacy',{designation:'藥師'})];
 const shifts=[{userId:'off',date,station:'假'},{userId:'assigned',date,station:'H',location:'北投'},{userId:'blank',date,station:'未分配'}] as HealthMgmtShift[];
 expect(selectHMUnscheduledStaff(people,shifts,'大直',date).map(p=>p.id)).toEqual(['blank','empty']);
});
it('preserves cycle ordering and includes employment boundary dates',()=>{
 const people=[staff('a',{hireDate:date}),staff('b',{terminationDate:date})];
 expect(selectHMUnscheduledStaff(people,[],'大直',date,{staffOrder:['b','a']} as any).map(p=>p.id)).toEqual(['b','a']);
});

it('defaults Dazhi Sundays to off without storing rows, and preserves manual work',async()=>{
 const {effectiveHMDisplayShift}=await import('./healthMgmtRoster');
 const person=staff('a'); const sunday='2026-12-20'; const rows:HealthMgmtShift[]=[];
 expect(effectiveHMDisplayShift(person,sunday,rows)).toMatchObject({station:'假',task:'off'});expect(rows).toEqual([]);
 expect(selectHMUnscheduledStaff([person],rows,'大直',sunday)).toEqual([]);
 const manual={id:'manual',userId:person.id,date:sunday,station:'H',location:'北投'} as HealthMgmtShift;
 expect(effectiveHMDisplayShift(person,sunday,[manual])).toBe(manual);
 expect(effectiveHMDisplayShift({...person,location:'北投'},sunday,[]) ).toBeUndefined();
 expect(effectiveHMDisplayShift(person,'2026-12-19',[]) ).toBeUndefined();
});

it('retains old Sunday task-only annotations when applying the default off display',async()=>{
 const {effectiveHMDisplayShift}=await import('./healthMgmtRoster');
 const {hmTaskDisplay,hmLeaveTaskParts}=await import('./healthMgmtTaskDisplay');
 const person=staff('a'),date='2026-12-20';
 for(const station of ['', '未分配'])for(const number of ['0','1','12']){
  const row={id:'existing',userId:person.id,date,station,task:number,location:'北投'} as HealthMgmtShift;
  const shown=effectiveHMDisplayShift(person,date,[row])!;
  expect(shown).toMatchObject({station:'假',task:`off,${number}`,location:'北投'});
  expect(hmTaskDisplay(shown.task)).toEqual({numbers:[number],tasks:'off'});
  expect(hmLeaveTaskParts(shown.task,[])).toEqual({leave:'off',custom:number});
  expect(row).toMatchObject({id:'existing',station,task:number});
 }
});
