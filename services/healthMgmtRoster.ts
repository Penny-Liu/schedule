import {hmLeaveTask} from './healthMgmtTaskDisplay';
import type {HealthMgmtStaff,HealthMgmtShift,RosterCycle} from '../types';
import {effectiveHMCycle,type HMPersonalCycle} from './healthMgmtPersonalCycles';
export const HM_DESIGNATION_ORDER:Record<string,number>={健管師:1,行政人員:2,營養師:3,醫檢師:4,藥師:5,麻護:6,醫務助理:7};
export function isHMHomeStaff(person:HealthMgmtStaff,campus:string){return campus==='全部'||!person.location||person.location==='全部'||person.location===campus;}
export function hmShiftCampus(shift:HealthMgmtShift,person:HealthMgmtStaff){return shift.location||(['北投','大直'].includes(person.location||'')?person.location:'未指定')!;}
export function sortHMStaff(staff:HealthMgmtStaff[],cycle?:RosterCycle){
 const order=cycle?.staffOrder||[];
 return [...staff].sort((a,b)=>{
  const designation=(HM_DESIGNATION_ORDER[a.designation||'']??999)-(HM_DESIGNATION_ORDER[b.designation||'']??999);
  const ai=order.indexOf(a.id),bi=order.indexOf(b.id);
  if(ai!==bi&&(ai>=0||bi>=0))return (ai<0?Infinity:ai)-(bi<0?Infinity:bi);
  return (a.displayOrder??999)-(b.displayOrder??999)||designation||a.name.localeCompare(b.name);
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

/** Missing assignment only, never an attendance/absence determination. */
export function selectHMUnscheduledStaff(staff:HealthMgmtStaff[],shifts:HealthMgmtShift[],campus:string,date:string,cycle?:RosterCycle){
 return sortHMStaff(staff.filter(person=>person.isActive!==false && !hmSundayOff(person,date) && isHMHomeStaff(person,campus) &&
  (!person.hireDate||person.hireDate<=date) && (!person.terminationDate||person.terminationDate>=date) &&
  (campus!=='大直'||!['醫檢師','藥師'].includes(person.designation||'')) &&
  !shifts.some(shift=>shift.userId===person.id&&shift.date===date&&shift.station?.trim()&&shift.station.trim()!=='未分配')
 ),cycle);
}

/** Home-campus Sunday default is a display fallback, never a stored shift. */
export function hmSundayOff(person:HealthMgmtStaff,date:string){
 return person.location==='大直' && person.isActive!==false && (!person.hireDate||person.hireDate<=date) &&
  (!person.terminationDate||person.terminationDate>=date) && new Date(date+'T12:00:00').getDay()===0;
}
export function effectiveHMDisplayShift(person:HealthMgmtStaff,date:string,shifts:HealthMgmtShift[]):HealthMgmtShift|undefined {
 const existing=shifts.find(s=>s.userId===person.id&&s.date===date);
 if(existing?.station?.trim()&&existing.station.trim()!=='未分配')return existing;
 if(hmSundayOff(person,date))return {...existing,id:`default-sunday:${person.id}:${date}`,userId:person.id,date,station:'假',task:hmLeaveTask('off',existing?.task||'')};
 return existing;
}

export const HM_STATION_ORDER=['H','HA','G','A','R','D','M','P'];
export function orderHMStations(stations:string[]){
 return [...stations].sort((a,b)=>{
  const ai=HM_STATION_ORDER.indexOf(a),bi=HM_STATION_ORDER.indexOf(b);
  return (ai<0?999:ai)-(bi<0?999:bi);
 });
}
/** Inherit only from earlier cycles at the same home campus; never mutate saved cycles. */
export function inheritHMCycleOrder(cycle:RosterCycle,cycles:RosterCycle[]):RosterCycle {
 if(cycle.staffOrder?.length)return cycle;
 const previous=cycles.filter(c=>c.id!==cycle.id&&c.location===cycle.location&&c.endDate<cycle.startDate&&c.staffOrder?.length)
  .sort((a,b)=>b.endDate.localeCompare(a.endDate))[0];
 return previous?{...cycle,staffOrder:[...previous.staffOrder!]}:cycle;
}
