import {beforeEach,afterEach,it,expect,vi} from 'vitest';
import {db} from './store';
import {UserRole} from '../types';
const store=db as any,old={user:store.currentUser,realtime:store.realtime,page:store.activeDataPage};
beforeEach(()=>{
 vi.useFakeTimers();store.realtime={stop:vi.fn(async()=>{}),isConnected:true};store.resetModuleData();store.currentUser={id:'admin',role:UserRole.SYSTEM_ADMIN,permissions:[]};store.activeDataPage='statistics';store.online=true;store.foreground=true;store.statisticsSourceRunning=false;store.pageRefreshers.clear();
 vi.spyOn(store,'initializeAuthData').mockResolvedValue(undefined);vi.spyOn(store,'applyAccessRefresh').mockReturnValue('unchanged');vi.spyOn(store,'initializeDataForUser').mockResolvedValue(undefined);
});
afterEach(()=>{store.resetModuleData();store.currentUser=old.user;store.realtime=old.realtime;store.activeDataPage=old.page;store.pageRefreshers.clear();vi.restoreAllMocks();vi.useRealTimers();});
const notice=(source='daily',version='version1')=>store.receivePageChange('statistics_source_notifications',{eventType:'UPDATE',new:{source,version},old:{}});
it('immediately blocks old exports and coalesces a burst into one recovery',async()=>{
 const child=vi.fn(async()=>{});db.registerPageRefresher(child);const token=db.getStatisticsExportToken('radiographer');
 for(let i=0;i<40;i++)notice(i%2?'teaching':'daily','v'+i);
 expect(db.isStatisticsSourceRefreshPending()).toBe(true);expect(db.getStatisticsExportToken('radiographer')).not.toBe(token);expect(child).not.toHaveBeenCalled();
 await vi.advanceTimersByTimeAsync(801);expect(child).toHaveBeenCalledTimes(1);expect(db.isStatisticsSourceRefreshPending()).toBe(false);
 notice('daily','v38');await vi.advanceTimersByTimeAsync(1000);expect(child).toHaveBeenCalledTimes(1);
});
it('rechecks again when another source changes while the first snapshot is in flight',async()=>{
 let finish!:()=>void;const child=vi.fn().mockImplementationOnce(()=>new Promise<void>(resolve=>{finish=resolve;})).mockResolvedValue(undefined);db.registerPageRefresher(child);
 notice();await vi.advanceTimersByTimeAsync(800);expect(child).toHaveBeenCalledTimes(1);notice('teaching','v2');finish();await vi.advanceTimersByTimeAsync(1);expect(db.isStatisticsSourceRefreshPending()).toBe(true);
 await vi.advanceTimersByTimeAsync(801);expect(child).toHaveBeenCalledTimes(2);expect(db.isStatisticsSourceRefreshPending()).toBe(false);
});
it('preserves unsaved drafts and retries after an explicit recovery instead of reading over them',async()=>{
 let dirty=true;const child=vi.fn(async()=>{});db.registerPageRefresher(child,()=>!dirty);notice();await vi.advanceTimersByTimeAsync(801);expect(child).not.toHaveBeenCalled();expect(db.isStatisticsSourceRefreshPending()).toBe(true);expect(db.getPageRecoveryStatus().blocked).toBe(true);
 dirty=false;const pending=db.requestPageRecovery('manual');await vi.advanceTimersByTimeAsync(201);await pending;expect(child).toHaveBeenCalledTimes(1);expect(db.isStatisticsSourceRefreshPending()).toBe(false);
});
it('keeps failures visible and does not poll repeatedly after a failed read',async()=>{
 const child=vi.fn().mockRejectedValue(new Error('daily source failed'));db.registerPageRefresher(child);notice();await vi.advanceTimersByTimeAsync(5000);expect(child).toHaveBeenCalledTimes(1);expect(db.getPageRecoveryStatus().error).toContain('daily source failed');expect(db.isStatisticsSourceRefreshPending()).toBe(true);
});
it('does not download data after switching pages or entering the background',async()=>{
 const child=vi.fn(async()=>{});db.registerPageRefresher(child);notice();store.activeDataPage='health_mgmt';await vi.advanceTimersByTimeAsync(1000);expect(child).not.toHaveBeenCalled();
 store.activeDataPage='statistics';notice('daily','v2');store.setPageActivity(false);await vi.advanceTimersByTimeAsync(1000);expect(child).not.toHaveBeenCalled();
});

it('keeps a completed old-account request from cancelling the new account catch-up',async()=>{
 let finish!:()=>void;db.registerPageRefresher(()=>new Promise<void>(resolve=>{finish=resolve;}));notice();await vi.advanceTimersByTimeAsync(800);
 store.resetModuleData();store.pageRefreshers.clear();store.currentUser={id:'new-admin',role:UserRole.SYSTEM_ADMIN,permissions:[]};store.activeDataPage='statistics';const next=vi.fn(async()=>{});db.registerPageRefresher(next);
 notice('teaching','new-user-v1');await vi.advanceTimersByTimeAsync(801);expect(next).toHaveBeenCalledTimes(1);expect(db.isStatisticsSourceRefreshPending()).toBe(false);
 finish();await vi.advanceTimersByTimeAsync(1);expect(next).toHaveBeenCalledTimes(1);expect(db.isStatisticsSourceRefreshPending()).toBe(false);
});

it('refreshes only impacted source consumers without reloading the page or duration module',async()=>{
 const workload=vi.fn(async()=>{}),duration=vi.fn(async()=>{}),roster=vi.fn(async()=>{});
 db.registerPageRefresher(workload,()=>true,['daily','teaching']);db.registerPageRefresher(duration,()=>true,[]);db.registerPageRefresher(roster,()=>true,['roster']);
 notice('daily','scoped');await vi.advanceTimersByTimeAsync(801);
 expect(workload).toHaveBeenCalledOnce();expect(duration).not.toHaveBeenCalled();expect(roster).not.toHaveBeenCalled();expect(store.initializeDataForUser).not.toHaveBeenCalled();
 expect(db.isStatisticsSourceRefreshPending()).toBe(false);
});

it('monthly notices still update parent monthly data without reloading unrelated duration consumers',async()=>{
 const monthly=vi.fn(async()=>{}),duration=vi.fn(async()=>{});db.registerPageRefresher(monthly,()=>true,['monthly']);db.registerPageRefresher(duration,()=>true,[]);
 notice('monthly','monthly-only');await vi.advanceTimersByTimeAsync(801);expect(store.initializeDataForUser).toHaveBeenCalledOnce();expect(monthly).toHaveBeenCalledOnce();expect(duration).not.toHaveBeenCalled();expect(db.isStatisticsSourceRefreshPending()).toBe(false);
});
