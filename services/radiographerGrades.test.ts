import {describe,it,expect} from 'vitest';
import {blankGradeCriteria,validateGradeRubric,validateGradeApproval,effectiveGrade,latestGradeRecord,canReadGrades,type GradeApproval,type GradeRubricInput} from './radiographerGrades';
import {UserRole} from '../types';
const rule:GradeRubricInput={title:'試行資格表',status:'draft',criteria:blankGradeCriteria(),based_on:null,note:'初稿'};
const approval=(id:string,level:number,date:string,extra:Partial<GradeApproval>={}):GradeApproval=>({id,staff_id:'a',kind:'approve',level,rubric_id:'rule',effective_date:date,previous_id:null,target_id:null,reason:'人工核定',evidence:'品質及任務成果覆核',created_by:'boss',author_name:'主管',created_at:`2026-12-${id.padStart(2,'0')}T10:00:00Z`,...extra});
describe('manual radiographer grades',()=>{
 it('leaves all T-level criteria blank and allows drafts, not blank publication',()=>{
  expect(rule.criteria).toHaveLength(10);expect(rule.criteria.every(r=>!r.technical&&!r.quality&&!r.teaching&&!r.leadership&&!r.experience)).toBe(true);
  expect(validateGradeRubric(rule)).toBeNull();expect(validateGradeRubric({...rule,status:'published'})).toContain('T1');
  expect(validateGradeRubric({...rule,status:'published',criteria:rule.criteria.map(r=>({...r,quality:`人工訂定 T${r.level} 條件`}))})).toBeNull();
 });
 it('rejects missing/duplicate levels and malformed criteria',()=>{
  expect(validateGradeRubric({...rule,criteria:[...rule.criteria.slice(0,9)]})).not.toBeNull();
  expect(validateGradeRubric({...rule,criteria:rule.criteria.map(r=>({...r,level:1}))})).not.toBeNull();
  expect(validateGradeRubric({...rule,criteria:rule.criteria.map(r=>({...r,quality:'x'.repeat(2001)}))})).not.toBeNull();
 });
 it('does not treat no approval or a future approval as T1/current grade',()=>{
  expect(effectiveGrade([],'a','2026-12-10')).toBeNull();
  expect(effectiveGrade([approval('1',4,'2027-01-01')],'a','2026-12-10')).toBeNull();
 });
 it('uses effective date then creation time, and removes voided records without deleting history',()=>{
  const first=approval('1',3,'2026-01-01'),future=approval('2',5,'2027-01-01'),backdated=approval('3',2,'2025-01-01');
  expect(effectiveGrade([first,future,backdated],'a','2026-12-10')?.level).toBe(3);
  expect(effectiveGrade([first,future,backdated],'a','2027-01-01')?.level).toBe(5);
  const voided=approval('4',0,'',{kind:'void',level:null,rubric_id:null,effective_date:null,target_id:future.id,evidence:null});
  expect(effectiveGrade([first,future,voided],'a','2027-01-01')?.level).toBe(3);expect(latestGradeRecord([first,future,voided],'a')?.id).toBe('4');
 });
 it('requires explicit level, date and supporting evidence, but permits future effective dates',()=>{
  const {id,created_by,author_name,created_at,...input}=approval('1',4,'2027-01-01');
  expect(validateGradeApproval(input)).toBeNull();
  for(const change of [{level:0},{level:11},{effective_date:'2026-02-30'},{rubric_id:null},{evidence:' '}])expect(validateGradeApproval({...input,...change})).not.toBeNull();
  expect(canReadGrades({id:'b',role:UserRole.RADIOGRAPHER_STAFF},'a')).toBe(false);
 });
});
