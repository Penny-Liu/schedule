import {DUTY_EXCHANGE_ROLES,getDutyTaskExchangeError,buildDutyTaskExchangeUpdates,type DutyTaskExchangeInput} from './dutyTaskExchange';
import {isEligibleLeaveSwapCandidate} from './leaveSwapCandidates';
import type {Shift,User} from '../types';
export function dutyExchangeInput(requestor:User,target:User,shifts:Shift[],startDate:string,returnDate:string,roleToSwap:string,targetRoleToSwap:string):DutyTaskExchangeInput {
 const find=(id:string,date:string)=>shifts.find(s=>s.userId===id&&s.date===date);
 return {requestor,target,startDate,returnDate,roleToSwap,targetRoleToSwap,requestorAtStart:find(requestor.id,startDate),targetAtStart:find(target.id,startDate),requestorAtReturn:find(requestor.id,returnDate),targetAtReturn:find(target.id,returnDate)};
}
export function reviewDutyExchange(input:DutyTaskExchangeInput){
 const error=getDutyTaskExchangeError(input);
 if(error)return {error,rows:[]};
 return {error:'',rows:buildDutyTaskExchangeUpdates(input).map(after=>{
  const before=[input.requestorAtStart,input.targetAtStart,input.requestorAtReturn,input.targetAtReturn].find(s=>s?.userId===after.userId&&s.date===after.date)!;
  return {userId:after.userId,date:after.date,station:after.station,before:before.specialRoles||[],after:after.specialRoles||[]};
 })};
}
export function explainDutyExchangeCandidate(requestor:User,target:User,shifts:Shift[],start:string,end:string,role:string){
 if(!isEligibleLeaveSwapCandidate(target,requestor.id,[start,end]))return '不在可交換的在職範圍，或不是可交換的放射師';
 const theirShift=shifts.find(s=>s.userId===target.id&&s.date===end);
 const roles=(theirShift?.specialRoles||[]).filter(r=>DUTY_EXCHANGE_ROLES.includes(r as typeof DUTY_EXCHANGE_ROLES[number]));
 if(!roles.length)return '第二個日期沒有可互換的任務';
 const errors=roles.map(r=>getDutyTaskExchangeError(dutyExchangeInput(requestor,target,shifts,start,end,role,r)));
 return errors.some(error=>!error)?'':Array.from(new Set(errors)).join('；');
}
