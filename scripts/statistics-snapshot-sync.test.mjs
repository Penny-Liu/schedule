import {describe,it,expect,vi} from 'vitest';
import {runStatisticsSnapshotSync} from './statistics-snapshot-sync.mjs';
const days=['2026-11-30','2026-12-01'];
const options={module:'health_mgmt',days,capturedAt:'2026-12-10T01:00:00Z'};
describe('incremental snapshot sync orchestration',()=>{
 it('records the attempt before source reads and keeps cross-month zero days',async()=>{
  const calls=[];const db={rpc:vi.fn(async(name,p)=>{calls.push([name,p]);return {data:name==='sync_statistics_snapshot_day'?(p.p_date===days[0]?'unchanged':'changed'):null,error:null};})};
  const load=vi.fn(async()=>{expect(calls[0][1].p_status).toBe('running');return [{exam_date:days[0]}];});
  const result=await runStatisticsSnapshotSync({...options,db,load});
  expect(result.results).toEqual({changed:1,unchanged:1,stale:0});
  expect(calls[2][1]).toMatchObject({p_date:days[1],p_rows:[]});
 });
 it('does no remote writes in audit mode',async()=>{
  const rows=[{exam_date:days[0]}];expect(await runStatisticsSnapshotSync({...options,load:async()=>rows})).toEqual({rows,results:null});
 });
 it('aborts before source reads if SQL or status permissions are unavailable',async()=>{
  const load=vi.fn();const db={rpc:vi.fn(async()=>({error:{message:'missing function'}}))};
  await expect(runStatisticsSnapshotSync({...options,db,load})).rejects.toThrow('SQL');expect(load).not.toHaveBeenCalled();
 });
 it('records source failures without sending empty successful snapshots',async()=>{
  const db={rpc:vi.fn(async()=>({error:null}))};
  await expect(runStatisticsSnapshotSync({...options,db,load:async()=>{throw new Error('source unavailable');}})).rejects.toThrow('source unavailable');
  expect(db.rpc.mock.calls.map(call=>call[1].p_status)).toEqual(['running','failed']);
 });
 it('stops on a partial-range write failure and retains the attempt identity',async()=>{
  let writes=0;const db={rpc:vi.fn(async(name)=>name==='sync_statistics_snapshot_day'?{data:'changed',error:++writes===2?{message:'failure'}:null}:{error:null})};
  await expect(runStatisticsSnapshotSync({...options,db,load:async()=>[]})).rejects.toThrow(days[1]);
  expect(db.rpc.mock.calls.at(-1)[1]).toMatchObject({p_status:'failed',p_started_at:options.capturedAt,p_dates:days});
 });
 it('counts superseded writes separately and does not retry them',async()=>{
  const db={rpc:vi.fn(async(name)=>({error:null,data:name==='sync_statistics_snapshot_day'?'stale':null}))};
  expect((await runStatisticsSnapshotSync({...options,db,load:async()=>[]})).results).toEqual({changed:0,unchanged:0,stale:2});
 });
});
