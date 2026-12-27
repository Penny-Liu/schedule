import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {db} from './store';import {supabase} from './supabaseClient';import {UserRole,type User} from '../types';
vi.mock('./assistantService',()=>({fetchAssistantData:vi.fn(async()=>({}))}));
const store=db as any,original={user:db.currentUser,settings:db.settings};
const actor={id:'scoped-admin',role:UserRole.SYSTEM_ADMIN,authUserId:'11111111-1111-4111-8111-111111111111',permissions:[]} as User;
let versions:Record<string,string>={},tableRows:Record<string,any[]>={};const a='a'.repeat(32),b='b'.repeat(32);
beforeEach(()=>{
 vi.useFakeTimers();vi.setSystemTime(new Date('2026-12-27T01:00:00Z'));store.resetModuleData();store.moduleIdentity='';store.currentUser=actor;store.foreground=true;store.online=true;store.settings={...original.settings,cycles:[],healthMgmtCycles:[]};versions={};tableRows={shifts:[{id:'r',userId:'r',date:'2026-12-27',station:'CT',specialRoles:[]}]};
 vi.spyOn(store,'setupRealtimeSubscription').mockResolvedValue(undefined);
 vi.spyOn(store,'fetchPaginated').mockImplementation(async(table:string)=>({data:tableRows[table]||[],error:null}));
 vi.spyOn(supabase,'rpc').mockImplementation((async(name:string,args:any)=>name==='get_page_read_versions'?{data:Object.fromEntries(args.p_tables.map((table:string)=>[table,versions[table]||a])),error:null}:{data:null,error:{code:'PGRST202'}}) as any);
});
afterEach(()=>{vi.restoreAllMocks();vi.useRealTimers();store.resetModuleData();store.currentUser=original.user;store.settings=original.settings;});
it('reconnect checks versions and reads only the changed table, including a deletion',async()=>{
 await db.initializeDataForUser(actor,false,'dashboard');expect(store.shifts).toHaveLength(1);store.fetchPaginated.mockClear();
 await db.initializeDataForUser(actor,true,'dashboard',{visibleOnly:true});
 expect(store.fetchPaginated.mock.calls.map((c:any[])=>c[0])).toEqual(['assistant_cancellations']);
 versions.shifts=b;tableRows.shifts=[];store.fetchPaginated.mockClear();await db.initializeDataForUser(actor,true,'dashboard',{visibleOnly:true});
 expect(store.fetchPaginated.mock.calls.map((c:any[])=>c[0]).sort()).toEqual(['assistant_cancellations','shifts']);expect(store.shifts).toEqual([]);
});
it('only reloads changed staff metadata and keeps department schedule caches separate',async()=>{
 await db.initializeDataForUser(actor,false,'dashboard');store.fetchPaginated.mockClear();versions.doctors=b;tableRows.doctors=[{id:'doc',name:'Fixture'}];
 await db.initializeDataForUser(actor,true,'dashboard',{visibleOnly:true});expect(store.doctors[0].name).toBe('Fixture');
 expect(store.fetchPaginated.mock.calls.map((c:any[])=>c[0]).sort()).toEqual(['assistant_cancellations','doctors']);
});
it('uses complete source reads if the version SQL is unavailable',async()=>{
 vi.mocked(supabase.rpc).mockResolvedValue({data:null,error:{code:'PGRST202'}} as any);await db.initializeDataForUser(actor,false,'dashboard');store.fetchPaginated.mockClear();await db.initializeDataForUser(actor,true,'dashboard',{visibleOnly:true});
 expect(store.fetchPaginated.mock.calls.map((c:any[])=>c[0])).toEqual(expect.arrayContaining(['shifts','doctor_shifts','health_mgmt_shifts','leaves','doctors','health_mgmt_staff']));
});

it('preserves unchanged staff proofs after returning from another app',async()=>{
 await db.initializeDataForUser(actor,false,'dashboard');vi.spyOn(db,'requestPageRecovery').mockResolvedValue(undefined);
 store.fetchPaginated.mockClear();store.setPageActivity(false);store.setPageActivity(true);await db.initializeDataForUser(actor,true,'dashboard',{visibleOnly:true});
 expect(store.fetchPaginated.mock.calls.map((c:any[])=>c[0])).toEqual(['assistant_cancellations']);
});
it('rechecks the pending leave badge outside the radio module even when schedules are unchanged',async()=>{
 await db.initializeDataForUser(actor,false,'health_mgmt');store.fetchPaginated.mockClear();await db.initializeDataForUser(actor,true,'health_mgmt',{visibleOnly:true});
 expect(store.fetchPaginated.mock.calls.map((c:any[])=>c[0])).toContain('leaves');
});
