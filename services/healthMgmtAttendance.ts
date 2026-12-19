import type {HealthMgmtShift,HealthMgmtStaff} from '../types';
export function isHMWorkingStation(value:string|undefined){
 const station=(value||'').trim().replace(/^\S*:\S*\s+/, '');
 return !!station && !/^(?:假|休|V|E|補|病|特|外|OFF|休假|未分配)(?:$|[\s（(])/.test(station);
}
/** Count distinct scheduled working dates; task text alone never proves attendance. */
export function countHMWorkingDays(shifts:HealthMgmtShift[],person:Pick<HealthMgmtStaff,'id'|'hireDate'|'terminationDate'>,dates:string[]){
 const visible=new Set(dates);
 return new Set(shifts.filter(shift=>shift.userId===person.id&&visible.has(shift.date)&&
  (!person.hireDate||shift.date>=person.hireDate)&&(!person.terminationDate||shift.date<=person.terminationDate)&&
  isHMWorkingStation(shift.station)).map(shift=>shift.date)).size;
}
