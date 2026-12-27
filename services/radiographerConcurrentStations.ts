import { Shift, StationDefault,UserRole,type User } from "../types";

export const CONCURRENT_STATIONS = [
  StationDefault.MR3T, StationDefault.MR1_5T,
  StationDefault.CT, StationDefault.US1, StationDefault.US2,
  StationDefault.US3, StationDefault.US4, StationDefault.BMD_DX,
];
export const CONCURRENT_ASSIGNMENTS=[...CONCURRENT_STATIONS,StationDefault.ASSISTANT];
export function hasWorkingPrimary(station:string){
 const value=station.trim();
 return !!value&&!['休假','假','休','OFF','SYSTEM_OFF','未分配','未排班','V'].includes(value.toUpperCase())&&!/^休假[（(\s]/.test(value);
}
export function canCoverAssistant(shift:Shift|undefined,user:User|undefined,date:string){
 return !!shift&&!!user&&shift.userId===user.id&&shift.date===date&&hasWorkingPrimary(shift.station)&&shift.station!==StationDefault.ASSISTANT&&
  user.isActive!==false&&(!user.hireDate||user.hireDate<=date)&&(!user.resignationDate||date<user.resignationDate)&&
  user.isRadiographer!==false&&user.role!==UserRole.RADIOGRAPHER_ASSISTANT&&(user.isRadiographer===true||[UserRole.RADIOGRAPHER_STAFF,UserRole.SUPERVISOR].includes(user.role));
}
export const concurrentRole = (station: string) => `兼${station}`;
export const isConcurrentRole = (role: string) =>
  CONCURRENT_ASSIGNMENTS.some((station) => concurrentRole(station) === role);
export const isExamStation = (station: string) => CONCURRENT_STATIONS.includes(station as StationDefault);
export const coversStation = (shift: Pick<Shift, "station" | "specialRoles">, station: string) =>
  shift.station === station || ((station===StationDefault.ASSISTANT?hasWorkingPrimary(shift.station):(isExamStation(shift.station) || /遠班|遠距/.test(shift.station))&&isExamStation(station)) &&
    (shift.specialRoles || []).includes(concurrentRole(station)));
export const normalizeConcurrentRoles = (station: string, roles: string[]) =>
  [...new Set(roles)].filter((role) => !isConcurrentRole(role) ||
    ((role===concurrentRole(StationDefault.ASSISTANT)?hasWorkingPrimary(station):(isExamStation(station) || /遠班|遠距/.test(station))) && role !== concurrentRole(station)));

// Capacity always comes from the original daily assignments, never station display rows.
export function uniqueDailyShifts(shifts: Shift[], date: string): Shift[] {
  return [...new Map(shifts.filter((shift) => shift.date === date)
    .map((shift) => [shift.userId, shift])).values()];
}
