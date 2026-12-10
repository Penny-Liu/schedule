import {beforeEach,describe,it,expect,vi} from 'vitest';
const mock=vi.hoisted(()=>({getUser:vi.fn(),from:vi.fn()}));
vi.mock('./supabaseClient',()=>({supabase:{auth:{getUser:mock.getUser},from:mock.from}}));
import {fetchDevelopment,fetchDevelopmentGoals,saveDevelopment,developmentError} from './skillDevelopmentData';
import type {DevelopmentInput} from './skillDevelopment';
const input:DevelopmentInput={staff_id:'a',skill_id:'S1',kind:'quality',record_date:'2020-01-01',note:'  抽核依據  ',sample_count:1,acceptable_count:1,parent_id:null,mentor_id:null,review_date:null,outcome:null};
beforeEach(()=>{vi.clearAllMocks();mock.getUser.mockResolvedValue({data:{user:{id:'auth'}},error:null});});
describe('development data identity and completeness',()=>{
 it('fails closed for unbound or mismatched identities',async()=>{
  await expect(fetchDevelopment('a','S1',undefined)).rejects.toThrow('安全登入');
  mock.getUser.mockResolvedValue({data:{user:{id:'other'}},error:null});
  await expect(saveDevelopment(input,'auth')).rejects.toThrow('登入');expect(mock.from).not.toHaveBeenCalled();
 });
 it('uses stable scoped pages and rejects partial history on page failure',async()=>{
  let page=0;const q:any={select:vi.fn(()=>q),eq:vi.fn(()=>q),order:vi.fn(()=>q),range:vi.fn(async()=>++page===1?{data:Array.from({length:500},()=>({id:'r'})),error:null}:{data:null,error:new Error('page two')})};
  mock.from.mockReturnValue(q);await expect(fetchDevelopment('a','S1','auth')).rejects.toThrow('page two');
  expect(q.eq).toHaveBeenCalledWith('staff_id','a');expect(q.eq).toHaveBeenCalledWith('skill_id','S1');expect(q.range).toHaveBeenLastCalledWith(500,999);
 });
 it('inserts no client-supplied actor or timestamp and requires write confirmation',async()=>{
  const q:any={insert:vi.fn(()=>q),select:vi.fn(()=>q),single:vi.fn(async()=>({data:{id:'saved'},error:null}))};mock.from.mockReturnValue(q);
  await saveDevelopment(input,'auth');const sent=q.insert.mock.calls[0][0];expect(sent.note).toBe('抽核依據');expect(sent).not.toHaveProperty('created_by');expect(sent).not.toHaveProperty('created_at');expect(sent).not.toHaveProperty('author_name');
  q.single.mockResolvedValue({data:null,error:null});await expect(saveDevelopment(input,'auth')).rejects.toThrow('尚未確認');
 });
 it('never fetches every subject for an empty overview list',async()=>{
  expect(await fetchDevelopmentGoals([],'auth')).toEqual([]);expect(mock.from).not.toHaveBeenCalled();
 });
 it('explains missing migration without treating it as zero records',()=>{expect(developmentError({code:'PGRST205'})).toContain('SQL');expect(developmentError({code:'42501'})).toContain('權限');});
});
