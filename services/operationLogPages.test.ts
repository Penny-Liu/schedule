import {beforeEach,describe,it,expect,vi} from 'vitest';
import {fetchOperationLogPage,LOG_PAGE_SIZE,type LogFilters} from './operationLogPages';
import {supabase} from './supabaseClient';
import {UserRole,type User} from '../types';
vi.mock('./supabaseClient',()=>({supabase:{auth:{getUser:vi.fn()},from:vi.fn()}}));
const user={id:'admin',authUserId:'auth',role:UserRole.SYSTEM_ADMIN,permissions:[]} as User;
const filters:LogFilters={start:'',end:'',shiftDate:'',module:'',user:'',person:''};
let query:any,result:any;
beforeEach(()=>{
 vi.clearAllMocks();result={data:[],error:null};query={};
 for(const name of ['select','order','limit','gte','lt','eq','ilike','or','abortSignal'])query[name]=vi.fn().mockReturnValue(query);
 query.then=(resolve:any,reject:any)=>Promise.resolve(result).then(resolve,reject);
 vi.mocked(supabase.from).mockReturnValue(query);vi.mocked(supabase.auth.getUser).mockResolvedValue({data:{user:{id:'auth'}},error:null} as any);
});
const row=(i:number)=>({id:`00000000-0000-4000-8000-${String(i).padStart(12,'0')}`,timestamp:'2026-12-10T08:00:00+00:00',user_id:'x',user_name:'主管',operation:'update',module:'health_mgmt',details:{personName:'同仁'}});
describe('operation log paging and complete-history filters',()=>{
 it('downloads a bounded page and exposes an older-record cursor, rather than reading 1000 rows',async()=>{
  result.data=Array.from({length:51},(_,i)=>row(100-i));
  const first=await fetchOperationLogPage(user,filters,null);
  expect(first.rows).toHaveLength(LOG_PAGE_SIZE);expect(query.limit).toHaveBeenCalledWith(51);
  expect(first.cursor).toEqual({timestamp:row(51).timestamp,id:row(51).id});
  result.data=[row(50)];
  const second=await fetchOperationLogPage(user,filters,first.cursor);
  expect(query.or).toHaveBeenCalledWith(`timestamp.lt.${row(51).timestamp},and(timestamp.eq.${row(51).timestamp},id.lt.${row(51).id})`);
  expect(second.rows[0].id).toBe(row(50).id);expect(second.cursor).toBeNull();
 });
 it('applies filters in the database so old matching records remain discoverable',async()=>{
  await fetchOperationLogPage(user,{start:'2026-12-01',end:'2026-12-10',shiftDate:'2026-11-30',module:'physician',user:'雅萍',person:'測試'},null);
  expect(query.gte).toHaveBeenCalledWith('timestamp','2026-12-01T00:00:00+08:00');
  expect(query.lt).toHaveBeenCalledWith('timestamp','2026-12-11T00:00:00+08:00');
  expect(query.eq).toHaveBeenCalledWith('details->>date','2026-11-30');
  expect(query.eq).toHaveBeenCalledWith('module','physician');
  expect(query.ilike).toHaveBeenCalledWith('user_name','%雅萍%');
  expect(query.ilike).toHaveBeenCalledWith('details->>personName','%測試%');
 });
 it('rejects missing permissions and mismatched secure identities before reading records',async()=>{
  await expect(fetchOperationLogPage({...user,role:UserRole.VIEWER},filters,null)).rejects.toThrow('有權限');
  expect(supabase.from).not.toHaveBeenCalled();
  vi.mocked(supabase.auth.getUser).mockResolvedValue({data:{user:{id:'someone-else'}},error:null} as any);
  await expect(fetchOperationLogPage(user,filters,null)).rejects.toThrow('登入已變更');expect(supabase.from).not.toHaveBeenCalled();
 });
 it('surfaces failures instead of returning an empty history',async()=>{
  result={data:null,error:{message:'network'}};
  await expect(fetchOperationLogPage(user,filters,null)).rejects.toThrow('日誌讀取失敗：network');
 });
 it('rejects invalid date ranges and unsafe cursor expressions',async()=>{
  await expect(fetchOperationLogPage(user,{...filters,start:'2026-02-30'},null)).rejects.toThrow('日期無效');
  await expect(fetchOperationLogPage(user,{...filters,start:'2026-12-11',end:'2026-12-10'},null)).rejects.toThrow('結束日期');
  await expect(fetchOperationLogPage(user,filters,{timestamp:'now(),id.gt.0',id:'unsafe'})).rejects.toThrow('分頁資訊無效');
  expect(supabase.from).not.toHaveBeenCalled();
 });
});
