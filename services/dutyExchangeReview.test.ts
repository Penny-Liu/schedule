import {expect,it} from 'vitest';
import {dutyExchangeInput,reviewDutyExchange,explainDutyExchangeCandidate} from './dutyExchangeReview';
import {UserRole,type User,type Shift} from '../types';
const a={id:'a',name:'甲',role:UserRole.RADIOGRAPHER_STAFF,isRadiographer:true,capabilities:['開機','晚班','輔班']} as User;
const b={...a,id:'b',name:'乙'};
const shifts:Shift[]=[{id:'a',userId:'a',date:'2026-12-15',station:'CT',specialRoles:['開機']},{id:'b',userId:'b',date:'2026-12-15',station:'US1',specialRoles:['晚班']}];
it('previews exactly the two resulting same-day tasks without modifying original data',()=>{
 const before=JSON.stringify(shifts);
 const result=reviewDutyExchange(dutyExchangeInput(a,b,shifts,'2026-12-15','2026-12-15','開機','晚班'));
 expect(result.error).toBe('');expect(result.rows.map(r=>[r.before,r.after])).toEqual([[['開機'],['晚班']],[['晚班'],['開機']]]);expect(JSON.stringify(shifts)).toBe(before);
});
it('explains missing qualification and invalid resulting tasks',()=>{
 expect(explainDutyExchangeCandidate(a,{...b,capabilities:[]},shifts,'2026-12-15','2026-12-15','開機')).toContain('資格');
 const changed=shifts.map(s=>s.userId==='a'?{...s,specialRoles:['開機','輔班']}:s);
 expect(explainDutyExchangeCandidate(a,b,changed,'2026-12-15','2026-12-15','開機')).toContain('衝突');
 expect(explainDutyExchangeCandidate(a,b,shifts,'2026-12-15','2026-12-16','開機')).toContain('沒有可互換');
});
