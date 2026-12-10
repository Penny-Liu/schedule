import type { HealthMgmtShift, HealthMgmtStaff } from '../types';
export function hmTaskNames(tasks: string | string[] | undefined): string[] {
 return (Array.isArray(tasks) ? tasks : [tasks || '']).flatMap(task => task.split('@@')[0].split(/[,，、]/)).map(task => task.trim()).filter(Boolean);
}
export function hmSpecialTaskLabel(tasks: string | string[] | undefined): string {
 const names=hmTaskNames(tasks);
 return [names.includes('專案')?'專':'',names.includes('英文接待')?'英':''].filter(Boolean).join('／');
}
export function compareHmProjectLast(a: string | string[] | undefined, b: string | string[] | undefined): number {
 return Number(hmTaskNames(a).includes('專案')) - Number(hmTaskNames(b).includes('專案'));
}
export function hmProjectStaffForDate(date: string, shifts: HealthMgmtShift[], staff: HealthMgmtStaff[]) {
 const people=new Map(staff.map(person=>[person.id,person]));
 const found=new Map<string,{id:string;name:string;locations:string[];order:number}>();
 for(const shift of shifts){
  if(shift.date!==date || !hmTaskNames(shift.task).includes('專案'))continue;
  if(!shift.station || ['未分配','假','休','V','OFF','休假'].includes(shift.station) || shift.station.includes('休假'))continue;
  const person=people.get(shift.userId);
  if(!person || person.hireDate && date<person.hireDate || person.terminationDate && date>person.terminationDate || person.isActive===false && !person.terminationDate)continue;
  const entry=found.get(person.id)||{id:person.id,name:person.name,locations:[],order:person.displayOrder??999};
  const location=shift.location||(['北投','大直'].includes(person.location||'')?person.location!:'未指定');
  if(!entry.locations.includes(location))entry.locations.push(location);
  found.set(person.id,entry);
 }
 return [...found.values()].sort((a,b)=>a.order-b.order||a.name.localeCompare(b.name,'zh-Hant'));
}
