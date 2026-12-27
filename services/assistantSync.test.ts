import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {db} from './store';
import {supabase} from './supabaseClient';
import {fetchAssistantData} from './assistantService';
import {UserRole,type User} from '../types';
vi.mock('./assistantService',()=>({fetchAssistantData:vi.fn()}));
const store=db as any,actor={id:'assistant-admin',role:UserRole.SYSTEM_ADMIN,permissions:[]} as User;
const original={user:db.currentUser};
const row={date:'2026-12-27',source_name:'小明',cancelled:true,revision:'rev-1',updated_at:'2026-12-27T01:00:00Z',updated_by:'admin'};
beforeEach(()=>{vi.mocked(fetchAssistantData).mockReset();store.resetModuleData();store.currentUser=actor;vi.mocked(fetchAssistantData).mockResolvedValue({'2026-12-27':['小明']});vi.spyOn(store,'fetchPaginated').mockResolvedValue({data:[],error:null});});
afterEach(()=>{vi.restoreAllMocks();store.resetModuleData();store.currentUser=original.user;});
describe('assistant sync and shared cancellation',()=>{
 it('replaces stale names and also accepts an entirely empty successful snapshot',async()=>{
  db.assistantShifts={'2026-12-26':['舊名'],'2026-12-27':['舊名']};
  await db.refreshAssistantData('2026-12-01','2026-12-31');expect(db.assistantShifts).toEqual({'2026-12-27':['小明']});
  vi.mocked(fetchAssistantData).mockResolvedValue({});await db.refreshAssistantData('2026-12-01','2026-12-31');expect(db.assistantShifts).toEqual({});expect(db.assistantSync.updatedAt).not.toBe('');
 });
 it('keeps the previous complete snapshot on source or cancellation-read failure',async()=>{
  db.assistantShifts={'2026-12-27':['舊名']};db.assistantCancellations=[row];
  vi.mocked(fetchAssistantData).mockRejectedValueOnce(new Error('Google offline'));
  expect(await db.refreshAssistantData(row.date,row.date)).toBe(false);expect(db.assistantShifts[row.date]).toEqual(['舊名']);expect(db.assistantSync.error).toBe('Google offline');
  store.fetchPaginated.mockResolvedValueOnce({data:null,error:{message:'RLS denied'}});
  expect(await db.refreshAssistantData(row.date,row.date)).toBe(false);expect(db.assistantShifts[row.date]).toEqual(['舊名']);expect(db.assistantCancellations).toEqual([row]);
 });
 it('retains cancellations across refreshes, isolates dates and does not touch radiographer primary or cover shifts',async()=>{
  const shifts=[{id:'r',userId:'r',date:row.date,station:'CT',specialRoles:['兼助理']}];store.shifts=shifts;
  store.fetchPaginated.mockResolvedValue({data:[row],error:null});await db.refreshAssistantData(row.date,row.date);
  expect(db.getAssistantNames(row.date)).toEqual([]);expect(db.assistantShifts[row.date]).toEqual(['小明']);expect(store.shifts).toEqual(shifts);
  vi.mocked(fetchAssistantData).mockResolvedValue({[row.date]:['小明','小華'],'2026-12-28':['小明']});await db.refreshAssistantData(row.date,'2026-12-28');
  expect(db.getAssistantNames(row.date)).toEqual(['小華']);expect(db.getAssistantNames('2026-12-28')).toEqual(['小明']);
 });
 it('requires a confirmed receipt and sends the reviewed revision when cancelling/restoring',async()=>{
  db.assistantShifts={[row.date]:['小明']};const rpc=vi.spyOn(supabase,'rpc').mockResolvedValue({data:row,error:null} as any);
  await db.setAssistantCancelled(row.date,row.source_name,true);expect(db.getAssistantNames(row.date)).toEqual([]);
  expect(rpc).toHaveBeenLastCalledWith('set_assistant_cancellation',expect.objectContaining({p_expected_revision:null,p_cancelled:true}));
  rpc.mockResolvedValueOnce({data:null,error:{message:'資料已變更'}} as any);
  await expect(db.setAssistantCancelled(row.date,row.source_name,false)).rejects.toThrow('資料已變更');expect(db.getAssistantNames(row.date)).toEqual([]);
  rpc.mockResolvedValueOnce({data:{...row,cancelled:false,revision:'rev-2'},error:null} as any);
  await db.setAssistantCancelled(row.date,row.source_name,false);expect(db.getAssistantNames(row.date)).toEqual(['小明']);expect(rpc).toHaveBeenLastCalledWith('set_assistant_cancellation',expect.objectContaining({p_expected_revision:'rev-1',p_cancelled:false}));
  store.currentUser={...actor,role:UserRole.RADIOGRAPHER_STAFF};await expect(db.setAssistantCancelled(row.date,row.source_name,true)).rejects.toThrow('權限');expect(rpc).toHaveBeenCalledTimes(3);
 });
 it('ignores an older in-flight snapshot and account-switch results',async()=>{
  let resolve!:(value:any)=>void;vi.mocked(fetchAssistantData).mockReturnValueOnce(new Promise(r=>resolve=r));
  const old=db.refreshAssistantData(row.date,row.date);await db.refreshAssistantData(row.date,row.date);resolve({[row.date]:['舊名']});await old;expect(db.assistantShifts[row.date]).toEqual(['小明']);
  vi.mocked(fetchAssistantData).mockReturnValueOnce(new Promise(r=>resolve=r));const other=db.refreshAssistantData(row.date,row.date);
  store.resetModuleData();store.currentUser={...actor,id:'other'};resolve({[row.date]:['不應出現']});await other;expect(db.assistantShifts).toEqual({});
 });
 it('applies confirmed realtime cancellations without refetching the Google sheet',()=>{
  db.assistantShifts={[row.date]:['小明']};store.applyPageChange('assistant_cancellations',{eventType:'INSERT',new:row});expect(db.getAssistantNames(row.date)).toEqual([]);
  store.applyPageChange('assistant_cancellations',{eventType:'UPDATE',new:{...row,cancelled:false}});expect(db.getAssistantNames(row.date)).toEqual(['小明']);expect(fetchAssistantData).not.toHaveBeenCalled();
 });
});
