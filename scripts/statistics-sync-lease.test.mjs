import {expect,it,vi,afterEach} from 'vitest';
import {acquireStatisticsSyncLease} from './statistics-sync-lease.mjs';
const date='2026-12-01',startedAt='2026-12-27T01:00:00Z';
const options={module:'health_mgmt',days:[date]};
afterEach(()=>vi.useRealTimers());
it('waits before source work and preserves the first server request time',async()=>{
 const db={rpc:vi.fn().mockResolvedValueOnce({data:{state:'busy',requested_at:startedAt},error:null}).mockResolvedValueOnce({data:{state:'acquired',started_at:startedAt,requested_at:startedAt},error:null}).mockResolvedValue({data:{state:'complete'},error:null})};
 const pause=vi.fn(async()=>{});const lease=await acquireStatisticsSyncLease({...options,db,sleepMs:pause});expect(pause).toHaveBeenCalledOnce();expect(db.rpc.mock.calls[1][1].p_requested_at).toBe(startedAt);await lease.finish(true);
});
it('joins only when the database confirms newer completed coverage',async()=>{
 const db={rpc:vi.fn(async()=>({data:{state:'joined'},error:null}))};expect(await acquireStatisticsSyncLease({...options,db})).toEqual({joined:true});expect(db.rpc).toHaveBeenCalledOnce();
});
it('does not claim success when busy times out or SQL is missing',async()=>{
 let now=0;const db={rpc:vi.fn(async()=>({data:{state:'busy',requested_at:startedAt},error:null}))};
 await expect(acquireStatisticsSyncLease({...options,db,now:()=>now,maxWaitMs:10,sleepMs:async n=>{now+=n;}})).rejects.toThrow('等待逾時');
 db.rpc.mockResolvedValue({data:null,error:{message:'missing'}});await expect(acquireStatisticsSyncLease({...options,db})).rejects.toThrow('SQL');
});
it('stops writing after a heartbeat failure and does not report completion',async()=>{
 vi.useFakeTimers();const db={rpc:vi.fn().mockResolvedValueOnce({data:{state:'acquired',started_at:startedAt},error:null}).mockResolvedValue({data:null,error:{message:'lost lease'}})};
 const lease=await acquireStatisticsSyncLease({...options,db,heartbeatMs:30});await vi.advanceTimersByTimeAsync(31);expect(()=>lease.assert()).toThrow('lost lease');await expect(lease.finish(true)).rejects.toThrow();expect(db.rpc.mock.calls.some(c=>c[1].p_action==='complete')).toBe(false);
});
