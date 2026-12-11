import {expect,it,vi} from 'vitest';
import {readConsistentSnapshot} from './snapshotConsistency';
const old={exam_date:'2026-11-30',synced_at:'v1',algorithm:'v4',summary_count:1};
const next={...old,synced_at:'v2'};
const rows=(day=old)=>[{...day,id:'a'}];
it('retries an old page paired with a new completion marker instead of returning mixed statistics',async()=>{
 const markers=vi.fn().mockResolvedValueOnce([old]).mockResolvedValueOnce([next]).mockResolvedValue([next]);
 const pages=vi.fn().mockResolvedValueOnce(rows(old)).mockResolvedValueOnce(rows(next));
 const result=await readConsistentSnapshot({readMarkers:markers,readRows:pages,readExtra:async()=>({}),rowKey:(r:ReturnType<typeof rows>[number])=>r.id,complete:true});
 expect(result.rows[0].synced_at).toBe('v2');expect(pages).toHaveBeenCalledTimes(2);
});
it('rejects skipped pages, duplicate records and a marker falsely suggesting a zero-result day',async()=>{
 for(const data of [[],[...rows(),...rows()]]){
  await expect(readConsistentSnapshot({readMarkers:async()=>[old],readRows:async()=>data,readExtra:async()=>({}),rowKey:r=>r.id,complete:true})).rejects.toThrow('暫停顯示');
 }
});
it('keeps valid zero days and complete cross-month records',async()=>{
 const zero={...old,exam_date:'2026-12-01',summary_count:0};
 const result=await readConsistentSnapshot({readMarkers:async()=>[old,zero],readRows:async()=>rows(),readExtra:async()=>({}),rowKey:r=>r.id,complete:true});
 expect(result.days).toHaveLength(2);expect(result.rows).toHaveLength(1);
});
it('validates filtered data versions without treating a staff filter as missing global samples',async()=>{
 const marker={...old,summary_count:20};
 expect((await readConsistentSnapshot({readMarkers:async()=>[marker],readRows:async()=>rows(),readExtra:async()=>({}),rowKey:r=>r.id})).rows).toHaveLength(1);
 await expect(readConsistentSnapshot({readMarkers:async()=>[next],readRows:async()=>rows(),readExtra:async()=>({}),rowKey:r=>r.id})).rejects.toThrow('重新讀取');
});
it('includes the synchronization-status query inside the version-check window',async()=>{
 let changed=false;
 const result=await readConsistentSnapshot({readMarkers:async()=>[changed?next:old],readRows:async()=>rows(changed?next:old),readExtra:async()=>{changed=true;return {};},rowKey:r=>r.id,complete:true});
 expect(result.rows[0].synced_at).toBe('v2');
});
it('does not retry ordinary permission failures or canceled requests as zero results',async()=>{
 const read=vi.fn(async()=>{throw new Error('permission denied');});
 await expect(readConsistentSnapshot({readMarkers:read,readRows:async()=>[],readExtra:async()=>({}),rowKey:()=>''})).rejects.toThrow('permission denied');expect(read).toHaveBeenCalledTimes(1);
 const controller=new AbortController();controller.abort();
 await expect(readConsistentSnapshot({readMarkers:read,readRows:async()=>[],readExtra:async()=>({}),rowKey:()=>'',signal:controller.signal})).rejects.toMatchObject({name:'AbortError'});
 expect(read).toHaveBeenCalledTimes(1);
});
