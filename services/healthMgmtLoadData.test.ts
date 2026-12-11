import {beforeEach,describe,expect,it,vi} from 'vitest';
const mock=vi.hoisted(()=>({getUser:vi.fn(),from:vi.fn()}));
vi.mock('./supabaseClient',()=>({supabase:{auth:{getUser:mock.getUser},from:mock.from}}));
import {fetchHealthMgmtLoad} from './healthMgmtLoadData';
beforeEach(()=>vi.clearAllMocks());
describe('health management load identity errors',()=>{
 it('rejects missing credentials without querying snapshots',async()=>{
  mock.getUser.mockResolvedValue({data:{user:null},error:{name:'AuthSessionMissingError',message:'missing'}});
  await expect(fetchHealthMgmtLoad('2026-11-14','2026-11-14','expected')).rejects.toThrow('沒有有效登入憑證');
  expect(mock.from).not.toHaveBeenCalled();
 });
 it('distinguishes an incorrect session identity',async()=>{
  mock.getUser.mockResolvedValue({data:{user:{id:'other'}},error:null});
  await expect(fetchHealthMgmtLoad('2026-11-14','2026-11-14','expected')).rejects.toThrow('登入身分與目前帳號不符');
  expect(mock.from).not.toHaveBeenCalled();
 });
 it('reports verification errors rather than instructing users to sync data',async()=>{
  mock.getUser.mockResolvedValue({data:{user:null},error:{name:'AuthRetryableFetchError',message:'network failure'}});
  await expect(fetchHealthMgmtLoad('2026-11-14','2026-11-14','expected')).rejects.toThrow('登入驗證失敗：network failure');
  expect(mock.from).not.toHaveBeenCalled();
 });
});
it('omits medical-order items from calendar reads and scopes drilldowns to one campus',async()=>{
 mock.getUser.mockResolvedValue({data:{user:{id:'expected'}},error:null});
 const queries:any[]=[];
 mock.from.mockImplementation(()=>{const q:any={select:vi.fn(()=>q),gte:vi.fn(()=>q),lte:vi.fn(()=>q),order:vi.fn(()=>q),range:vi.fn(()=>q),eq:vi.fn(()=>q),then:(resolve:any)=>Promise.resolve({data:[],error:null}).then(resolve)};queries.push(q);return q;});
 await fetchHealthMgmtLoad('2026-11-01','2026-12-02','expected');
 expect(queries[1].select.mock.calls[0][0]).not.toContain('items');expect(queries[1].select).not.toHaveBeenCalledWith('*');
 queries.length=0;
 await fetchHealthMgmtLoad('2026-11-20','2026-11-20','expected',undefined,'大直');
 expect(queries[1].select).toHaveBeenCalledWith('*');expect(queries[1].eq).toHaveBeenCalledWith('location','大直');
});
it('does not report mixed snapshot versions as complete',async()=>{
 mock.getUser.mockResolvedValue({data:{user:{id:'expected'}},error:null});
 mock.from.mockImplementation((table:string)=>{
  const response=table.endsWith('sync_days')?{data:[{exam_date:'2026-11-30',synced_at:'v2',algorithm:'hm-slots-v1'}],error:null}:table==='health_mgmt_load_daily'?{data:[{exam_date:'2026-11-30',location:'大直',synced_at:'v1',algorithm:'hm-slots-v1',unmapped_count:0,items:[]}],error:null}:{data:[],error:null};
  const q:any={select:()=>q,eq:()=>q,gte:()=>q,lte:()=>q,order:()=>q,range:()=>q,then:(resolve:any)=>Promise.resolve(response).then(resolve)};return q;
 });
 await expect(fetchHealthMgmtLoad('2026-11-30','2026-11-30','expected')).rejects.toThrow('暫停顯示');
});
