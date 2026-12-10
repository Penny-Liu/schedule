import {beforeEach,describe,it,expect,vi} from 'vitest';
const mock=vi.hoisted(()=>({getUser:vi.fn(),from:vi.fn()}));
vi.mock('./supabaseClient',()=>({supabase:{auth:{getUser:mock.getUser},from:mock.from}}));
import {fetchContributions,saveContribution,contributionError} from './contributionData';
import type {ContributionInput} from './contributionTrial';
const input:ContributionInput={staff_id:'a',kind:'event',parent_id:null,record_date:'2020-01-01',category:'support',title:'支援',action_text:'交接行動',result_text:'完成',note:null,decision:null,trial_score:null};
beforeEach(()=>{vi.clearAllMocks();mock.getUser.mockResolvedValue({data:{user:{id:'auth'}},error:null});});
describe('contribution data boundaries',()=>{
 it('fails closed for missing/mismatched login and invalid ranges',async()=>{
  await expect(fetchContributions([],undefined)).rejects.toThrow('安全登入');
  await expect(fetchContributions([{staffId:'a',from:'2026-02-30',to:'2026-03-01'}],'auth')).rejects.toThrow('有效');
  mock.getUser.mockResolvedValue({data:{user:{id:'other'}},error:null});await expect(saveContribution(input,'auth')).rejects.toThrow('安全登入');expect(mock.from).not.toHaveBeenCalled();
 });
 it('filters each personal range using event_date, so later reviews remain included',async()=>{
  const data=[{staff_id:'a',event_date:'2026-10-31',record_date:'2026-12-09',kind:'review'},{staff_id:'a',event_date:'2026-10-30'},{staff_id:'b',event_date:'2026-11-01'},{staff_id:'b',event_date:'2026-10-31'}];
  const q:any={select:vi.fn(()=>q),in:vi.fn(()=>q),gte:vi.fn(()=>q),lte:vi.fn(()=>q),order:vi.fn(()=>q),range:vi.fn(async()=>({data,error:null}))};mock.from.mockReturnValue(q);
  const rows=await fetchContributions([{staffId:'a',from:'2026-10-31',to:'2026-11-30'},{staffId:'b',from:'2026-11-01',to:'2026-11-30'}],'auth');
  expect(rows).toHaveLength(2);expect(q.gte).toHaveBeenCalledWith('event_date','2026-10-31');expect(q.lte).toHaveBeenCalledWith('event_date','2026-11-30');expect(q.in).toHaveBeenCalledWith('staff_id',['a','b']);
 });
 it('does not expose partial totals if any stable page fails',async()=>{
  let page=0;const q:any={select:()=>q,in:()=>q,gte:()=>q,lte:()=>q,order:()=>q,range:vi.fn(async()=>++page===1?{data:Array.from({length:500},()=>({staff_id:'a',event_date:'2026-11-01'})),error:null}:{data:null,error:Error('page failure')})};mock.from.mockReturnValue(q);
  await expect(fetchContributions([{staffId:'a',from:'2026-11-01',to:'2026-11-30'}],'auth')).rejects.toThrow('page failure');expect(q.range).toHaveBeenLastCalledWith(500,999);
 });
 it('sends no author, event-date or timestamp supplied by the browser',async()=>{
  const q:any={insert:vi.fn(()=>q),select:()=>q,single:vi.fn(async()=>({data:{id:'saved'},error:null}))};mock.from.mockReturnValue(q);await saveContribution(input,'auth');expect(q.insert.mock.calls[0][0]).not.toHaveProperty('created_by');expect(q.insert.mock.calls[0][0]).not.toHaveProperty('event_date');
  q.single.mockResolvedValue({data:null,error:null});await expect(saveContribution(input,'auth')).rejects.toThrow('未確認');
 });
 it('explains missing migration explicitly',()=>{expect(contributionError({code:'PGRST205'})).toContain('第三批');});
});
