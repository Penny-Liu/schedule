import {beforeEach,afterEach,describe,it,expect,vi} from 'vitest';
import {db} from './store';
import {supabase} from './supabaseClient';
import {dataUserKey} from './pageDataPlan';
import {UserRole,type User} from '../types';
vi.mock('./assistantService',()=>({fetchAssistantData:vi.fn(async()=>({}))}));
const store=db as any;
const original={user:store.currentUser,users:store.users,settings:store.settings,realtime:store.realtime};
const user={id:'recover-test',name:'主管',role:UserRole.SYSTEM_ADMIN,permissions:[],isActive:true} as User;
beforeEach(async()=>{
 vi.spyOn(supabase,'rpc').mockResolvedValue({data:null,error:{code:'PGRST202'}} as any);
 store.authMetadataBaseline=null;store.authMetadataVersionsUnavailable=false;store.authMetadataSnapshotComplete=false;
 vi.useFakeTimers();vi.setSystemTime(new Date('2026-12-10T04:00:00Z'));
 store.realtime={stop:vi.fn(async()=>{}),setScope:vi.fn(async()=>{}),isConnected:true};
 store.resetModuleData();store.moduleIdentity='';store.currentUser=user;store.users=[user];store.authLoadError=null;store.foreground=true;store.online=true;
 store.settings={...original.settings,cycles:[],healthMgmtCycles:[]};
 vi.spyOn(store,'setupRealtimeSubscription').mockResolvedValue(undefined);
 vi.spyOn(store,'fetchPaginated').mockResolvedValue({data:[],error:null});
 vi.spyOn(store,'initializeAuthData').mockResolvedValue(undefined);
 await db.initializeDataForUser(user,false,'health_mgmt');vi.mocked(store.fetchPaginated).mockClear();
});
afterEach(()=>{
 vi.restoreAllMocks();store.resetModuleData();store.realtime=original.realtime;store.moduleIdentity='';store.currentUser=original.user;store.users=original.users;store.settings=original.settings;store.pageRefreshers.clear();vi.useRealTimers();
});
async function settle(){await vi.advanceTimersByTimeAsync(200);}
describe('active-page catch-up',()=>{
 it('coalesces browser, native and online recovery into one scoped read',async()=>{
  const child=vi.fn(async()=>{}),remove=db.registerPageRefresher(child);
  const first=db.requestPageRecovery('focus'),second=db.requestPageRecovery('resume');expect(first).toBe(second);
  await settle();await first;
  expect(store.initializeAuthData).toHaveBeenCalledTimes(1);expect(child).toHaveBeenCalledTimes(1);
  const tables=store.fetchPaginated.mock.calls.map((call:any[])=>call[0]);expect(tables.filter((name:string)=>name==='health_mgmt_shifts')).toHaveLength(1);
  expect(tables).not.toContain('doctor_shifts');expect(tables).not.toContain('radiographer_workload');expect(db.getPageRecoveryStatus()).toMatchObject({refreshing:false,error:'',blocked:false});
  await db.requestPageRecovery('focus');expect(store.initializeAuthData).toHaveBeenCalledTimes(1);remove();
 });
 it('refreshes the visible period instead of all previously browsed months',async()=>{
  await db.loadDataForMonth(2027,1);await db.loadPageDateRange('2026-10-27','2026-11-30');
  const fetch=vi.spyOn(store,'fetchHealthMgmtShiftsByRange').mockResolvedValue({data:[],error:null});
  const pending=db.requestPageRecovery();await settle();await pending;
  expect(fetch.mock.calls).toEqual([['2026-10-01','2026-10-31'],['2026-11-01','2026-11-30']]);
 });
 it('refreshes the full current personal cycle, including its previous-month prefix',async()=>{
  await db.initializeDataForUser(user,false,'health_mgmt_statistics');
  await db.loadStatisticsRanges('healthMgmt',[{startDate:'2026-10-27',endDate:'2026-11-30'}]);
  const fetch=vi.spyOn(store,'fetchHealthMgmtShiftsByRange').mockResolvedValue({data:[],error:null});
  const pending=db.requestPageRecovery();await settle();await pending;
  expect(fetch.mock.calls).toEqual([['2026-10-27','2026-11-30']]);
 });
 it('retains unsaved drafts without fetching over them, then permits an explicit retry',async()=>{
  let dirty=true;const child=vi.fn(async()=>{});db.registerPageRefresher(child,()=>!dirty);
  const blocked=db.requestPageRecovery();await settle();await blocked;
  expect(store.initializeAuthData).toHaveBeenCalledTimes(1);expect(child).not.toHaveBeenCalled();expect(db.getPageRecoveryStatus()).toMatchObject({blocked:true,error:expect.stringContaining('未儲存')});
  dirty=false;const retry=db.requestPageRecovery('manual');await settle();await retry;expect(child).toHaveBeenCalledTimes(1);expect(db.getPageRecoveryStatus().error).toBe('');
 });
 it('reports source read errors and leaves the page eligible for a retry',async()=>{
  const child=vi.fn().mockRejectedValueOnce(new Error('demand snapshot unavailable')).mockResolvedValue(undefined);db.registerPageRefresher(child);
  const first=db.requestPageRecovery();await settle();await first;expect(db.getPageRecoveryStatus()).toMatchObject({refreshing:false,error:'demand snapshot unavailable'});
  const retry=db.requestPageRecovery('manual');await settle();await retry;expect(db.getPageRecoveryStatus().error).toBe('');
 });
 it('keeps a failed snapshot blocking even if a realtime disconnect warning arrived during it',async()=>{
  db.registerPageRefresher(async()=>{store.recoveryStatus={...store.recoveryStatus,error:'即時連線暫時中斷',blocked:true};throw new Error('snapshot failed');});
  const pending=db.requestPageRecovery();await settle();await pending;
  expect(db.getPageRecoveryStatus()).toMatchObject({refreshing:false,error:'snapshot failed',blocked:false});
 });
 it('does not read while hidden and catches up once the foreground returns',async()=>{
  db.setPageActivity(false);await db.requestPageRecovery();expect(store.initializeAuthData).not.toHaveBeenCalled();
  db.setPageActivity(true);const pending=db.requestPageRecovery('focus');await settle();await pending;expect(store.initializeAuthData).toHaveBeenCalledTimes(1);
 });
 it('accepts refreshed permissions without retaining data from the previous access scope',async()=>{
  store.shifts=[{id:'old'}];
  store.initializeAuthData.mockImplementation(async()=>{store.users=[{...user,permissions:['changed']}];});
  const pending=db.requestPageRecovery();await settle();await pending;
  expect(store.currentUser.permissions).toContain('changed');expect(store.needsReauthentication).toBe(false);
  expect(store.shifts).toEqual([]);expect(store.fetchPaginated).not.toHaveBeenCalled();
 });
 it('checks revoked permissions even when an old editor has unsaved changes',async()=>{
  db.registerPageRefresher(vi.fn(),()=>false);
  store.initializeAuthData.mockImplementation(async()=>{store.users=[{...user,permissions:['changed']}];});
  const pending=db.requestPageRecovery();await settle();await pending;
  expect(store.currentUser.permissions).toContain('changed');expect(db.getPageRecoveryStatus().error).toBe('');
 });
 it('still requires login after account deactivation',async()=>{
  store.initializeAuthData.mockImplementation(async()=>{store.users=[{...user,isActive:false}];});
  const pending=db.requestPageRecovery();await settle();await pending;
  expect(store.needsReauthentication).toBe(true);expect(db.getPageRecoveryStatus().error).toContain('安全登入');
 });
 it('replays a live update received during a snapshot instead of losing it to an older HTTP row',()=>{
  store.pageLoads.set('health_mgmt',{pending:1,error:'',year:2026,month:12});
  store.receivePageChange('health_mgmt_shifts',{eventType:'UPDATE',new:{id:'shift',userId:'person',date:'2026-12-10',station:'H',task:'專案@@北投'},old:{}});
  store.healthMgmtShifts=[{id:'shift',userId:'person',date:'2026-12-10',station:'G'}];
  store.pageLoads.set('health_mgmt',{pending:0,error:'',year:2026,month:12});store.flushPageChanges();
  expect(store.healthMgmtShifts[0]).toMatchObject({station:'H',task:'專案',location:'北投'});
 });
 it('invalidates reads issued before sleep and starts a new recovery for the returning view',async()=>{
  const oldEpoch=db.getPageReadEpoch();let finish!:()=>void;
  store.initializeAuthData.mockImplementationOnce(()=>new Promise<void>(resolve=>{finish=resolve;}));
  const old=db.requestPageRecovery();await settle();db.setPageActivity(false);expect(db.getPageReadEpoch()).toBeGreaterThan(oldEpoch);
  db.setPageActivity(true);const fresh=db.requestPageRecovery('focus');finish();await settle();await Promise.all([old,fresh]);
  expect(store.initializeAuthData).toHaveBeenCalledTimes(2);expect(db.getPageRecoveryStatus().error).toBe('');
 });
 it('ignores an asynchronous recovery after logout',async()=>{
  let finish!:()=>void;store.initializeAuthData.mockImplementation(()=>new Promise<void>(resolve=>{finish=resolve;}));
  const pending=db.requestPageRecovery();await settle();db.logout();finish();await pending;await Promise.resolve();
  expect(store.fetchPaginated).not.toHaveBeenCalled();expect(store.currentUser).toBeNull();expect(db.getPageRecoveryStatus().error).toBe('');
 });
});

it('allows retry after a transient auth verification failure without latching reauthentication',async()=>{
 const actor={...user,authUserId:'auth-recovery-test'};store.currentUser=actor;store.users=[actor];
 vi.spyOn(supabase.auth,'getUser').mockResolvedValueOnce({data:{user:null},error:{message:'network failure',status:0}} as any).mockResolvedValueOnce({data:{user:{id:actor.authUserId}},error:null} as any);
 const first=db.requestPageRecovery('manual');await settle();await first;
 expect(store.needsReauthentication).toBe(false);
 expect(db.getPageRecoveryStatus().error).toContain('不需重整網頁');
 const retry=db.requestPageRecovery('manual');await settle();await retry;
 expect(store.needsReauthentication).toBe(false);expect(db.getPageRecoveryStatus().error).toBe('');
});
it.each([401,403])('still blocks an invalid auth session (%s)',async status=>{
 const actor={...user,authUserId:'auth-recovery-test'};store.currentUser=actor;store.users=[actor];
 vi.spyOn(supabase.auth,'getUser').mockResolvedValue({data:{user:null},error:{message:'invalid session',status}} as any);
 const pending=db.requestPageRecovery('manual');await settle();await pending;
 expect(store.needsReauthentication).toBe(true);expect(db.getPageRecoveryStatus().error).toContain('重新登入');
});

it('reuses unchanged verified auth metadata but still refreshes the visible roster',async()=>{
 const actor={...user,authUserId:'stable-auth-test'};
 const version={users:'a'.repeat(32),settings:'b'.repeat(32)};
 store.currentUser=actor;store.users=[actor];store.isLoaded=true;store.authMetadataSnapshotComplete=true;
 await db.initializeDataForUser(actor,false,'health_mgmt');vi.mocked(store.fetchPaginated).mockClear();
 store.authMetadataBaseline={identity:`${actor.id}:${actor.authUserId}`,version};
 vi.mocked(supabase.rpc).mockResolvedValue({data:version,error:null} as any);
 vi.spyOn(supabase.auth,'getUser').mockResolvedValue({data:{user:{id:actor.authUserId}},error:null} as any);
 const child=vi.fn(async()=>{});db.registerPageRefresher(child);
 const pending=db.requestPageRecovery('focus');await settle();await pending;
 expect(store.initializeAuthData).not.toHaveBeenCalled();expect(supabase.auth.getUser).toHaveBeenCalledOnce();
 expect(child).toHaveBeenCalledOnce();expect(store.fetchPaginated.mock.calls.some((call:any[])=>call[0]==='health_mgmt_shifts')).toBe(true);
 expect(db.getPageRecoveryStatus().error).toBe('');
});
