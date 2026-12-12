import {expect,it,beforeEach,afterEach,vi} from 'vitest';
import {db} from './store';
import {supabase} from './supabaseClient';
import {UserRole,type Shift} from '../types';
import {mergeCommittedShifts,shiftWriteError,leaveShiftVersions,shiftWriteChange,validateShiftReceipt} from './versionedShiftWrites';
const store=db as any;const original={shifts:store.shifts,currentUser:store.currentUser};
const a:Shift={id:'a',userId:'a',date:'2026-12-15',station:'CT',specialRoles:[],revision:'v1'};
beforeEach(()=>{store.shifts=[{...a}];store.currentUser={id:'admin',role:UserRole.SYSTEM_ADMIN};store.deletedShiftIds.clear();store.shiftMutationSequences.clear();vi.spyOn(db,'logOperation').mockImplementation(()=>{});});
afterEach(()=>{store.shifts=original.shifts;store.currentUser=original.currentUser;vi.restoreAllMocks();});
it('keeps the original visible until the database confirms the write, then uses the returned version',async()=>{
 let finish!:(value:any)=>void;vi.spyOn(supabase,'rpc').mockImplementation(()=>new Promise(resolve=>{finish=resolve;}) as any);
 const pending=db.upsertShift({...a,station:'MG'});expect(store.shifts[0].station).toBe('CT');
 finish({data:{rows:[{...a,station:'MG',revision:'v2'}],deleted:[]},error:null});expect((await pending).error).toBeNull();expect(store.shifts[0].revision).toBe('v2');
});
it('does not change local data or emit successful logs after conflict',async()=>{
 vi.spyOn(supabase,'rpc').mockResolvedValue({data:null,error:{code:'40001',message:'conflict',details:JSON.stringify({userId:'a',date:a.date,current:{...a,station:'US1',revision:'v2'}})}} as any);
 const result=await db.upsertShift({...a,station:'MG'});expect(result.error?.message).toContain('目前：US1');expect(result.error?.message).toContain('本次：MG');expect(store.shifts[0]).toEqual(a);expect(db.logOperation).not.toHaveBeenCalled();
});
it('preserves a newer realtime update even when an older successful response arrives later',async()=>{
 let finish!:(value:any)=>void;vi.spyOn(supabase,'rpc').mockImplementation(()=>new Promise(resolve=>{finish=resolve;}) as any);
 const pending=db.upsertShift({...a,station:'MG'});
 store.handleRealtimeShiftUpdate({eventType:'UPDATE',new:{...a,revision:'v3',station:'US1'},old:{}});
 finish({data:{rows:[{...a,station:'MG',revision:'v2'}],deleted:[]},error:null});await pending;expect(store.shifts[0].station).toBe('US1');
});
it('does not resurrect a newly created shift deleted before its response arrived',async()=>{
 store.shifts=[];let finish!:(value:any)=>void;vi.spyOn(supabase,'rpc').mockImplementation(()=>new Promise(resolve=>{finish=resolve;}) as any);
 const pending=db.upsertShift({...a,revision:undefined});
 store.handleRealtimeShiftUpdate({eventType:'DELETE',new:{},old:{id:'server-id'}});
 finish({data:{rows:[{...a,id:'server-id',revision:'v2'}],deleted:[]},error:null});await pending;expect(store.shifts).toEqual([]);
});
it('fails closed for missing versions, old database functions and malformed receipts',async()=>{
 const rpc=vi.spyOn(supabase,'rpc');expect((await db.upsertShift({...a,revision:undefined})).error?.message).toContain('缺少');expect(rpc).not.toHaveBeenCalled();
 rpc.mockResolvedValueOnce({data:null,error:{code:'PGRST202'}} as any);expect((await db.upsertShift(a)).error?.message).toContain('SQL');
 rpc.mockResolvedValueOnce({data:{rows:[],deleted:[]},error:null} as any);expect((await db.upsertShift(a)).error?.message).toContain('完整儲存確認');expect(store.shifts[0]).toEqual(a);
});
it('keeps the draft version instead of substituting a newly read version',()=>{
 expect(shiftWriteChange(a,{...a,revision:'v3'}).expected_revision).toBe('v1');
 expect(validateShiftReceipt([shiftWriteChange(a,a)],{rows:[{...a,revision:undefined}],deleted:[]})).toBe(false);
});
it('does not replace a newer in-memory row or a known deletion during merge',()=>{
 const change=shiftWriteChange(a,a);expect(mergeCommittedShifts([{...a,revision:'v3'}],[change],[{...a,revision:'v2'}],[])[0].revision).toBe('v3');expect(mergeCommittedShifts([],[change],[{...a,revision:'v2'}],[])).toEqual([]);
});
