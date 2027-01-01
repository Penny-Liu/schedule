import {expect,it} from 'vitest';
import {hmQuickAssignment,type HMQuickOptions} from './healthMgmtQuickAssignment';
import {hmShiftPatch} from './departmentShiftWrites';
import {countHMWorkingDays,isHMWorkingStation} from './healthMgmtAttendance';
import type {HealthMgmtShift} from '../types';
const options:HMQuickOptions={station:'H',tasks:['問診'],leaveType:'',location:'',time:''};
const existing={id:'s',userId:'staff',date:'2027-01-01',station:'H',task:'主控,17',location:'大直',time:'08:30-17:30',revision:'v1'} as HealthMgmtShift;
it('stores leave type as task, preserves numeric annotations, and clears workplace/time',()=>{
 const assignment=hmQuickAssignment({...options,station:'假',leaveType:'特休',location:'北投',time:'07:30-15:30'},existing);
 expect(assignment).toEqual({station:'假',task:'特休,17',location:undefined,time:''});
 expect(hmShiftPatch({...existing,...assignment})).toEqual({station:'假',task:'特休,17',time:null});
 expect(countHMWorkingDays([{...existing,...assignment}],{id:'staff'},[existing.date])).toBe(0);expect(isHMWorkingStation(assignment.station)).toBe(false);
});
it('supports configured leave labels and off without requiring a normal work task',()=>{
 expect(hmQuickAssignment({...options,station:'假',leaveType:'off'}).task).toBe('off');expect(hmQuickAssignment({...options,station:'假',leaveType:''}).task).toBeUndefined();
});
it('saves the work location separately and does not alter the staff home campus',()=>{
 const person={id:'staff',location:'大直'};const assignment=hmQuickAssignment({...options,location:'北投'},existing);
 expect(assignment.location).toBe('北投');expect(hmShiftPatch({...existing,...assignment}).task).toBe('問診@@北投');expect(person.location).toBe('大直');expect(existing.revision).toBe('v1');
 expect(hmQuickAssignment(options,existing).location).toBe('大直');
});
it('can update only location while retaining the original station and tasks',()=>{
 const assignment=hmQuickAssignment({...options,station:'',tasks:[],location:'北投'},existing);
 expect(assignment.station).toBe(existing.station);expect(assignment.task).toBe(existing.task);expect(assignment.location).toBe('北投');expect(assignment.time).toBeUndefined();
});
it('does not duplicate an embedded time and explicitly clears the old separate time field',()=>{
 const assignment=hmQuickAssignment({...options,station:'',tasks:[],time:'07:30-15:30'},{...existing,station:'08:30-17:30 H'});
 expect(assignment.station).toBe('07:30-15:30 H');expect(assignment.time).toBe('');
});
it('clear removes all assignment fields rather than leaving a location-only record',()=>{
 expect(hmQuickAssignment({...options,station:'',tasks:[]},existing)).toEqual({station:'',task:undefined,location:undefined,time:''});
});
