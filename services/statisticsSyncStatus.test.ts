import {beforeEach,expect,it,vi} from 'vitest';
const mocks=vi.hoisted(()=>({from:vi.fn()}));
vi.mock('./supabaseClient',()=>({supabase:{from:mocks.from}}));
import {fetchStatisticsSyncStatus} from './statisticsSyncStatus';
beforeEach(()=>vi.clearAllMocks());
it('scopes metadata by module and the complete cross-month date range',async()=>{
 const q:any={select:vi.fn(()=>q),eq:vi.fn(()=>q),gte:vi.fn(()=>q),lte:vi.fn(()=>q),order:vi.fn(()=>Promise.resolve({data:[],error:null}))};mocks.from.mockReturnValue(q);
 expect(await fetchStatisticsSyncStatus('health_mgmt','2026-11-03','2026-12-02')).toEqual({syncStatus:[],syncStatusNotice:''});
 expect(q.eq).toHaveBeenCalledWith('module','health_mgmt');expect(q.gte).toHaveBeenCalledWith('exam_date','2026-11-03');expect(q.lte).toHaveBeenCalledWith('exam_date','2026-12-02');
});
it('distinguishes unavailable tracking from a read failure without reporting a fake success',async()=>{
 const q:any={select:()=>q,eq:()=>q,gte:()=>q,lte:()=>q,order:vi.fn()};mocks.from.mockReturnValue(q);
 q.order.mockResolvedValueOnce({error:{code:'PGRST205'}}).mockResolvedValueOnce({error:{code:'42501'}});
 expect((await fetchStatisticsSyncStatus('exam_duration','2026-11-03','2026-12-02')).syncStatusNotice).toContain('尚未啟用');
 expect((await fetchStatisticsSyncStatus('exam_duration','2026-11-03','2026-12-02')).syncStatusNotice).toContain('讀取失敗');
});
