import type {HealthMgmtStaff,HealthMgmtShift,RosterCycle} from '../types';
import {effectiveHMCycle,type HMPersonalCycle} from './healthMgmtPersonalCycles';
export const HM_DESIGNATION_ORDER:Record<string,number>={健管師:1,行政人員:2,營養師:3,醫檢師:4,藥師:5,麻護:6,醫務助理:7};
export function isHMHomeStaff(person:HealthMgmtStaff,campus:string){return campus==='全部'||!person.location||person.location==='全部'||person.location===campus;}
export function hmShiftCampus(shift:HealthMgmtShift,person:HealthMgmtStaff){return shift.location||(['北投','大直'].includes(person.location||'')?person.location:'未指定')!;}
export function sortHMStaff(staff:HealthMgmtStaff[],cycle?:RosterCycle){
 const order=cycle?.staffOrder||[];
 return [...staff].sort((a,b)=>{
  const designation=(HM_DESIGNATION_ORDER[a.designation||'']??999)-(HM_DESIGNATION_ORDER[b.designation||'']??999);
  if(designation)return designation;
  const ai=order.indexOf(a.id),bi=order.indexOf(b.id);
  if(ai!==bi&&(ai>=0||bi>=0))return (ai<0?Infinity:ai)-(bi<0?Infinity:bi);
  return (a.displayOrder??999)-(b.displayOrder??999)||a.name.localeCompare(b.name);
 });
}
/** Shared by schedule, statistics and personal-cycle settings. Location is the home campus, not today's workplace. */
export function selectHMPeriodStaff(staff:HealthMgmtStaff[],shifts:HealthMgmtShift[],campus:string,start:string,end:string,cycle?:RosterCycle,records:HMPersonalCycle[]=[]){
 return sortHMStaff(staff.filter(person=>{
  if(person.isActive===false)return false;
  const home=isHMHomeStaff(person,campus);
  const effective=home&&cycle&&(campus==='北投'||campus==='大直')?effectiveHMCycle(person,cycle,campus,records):{startDate:start,endDate:end};
  if(person.hireDate&&person.hireDate>effective.endDate||person.terminationDate&&person.terminationDate<effective.startDate)return false;
  return home||shifts.some(s=>s.userId===person.id&&s.date>=effective.startDate&&s.date<=effective.endDate&&(!person.hireDate||s.date>=person.hireDate)&&(!person.terminationDate||s.date<=person.terminationDate)&&hmShiftCampus(s,person)===campus);
 }),cycle);
}
