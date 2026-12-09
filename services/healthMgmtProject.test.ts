import {describe,it,expect} from 'vitest';
import {hmSpecialTaskLabel,hmProjectStaffForDate,compareHmProjectLast} from './healthMgmtProject';
import type {HealthMgmtShift,HealthMgmtStaff} from '../types';
const staff:HealthMgmtStaff[]=[{id:'a',name:'甲',isActive:true,location:'北投',displayOrder:1},{id:'b',name:'乙',isActive:true,location:'大直',displayOrder:2}];
const shift=(userId:string,task:string,extra:Partial<HealthMgmtShift>={}):HealthMgmtShift=>({id:Math.random().toString(),userId,task,date:'2026-12-09',station:'H',...extra});
describe('HM project tasks',()=>{
 it('recognizes multiple tasks and strips task metadata',()=>{
  expect(hmSpecialTaskLabel(['問1','專案@@備註'])).toBe('專');
  expect(hmSpecialTaskLabel('英文接待')).toBe('英');
  expect(hmSpecialTaskLabel('專案,英文接待')).toBe('專／英');
  expect(hmSpecialTaskLabel('非專案,問1')).toBe('');
 });
 it('keeps project staff after all other tasks including unlabelled tasks',()=>{
  const tasks=['專案','英文接待','', '問1,專案', '主控'];
  expect([...tasks].sort(compareHmProjectLast)).toEqual(['英文接待','','主控','專案','問1,專案']);
  expect(compareHmProjectLast(['主控','專案@@備註'],['未知任務'])).toBeGreaterThan(0);
 });
 it('uses shift campus and deduplicates by person per date',()=>{
  const result=hmProjectStaffForDate('2026-12-09',[shift('a','問1,專案'),shift('a','專案',{location:'大直'}),shift('b','專案'),shift('a','英文接待')],staff);
  expect(result.map(r=>r.name)).toEqual(['甲','乙']);expect(result[0].locations).toEqual(['北投','大直']);
 });
 it('excludes wrong dates, leave, missing people and outside employment dates',()=>{
  expect(hmProjectStaffForDate('2026-12-09',[shift('a','專案',{date:'2026-12-08'}),shift('b','專案',{station:'休'}),shift('unknown','專案')],staff)).toEqual([]);
  expect(hmProjectStaffForDate('2026-12-09',[shift('a','專案')],[{...staff[0],terminationDate:'2026-12-08'}])).toEqual([]);
 });
});
