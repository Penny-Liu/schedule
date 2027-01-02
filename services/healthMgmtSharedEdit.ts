import type {HealthMgmtShift,HealthMgmtStaff} from '../types';
import {isHMWorkingStation} from './healthMgmtAttendance';
const campuses=['北投','大直'];
export function hmSharedWorkplace(shift:Pick<HealthMgmtShift,'task'|'location'>|undefined){
 return shift?.location || shift?.task?.split('@@')[1] || '';
}
export function hmSharedEditReview(person:HealthMgmtStaff|undefined,date:string,editorCampus:string,before:HealthMgmtShift|undefined,after:Pick<HealthMgmtShift,'station'|'task'|'location'>){
 if(person?.location!=='全部')return '';
 const oldCampus=hmSharedWorkplace(before),newCampus=hmSharedWorkplace(after);
 const hasAssignment=!!before?.station?.trim()&&before.station.trim()!=='未分配';
 const cross=(hasAssignment&&(!oldCampus||!newCampus||oldCampus!==newCampus||campuses.includes(editorCampus)&&oldCampus!==editorCampus)) ||
  (campuses.includes(editorCampus)&&isHMWorkingStation(after.station)&&!!newCampus&&newCampus!==editorCampus);
 if(!cross)return '';
 const describe=(shift:Pick<HealthMgmtShift,'station'|'task'|'location'>|undefined)=>shift?.station?
  `${hmSharedWorkplace(shift)||'院區未標記'}｜${shift.station}｜${shift.task?.split('@@')[0]||'無任務'}`:'未排班／清除';
 return `${person.name} 是北投／大直共用人員。\n${date}\n您目前由「${editorCampus}」編輯。\n\n原安排：${describe(before)}\n調整為：${describe(after)}\n\n此修改會影響兩院區共用的當日班表，請先確認已與另一院區協調。\n若其他主管已更新，系統仍會拒絕舊版本覆寫。\n\n確認調整嗎？`;
}
export function hmSharedDefaultLocation(person:HealthMgmtStaff|undefined,station:string,location:string|undefined,before:HealthMgmtShift|undefined,editorCampus:string){
 if(person?.location!=='全部'||!isHMWorkingStation(station))return location;
 return location||hmSharedWorkplace(before)||(campuses.includes(editorCampus)?editorCampus:undefined);
}
