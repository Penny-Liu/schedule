import {describe,it,expect} from 'vitest';
import {UserRole} from '../types';
import {validateDevelopment,summarizeDevelopment,canReadDevelopment,canManageDevelopment,type DevelopmentInput,type DevelopmentRecord} from './skillDevelopment';
const input:DevelopmentInput={staff_id:'a',skill_id:'S3',kind:'quality',parent_id:null,record_date:'2026-12-09',note:'抽核影像定位與完整性',sample_count:2,acceptable_count:1,mentor_id:null,review_date:null,outcome:null};
const record=(id:string,extra:Partial<DevelopmentRecord>={}):DevelopmentRecord=>({...input,id,created_by:'boss',author_name:'主管',created_at:`2026-12-09T10:00:0${id}Z`,...extra});
describe('human development evidence',()=>{
 it('rejects invalid dates, counts, cross-kind fields and unsupported skills',()=>{
  expect(validateDevelopment(input,'2026-12-09')).toBeNull();
  for(const patch of [{record_date:'2026-02-30'},{record_date:'2026-12-10'},{acceptable_count:3},{sample_count:0},{note:' '},{skill_id:'unknown'},{parent_id:'foreign'}]) expect(validateDevelopment({...input,...patch},'2026-12-09')).not.toBeNull();
 });
 it('requires a mentor, reassessment date and outcome appropriate to the kind',()=>{
  const goal={...input,kind:'goal' as const,sample_count:null,acceptable_count:null};
  expect(validateDevelopment(goal,'2026-12-09')).not.toBeNull();
  expect(validateDevelopment({...goal,mentor_id:'m',review_date:'2026-12-20'},'2026-12-09')).toBeNull();
  expect(validateDevelopment({...goal,mentor_id:'m',review_date:'2026-12-08'},'2026-12-09')).not.toBeNull();
  expect(validateDevelopment({...goal,kind:'recognition',outcome:'stable'},'2026-12-09')).toBeNull();
 });
 it('excludes voided evidence but retains original audit history',()=>{
  const rows=[record('1'),record('2',{kind:'void',parent_id:'1',sample_count:null,acceptable_count:null}),record('3',{kind:'recognition',sample_count:null,acceptable_count:null,outcome:'independent'})];
  const summary=summarizeDevelopment(rows,'2026-12-09');expect(summary.sampled).toBe(0);expect(summary.recognition?.outcome).toBe('independent');expect(rows).toHaveLength(3);
 });
 it('tracks open/overdue goals and closes only on explicit review',()=>{
  const goal=record('1',{kind:'goal',sample_count:null,acceptable_count:null,mentor_id:'m',review_date:'2026-12-08'});
  expect(summarizeDevelopment([goal],'2026-12-09').goals[0].overdue).toBe(true);
  const review=record('2',{kind:'review',sample_count:null,acceptable_count:null,parent_id:'1',outcome:'completed'});
  expect(summarizeDevelopment([goal,review],'2026-12-09').goals[0]).toMatchObject({status:'completed',overdue:false});
 });
 it('allows managers or subject to read, only managers to manage',()=>{
  expect(canReadDevelopment({id:'a',role:UserRole.RADIOGRAPHER_STAFF},'a')).toBe(true);
  expect(canReadDevelopment({id:'b',role:UserRole.RADIOGRAPHER_STAFF},'a')).toBe(false);
  expect(canManageDevelopment({role:UserRole.HM_SUPERVISOR})).toBe(false);
  expect(canManageDevelopment({role:UserRole.SUPERVISOR})).toBe(true);
 });
});
