import {expect,it} from 'vitest';
import {hmTaskDisplay} from './healthMgmtTaskDisplay';
it('shows custom numeric annotations separately without mistaking task codes for rotation numbers',()=>{
 expect(hmTaskDisplay('問1,供餐,12')).toEqual({numbers:['12'],tasks:'問1、供餐'});
 expect(hmTaskDisplay('3')).toEqual({numbers:['3'],tasks:''});
 expect(hmTaskDisplay('問2,抽1,營3')).toEqual({numbers:[],tasks:'問2、抽1、營3'});
 expect(hmTaskDisplay('off')).toEqual({numbers:[],tasks:'off'});
 expect(hmTaskDisplay(undefined)).toEqual({numbers:[],tasks:''});
});

it('round-trips off and numeric custom annotations without mixing the leave type',async()=>{
 const {hmLeaveTaskParts,hmLeaveTask}=await import('./healthMgmtTaskDisplay');
 const saved=hmLeaveTask('off','12');
 expect(saved).toBe('off,12');
 expect(hmTaskDisplay(saved)).toEqual({numbers:['12'],tasks:'off'});
 expect(hmLeaveTaskParts(saved,['V','病'])).toEqual({leave:'off',custom:'12'});
 expect(hmLeaveTaskParts('病,23',['V','病'])).toEqual({leave:'病',custom:'23'});
 expect(hmLeaveTaskParts('5',['V','病'])).toEqual({leave:'',custom:'5'});
 expect(hmLeaveTask('off','12,12')).toBe('off,12');
});
