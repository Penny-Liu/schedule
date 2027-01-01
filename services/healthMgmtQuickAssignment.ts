import type {HealthMgmtShift} from '../types';
import {hmLeaveTask,hmTaskDisplay} from './healthMgmtTaskDisplay';
export type HMQuickOptions={station:string;tasks:string[];leaveType:string;location:string;time:string};
/** The caller retains its reviewed revision and the person's home-campus settings. */
export function hmQuickAssignment(options:HMQuickOptions,existing?:HealthMgmtShift){
 const {station,tasks,leaveType,location,time}=options;
 if(!station&&!tasks.length&&!location&&!time)return {station:'',task:undefined,location:undefined,time:''};
 if(station==='假')return {station:'假',task:hmLeaveTask(leaveType,hmTaskDisplay(existing?.task).numbers.join(',')),location:undefined,time:''};
 const base=station||existing?.station||'';
 return {
  station:time?`${time} ${base.replace(/^\S*:\S*\s+/,'')}`.trim():base,
  task:station||tasks.length?tasks.join(',')||undefined:existing?.task,
  location:location||existing?.location,
  time:time?'':undefined,
 };
}
