import {beforeEach,describe,it,expect,vi} from 'vitest';
const mock=vi.hoisted(()=>({getUser:vi.fn(),from:vi.fn()}));
vi.mock('./supabaseClient',()=>({supabase:{auth:{getUser:mock.getUser},from:mock.from}}));
import {fetchGradeApprovals,fetchGradeSummary,fetchGradeRubrics,saveGradeRubric,gradeError} from './radiographerGradeData';
import {blankGradeCriteria} from './radiographerGrades';
beforeEach(()=>{vi.clearAllMocks();mock.getUser.mockResolvedValue({data:{user:{id:'auth'}},error:null});});
describe('grade data identity and history completeness',()=>{
 it('fails closed when identity is unbound or changed',async()=>{
  await expect(fetchGradeRubrics(undefined)).rejects.toThrow('安全登入');
  mock.getUser.mockResolvedValue({data:{user:{id:'other'}},error:null});await expect(fetchGradeApprovals(['a'],'auth')).rejects.toThrow('安全登入');expect(mock.from).not.toHaveBeenCalled();
 });
 it('does not fetch every person when the authorized list is empty',async()=>{expect(await fetchGradeApprovals([],'auth')).toEqual([]);expect(mock.from).not.toHaveBeenCalled();});
 it('scopes stable approval pages and rejects incomplete history',async()=>{
  let page=0;const q:any={select:()=>q,in:vi.fn(()=>q),order:vi.fn(()=>q),range:vi.fn(async()=>++page===1?{data:Array.from({length:500},()=>({id:'a'})),error:null}:{data:null,error:Error('second page')})};mock.from.mockReturnValue(q);
  await expect(fetchGradeApprovals(['a','a'],'auth')).rejects.toThrow('second page');expect(q.in).toHaveBeenCalledWith('staff_id',['a']);expect(q.range).toHaveBeenLastCalledWith(500,999);
 });
 it('loads only minimal grade fields for monthly summaries',async()=>{
  const q:any={select:vi.fn(()=>q),in:()=>q,order:()=>q,range:vi.fn(async()=>({data:[],error:null}))};mock.from.mockReturnValue(q);await fetchGradeSummary(['a'],'auth');
  expect(q.select).toHaveBeenCalledWith('id,staff_id,kind,level,effective_date,target_id,created_at');expect(q.select.mock.calls[0][0]).not.toContain('evidence');expect(q.select.mock.calls[0][0]).not.toContain('reason');
 });
 it('does not send an actor or timestamp for a draft and requires write acknowledgement',async()=>{
  const q:any={insert:vi.fn(()=>q),select:()=>q,single:vi.fn(async()=>({data:{id:'new'},error:null}))};mock.from.mockReturnValue(q);
  await saveGradeRubric({title:'草稿',status:'draft',criteria:blankGradeCriteria(),based_on:null,note:'初稿'},'auth');expect(q.insert.mock.calls[0][0]).not.toHaveProperty('created_by');expect(q.insert.mock.calls[0][0]).not.toHaveProperty('created_at');
  q.single.mockResolvedValue({data:null,error:null});await expect(saveGradeRubric({title:'草稿',status:'draft',criteria:blankGradeCriteria(),based_on:null,note:'初稿'},'auth')).rejects.toThrow('尚未確認');
 });
 it('explains missing schema and stale approval forms',()=>{expect(gradeError({code:'PGRST205'})).toContain('第四批');expect(gradeError({message:'Grade history changed'})).toContain('重新整理');});
});
