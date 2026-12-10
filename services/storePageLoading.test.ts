import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {db} from './store';
import {supabase} from './supabaseClient';
import {UserRole,type User} from '../types';
vi.mock('./assistantService',()=>({fetchAssistantData:vi.fn(async()=>({}))}));
const store=db as any;
const original={user:store.currentUser,settings:store.settings};
const admin={id:'load-test',role:UserRole.SYSTEM_ADMIN,permissions:[]} as User;
beforeEach(()=>{
 vi.useFakeTimers();vi.setSystemTime(new Date('2026-12-10T04:00:00Z'));
 store.resetModuleData();store.moduleIdentity='';store.currentUser=admin;store.settings={...original.settings,cycles:[],healthMgmtCycles:[]};
 vi.spyOn(store,'setupRealtimeSubscription').mockResolvedValue(undefined);
 vi.spyOn(store,'fetchPaginated').mockResolvedValue({data:[],error:null});
});
afterEach(()=>{vi.restoreAllMocks();vi.useRealTimers();store.resetModuleData();store.moduleIdentity='';store.currentUser=original.user;store.settings=original.settings;});
describe('module data loads',()=>{
 it('opens the HM screen without downloading doctors, workloads, gene bookings or operation logs',async()=>{
  await db.initializeDataForUser(admin,false,'health_mgmt');
  const tables=store.fetchPaginated.mock.calls.map((call:any[])=>call[0]);
  expect(tables).toContain('health_mgmt_staff');expect(tables).toContain('health_mgmt_shifts');
  for(const table of ['doctors','doctor_shifts','radiographer_workload','gene_appointments','operation_logs','meeting_room_bookings','shifts'])expect(tables).not.toContain(table);
 });
 it('keeps the global leave badge using a pending-only query on non-radiographer screens',async()=>{
  await db.initializeDataForUser(admin,false,'health_mgmt');
  const call=store.fetchPaginated.mock.calls.find((value:any[])=>value[0]==='leaves');
  const query:any={or:vi.fn().mockReturnThis(),order:vi.fn().mockReturnThis()};call[1](query);
  expect(query.or).toHaveBeenCalledWith('status.eq.待審核,targetApproval.eq.PENDING');
  expect(store.fetchPaginated.mock.calls.some((value:any[])=>value[0]==='shifts')).toBe(false);
 });
 it('loads a module only on first entry and shares duplicate month requests',async()=>{
  await Promise.all([db.initializeDataForUser(admin,false,'health_mgmt'),db.initializeDataForUser(admin,false,'health_mgmt')]);
  await db.initializeDataForUser(admin,false,'health_mgmt');
  expect(store.fetchPaginated.mock.calls.filter((call:any[])=>call[0]==='health_mgmt_shifts')).toHaveLength(1);
  await db.initializeDataForUser(admin,false,'meeting_room');
  expect(store.fetchPaginated.mock.calls.filter((call:any[])=>call[0]==='meeting_room_bookings')).toHaveLength(1);
  await db.initializeDataForUser(admin,false,'health_mgmt');
  expect(store.fetchPaginated.mock.calls.filter((call:any[])=>call[0]==='health_mgmt_shifts')).toHaveLength(1);
 });
 it('keeps the cache separate when the same month is opened in another module',async()=>{
  await db.initializeDataForUser(admin,false,'health_mgmt');
  await db.initializeDataForUser(admin,false,'physician_schedule');
  expect(store.fetchPaginated.mock.calls.some((call:any[])=>call[0]==='doctor_shifts')).toBe(true);
  const support=store.fetchPaginated.mock.calls.filter((call:any[])=>call[0]==='health_mgmt_shifts').at(-1);
  const query:any={gte:vi.fn().mockReturnThis(),lte:vi.fn().mockReturnThis(),order:vi.fn().mockReturnThis(),or:vi.fn().mockReturnThis()};
  support[1](query);expect(query.or.mock.calls[0][0]).toContain('task.ilike.%專案%');
 });
 it('does not cache a failed month and reports it for retry',async()=>{
  await db.initializeDataForUser(admin,false,'meeting_room');
  store.fetchPaginated.mockResolvedValueOnce({data:[{id:'partial'}],error:{message:'network'}});
  await expect(db.loadDataForMonth(2027,1)).rejects.toThrow('未完整載入');
  expect(db.getPageLoadStatus('meeting_room')).toMatchObject({pending:0,error:expect.stringContaining('network'),year:2027,month:1});
  await db.loadDataForMonth(2027,1);
  expect(db.getPageLoadStatus('meeting_room')).toMatchObject({pending:0,error:''});
 });
 it('keeps historical cycle rows when refreshing only the current module month',async()=>{
  await db.initializeDataForUser(admin,false,'doctor_statistics');
  store.doctorShifts=[{id:'oct',date:'2026-10-31'},{id:'removed',date:'2026-12-02'}];
  await db.initializeDataForUser(admin,true,'doctor_statistics');
  expect(store.doctorShifts).toEqual([{id:'oct',date:'2026-10-31'}]);
 });
 it('refreshes previously viewed months of the active module after a forced reload',async()=>{
  await db.initializeDataForUser(admin,false,'meeting_room');
  await db.loadDataForMonth(2026,10);
  store.meetingRoomBookings=[{id:'deleted-in-server',date:'2026-10-20'}];
  await db.initializeDataForUser(admin,true,'meeting_room');
  expect(store.meetingRoomBookings).toEqual([]);
  expect(store.fetchPaginated.mock.calls.filter((call:any[])=>call[0]==='meeting_room_bookings')).toHaveLength(4);
 });
 it('loads login metadata without downloading operation history',async()=>{
  store.currentUser=null;
  vi.spyOn(store,'setupRealtimeSubscription').mockImplementation(()=>{});
  vi.spyOn(store,'ensureSettingsIntegrity').mockImplementation(()=>{});
  const settingsQuery:any={select:vi.fn().mockResolvedValue({data:[],error:null})};
  vi.spyOn(supabase,'from').mockReturnValue(settingsQuery);
  await store.loadAuthData();
  expect(vi.mocked(supabase.from).mock.calls.map(call=>call[0])).toEqual(['settings']);
  expect(store.fetchPaginated.mock.calls.map((call:any[])=>call[0])).not.toContain('operation_logs');
 });
 it('rejects in-flight module data after logout or a different account login',async()=>{
  let finish:any;
  store.fetchPaginated.mockImplementation(()=>new Promise(resolve=>{finish=resolve;}));
  const pending=db.initializeDataForUser(admin,false,'doctors');
  await Promise.resolve();await Promise.resolve();
  db.logout();finish({data:[{id:'old',name:'Old account'}],error:null});
  await expect(pending).rejects.toThrow('登入已變更');expect(store.doctors).toEqual([]);
 });
});
