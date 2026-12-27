import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ getUser: vi.fn(), from: vi.fn() }));
vi.mock('./statisticsSyncStatus',()=>({fetchStatisticsSyncStatus:vi.fn(async()=>({syncStatus:[],syncStatusNotice:''}))}));
vi.mock('./supabaseClient', () => ({ supabase: { auth: { getUser: mocks.getUser }, from: mocks.from } }));
import { fetchExamDuration } from './radiographerExamDuration';

beforeEach(() => { vi.clearAllMocks(); });
describe('duration data access', () => {
 it('rejects an unlinked account before querying data', async () => {
  await expect(fetchExamDuration('2026-10-01','2026-10-31')).rejects.toThrow('安全登入');
  expect(mocks.from).not.toHaveBeenCalled();
 });
 it('rejects expired or different identities instead of showing a misleading empty report', async () => {
  mocks.getUser.mockResolvedValue({data:{user:{id:'other'}},error:null});
  await expect(fetchExamDuration('2026-10-01','2026-10-31',undefined,'expected')).rejects.toThrow('不一致');
  expect(mocks.from).not.toHaveBeenCalled();
 });
 it('loads every page and the sync-day markers for the verified identity', async () => {
  mocks.getUser.mockResolvedValue({data:{user:{id:'expected'}},error:null});
  let page=0;
  mocks.from.mockImplementation((table: string) => {
   if(table.endsWith('sync_days')) {
    const q={select:vi.fn(()=>q),gte:vi.fn(()=>q),lte:vi.fn(()=>q),order:vi.fn(()=>Promise.resolve({data:[{exam_date:'2026-10-01',synced_at:'v1',algorithm:'actual-flow-v4',summary_count:1001}],error:null}))};return q;
   }
   const q={select:vi.fn(()=>q),gte:vi.fn(()=>q),lte:vi.fn(()=>q),order:vi.fn(()=>q),range:vi.fn(()=>Promise.resolve({data:Array.from({length:page++ === 0 ? 1000:1},(_,i)=>({exam_date:'2026-10-01',synced_at:'v1',algorithm:'actual-flow-v4',radiographer_id:`${page}-${i}`})),error:null}))};return q;
  });
  const result=await fetchExamDuration('2026-10-01','2026-10-31',undefined,'expected');
  expect(result.rows).toHaveLength(1001);expect(result.days).toHaveLength(1);
 });
});
it('scopes matrix requests to visible people and omits unused timing scopes',async()=>{
 mocks.getUser.mockResolvedValue({data:{user:{id:'expected'}},error:null});
 const q:any={select:vi.fn(()=>q),gte:vi.fn(()=>q),lte:vi.fn(()=>q),order:vi.fn(()=>q),range:vi.fn(()=>q),in:vi.fn(()=>q),then:(resolve:any)=>Promise.resolve({data:[],error:null}).then(resolve)};
 mocks.from.mockReturnValue(q);
 await fetchExamDuration('2026-11-01','2026-11-30',undefined,'expected',{staffNames:['甲'],metricScopes:['item','flow','allocated','allocation_flow']});
 expect(q.in).toHaveBeenCalledWith('radiographer_name',['甲']);
 expect(q.in).toHaveBeenCalledWith('metric_scope',['item','flow','allocated','allocation_flow']);
});
it('keeps histograms in summaries and reads quality counters separately without reloading histograms',async()=>{
 mocks.getUser.mockResolvedValue({data:{user:{id:'expected'}},error:null});
 const q:any={select:vi.fn(()=>q),gte:vi.fn(()=>q),lte:vi.fn(()=>q),order:vi.fn(()=>q),range:vi.fn(()=>q),then:(resolve:any)=>Promise.resolve({data:[],error:null}).then(resolve)};mocks.from.mockReturnValue(q);
 await fetchExamDuration('2026-11-03','2026-12-02',undefined,'expected',{summaryOnly:true});
 const summary=q.select.mock.calls.find(([value])=>value.includes('duration_histogram'))![0];expect(summary).toContain('duration_histogram');expect(summary).not.toContain('missing_time_count');
 vi.clearAllMocks();mocks.getUser.mockResolvedValue({data:{user:{id:'expected'}},error:null});mocks.from.mockReturnValue(q);
 await fetchExamDuration('2026-11-03','2026-12-02',undefined,'expected',{qualityOnly:true});
 const quality=q.select.mock.calls.find(([value])=>value.includes('missing_time_count'))![0];expect(quality).toContain('missing_time_count');expect(quality).toContain('synced_at');expect(quality).not.toContain('duration_histogram');expect(mocks.from).toHaveBeenCalledTimes(3);
});
it('merges matching quality without changing histograms and rejects resynced or incomplete detail',async()=>{
 const {mergeDurationQuality}=await import('./radiographerExamDuration');
 const {summarizeExamDurations}=await import('./examDurationMetrics');
 const base:any={metric_scope:'flow',exam_date:'2026-11-03',radiographer_id:'a',radiographer_name:'甲',category:'MR',exam_name:'MR大男',location:'北投',resource_name:'MR',synced_at:'2026-12-01',algorithm:'actual-flow-v4',total_count:3,valid_count:3,duration_histogram:{'600':1,'1800':2}};
 const quality:any={...base,missing_time_count:2};delete quality.duration_histogram;delete quality.total_count;delete quality.valid_count;
 const merged=mergeDurationQuality([base],[quality])!;
 expect(summarizeExamDurations(merged).medianMinutes).toBe(summarizeExamDurations([base]).medianMinutes);
 expect(merged[0].missing_time_count).toBe(2);expect(merged[0].duration_histogram).toEqual(base.duration_histogram);
 expect(mergeDurationQuality([base],[{...quality,synced_at:'changed'}])).toBeNull();
 expect(mergeDurationQuality([base],[])).toBeNull();
});
it('does not report mixed snapshot versions as complete',async()=>{
 mocks.getUser.mockResolvedValue({data:{user:{id:'expected'}},error:null});
 mocks.from.mockImplementation((table:string)=>{
  const response=table.endsWith('sync_days')?{data:[{exam_date:'2026-11-30',synced_at:'v2',algorithm:'actual-flow-v4',summary_count:1}],error:null}:{data:[{exam_date:'2026-11-30',radiographer_id:'a',metric_scope:'flow',synced_at:'v1',algorithm:'actual-flow-v4'}],error:null};
  const q:any={select:()=>q,gte:()=>q,lte:()=>q,order:()=>q,range:()=>q,then:(resolve:any)=>Promise.resolve(response).then(resolve)};return q;
 });
 await expect(fetchExamDuration('2026-11-30','2026-11-30',undefined,'expected')).rejects.toThrow('暫停顯示');
});
it('reads compact summary pages without changing snapshot row-count verification',async()=>{
 const {supabase}=await import('./supabaseClient');const {durationCompactSummary}=await import('./compactExamDuration');
 mocks.getUser.mockResolvedValue({data:{user:{id:'expected'}},error:null});
 const row:any={metric_scope:'flow',exam_date:'2026-11-30',radiographer_id:'a',radiographer_name:'甲',category:'MR',exam_name:'MR大男',location:'北投',resource_name:'MR',total_count:3,valid_count:3,claustrophobia_count:0,duration_histogram:{'600':1,'1800':2},synced_at:'v1',algorithm:'actual-flow-v4'};
 const rpc=vi.fn(async()=>({data:{version:1,columns:durationCompactSummary,rows:[durationCompactSummary.map(column=>row[column])]},error:null}));
 (supabase as any).rpc=rpc;
 mocks.from.mockImplementation((table:string)=>{
  expect(table).toBe('radiographer_exam_duration_sync_days');
  const q:any={select:()=>q,gte:()=>q,lte:()=>q,order:()=>q,then:(resolve:any)=>Promise.resolve({data:[{exam_date:'2026-11-30',synced_at:'v1',algorithm:'actual-flow-v4',summary_count:1}],error:null}).then(resolve)};return q;
 });
 try{const result=await fetchExamDuration('2026-11-30','2026-11-30',undefined,'expected',{summaryOnly:true});expect(result.rows).toEqual([row]);expect(rpc).toHaveBeenCalledOnce();}finally{delete (supabase as any).rpc;}
});
it('paginates compact wire rows across months and still verifies all expected rows',async()=>{
 const {supabase}=await import('./supabaseClient');const {durationCompactSummary}=await import('./compactExamDuration');
 mocks.getUser.mockResolvedValue({data:{user:{id:'expected'}},error:null});
 const sample:any={metric_scope:'flow',exam_date:'2026-11-30',radiographer_name:'甲',category:'MR',exam_name:'MR大男',location:'北投',resource_name:'MR',total_count:3,valid_count:3,claustrophobia_count:0,duration_histogram:{'600':1,'1800':2},synced_at:'v1',algorithm:'actual-flow-v4'};
 const rpc=vi.fn(async(_name:string,args:any)=>({data:{version:1,columns:durationCompactSummary,rows:Array.from({length:args.p_offset===0?1000:1},(_,index)=>durationCompactSummary.map(column=>({...sample,radiographer_id:String(args.p_offset+index)})[column]))},error:null}));(supabase as any).rpc=rpc;
 mocks.from.mockImplementation((table:string)=>{expect(table).toBe('radiographer_exam_duration_sync_days');const q:any={select:()=>q,gte:()=>q,lte:()=>q,order:()=>q,then:(resolve:any)=>Promise.resolve({data:[{exam_date:'2026-11-30',synced_at:'v1',algorithm:'actual-flow-v4',summary_count:1001}],error:null}).then(resolve)};return q;});
 try{const result=await fetchExamDuration('2026-11-03','2026-12-02',undefined,'expected',{summaryOnly:true});expect(result.rows).toHaveLength(1001);expect(rpc.mock.calls.map(call=>call[1].p_offset)).toEqual([0,1000]);expect(rpc.mock.calls[0][1]).toMatchObject({p_from:'2026-11-03',p_to:'2026-12-02'});}finally{delete (supabase as any).rpc;}
});
