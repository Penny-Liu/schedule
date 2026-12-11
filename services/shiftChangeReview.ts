import {SPECIAL_ROLES,SYSTEM_OFF,type Shift} from '../types';
import {CONCURRENT_STATIONS,coversStation} from './radiographerConcurrentStations';
export function reviewRadiographerShift(shift:Shift,all:Shift[]=[]){
 const errors:string[]=[],warnings:string[]=[],roles=shift.specialRoles||[];
 const off=[SYSTEM_OFF,'OFF','SYSTEM_OFF'].includes(shift.station);
 if(!off){
  if(new Set(roles).size!==roles.length)errors.push('同一班表有重複任務，請先移除重複項目。');
  if(roles.includes(SPECIAL_ROLES.ASSIST)&&roles.includes(SPECIAL_ROLES.LATE))errors.push('同一人同日不可兼任輔班與晚班。');
  const primary=shift.station.includes('大直')?'大直':shift.station.includes('遠')?null:'北投';
  if(primary&&shift.supportLocation&&['北投','大直'].includes(shift.supportLocation)&&primary!==shift.supportLocation)warnings.push(`崗位屬於${primary}，但支援地點標記為${shift.supportLocation}，請確認當日實際院區。`);
  if(CONCURRENT_STATIONS.includes(shift.station as any)){
   const others=all.filter(s=>s.date===shift.date&&s.userId!==shift.userId&&coversStation(s,shift.station));
   if(others.length)warnings.push(`${shift.station} 當日已有 ${new Set(others.map(s=>s.userId)).size} 位同仁（含兼任），請確認是否為預期的共同作業／教學安排。`);
  }
 }
 return {errors,warnings};
}
export function validateRadiographerShiftBatch(shifts:Shift[]){
 const seen=new Set<string>();
 for(const shift of shifts){
  const key=JSON.stringify([shift.userId,shift.date]);
  if(seen.has(key))return `${shift.date} 同一人出現兩筆班表，請合併後再儲存。`;
  seen.add(key);
  const error=reviewRadiographerShift(shift).errors[0];
  if(error)return `${shift.date}：${error}`;
 }
 return '';
}
