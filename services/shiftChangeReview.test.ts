import {expect,it} from 'vitest';
import {reviewRadiographerShift,validateRadiographerShiftBatch} from './shiftChangeReview';
import {db} from './store';
import type {Shift} from '../types';
const shift:Shift={id:'a',userId:'a',date:'2026-12-15',station:'CT',specialRoles:[]};
it('blocks duplicate tasks, assist+late and duplicate daily rows before optimistic writes',async()=>{
 const before=[...db.shifts];const invalid={...shift,specialRoles:['輔班','晚班']};
 expect(reviewRadiographerShift(invalid).errors.join()).toContain('輔班');
 expect(validateRadiographerShiftBatch([shift,shift])).toContain('兩筆班表');
 expect(reviewRadiographerShift({...shift,specialRoles:['開機','開機']}).errors.join()).toContain('重複');
 expect((await db.upsertShift(invalid)).error).toBeTruthy();expect((await db.upsertShifts([shift,shift])).error).toBeTruthy();expect(db.shifts).toEqual(before);
});
it('warns on shared stations and conflicting location tags without blocking legitimate teaching',()=>{
 const result=reviewRadiographerShift({...shift,supportLocation:'大直'},[{...shift,id:'b',userId:'b'}]);
 expect(result.errors).toEqual([]);expect(result.warnings).toHaveLength(2);
 expect(reviewRadiographerShift({...shift,specialRoles:['開機','輔班']}).errors).toEqual([]);
});
it('does not block off-day cleanup on legacy duties',()=>expect(reviewRadiographerShift({...shift,station:'休假',specialRoles:['輔班','晚班']}).errors).toEqual([]));
