import {expect,it,vi} from 'vitest';
import {decodeCompactDuration,durationCompactSummary,durationCompactQuality,fetchCompactDurationPage} from './compactExamDuration';
import {summarizeExamDurations} from './examDurationMetrics';
const row:any={metric_scope:'flow',exam_date:'2026-11-30',radiographer_id:'a',radiographer_name:'甲',category:'MR',exam_name:'MR大男',location:'北投',resource_name:'MR',total_count:3,valid_count:3,claustrophobia_count:1,duration_histogram:{'600':1,'1800':2},synced_at:'2026-12-01T00:00:00+00:00',algorithm:'actual-flow-v4'};
it('restores every summary field and exact histogram without changing statistics',()=>{
 const payload={version:1,columns:durationCompactSummary,rows:[durationCompactSummary.map(column=>row[column])]};
 const decoded=decodeCompactDuration(payload,'summary');expect(decoded).toEqual([row]);expect(summarizeExamDurations(decoded as any)).toEqual(summarizeExamDurations([row]));
});
it('keeps quality separate from histograms and rejects incomplete layouts instead of returning zero',()=>{
 const payload={version:1,columns:durationCompactQuality,rows:[durationCompactQuality.map(column=>row[column]??0)]};
 expect(decodeCompactDuration(payload,'quality')[0]).not.toHaveProperty('duration_histogram');
 expect(()=>decodeCompactDuration({...payload,columns:['__proto__']},'quality')).toThrow('格式不完整');
 expect(()=>decodeCompactDuration({...payload,rows:[[1]]},'quality')).toThrow('缺少欄位');
 expect(()=>decodeCompactDuration(null,'summary')).toThrow('不代表零');
});
it('preserves date, staff, scope, pagination and abort filters in the RPC',async()=>{
 const abortSignal=vi.fn(),query={abortSignal,then:(resolve:any)=>Promise.resolve({data:{version:1,columns:durationCompactSummary,rows:[]},error:null}).then(resolve)};abortSignal.mockReturnValue(query);
 const rpc=vi.fn(()=>query),signal=new AbortController().signal;
 await fetchCompactDurationPage({rpc},{from:'2026-11-03',to:'2026-12-02',mode:'summary',offset:1000,staffNames:['甲'],metricScopes:['flow'],signal});
 expect(rpc).toHaveBeenCalledWith('get_exam_duration_rows_compact',{p_from:'2026-11-03',p_to:'2026-12-02',p_mode:'summary',p_offset:1000,p_limit:1000,p_staff_names:['甲'],p_metric_scopes:['flow']});expect(abortSignal).toHaveBeenCalledWith(signal);
});
it('falls back only when the function is missing, and exposes permission or query failures',async()=>{
 const options={from:'2026-11-03',to:'2026-12-02',mode:'summary' as const,offset:0};
 expect(await fetchCompactDurationPage({rpc:async()=>({data:null,error:{code:'PGRST202'}})},options)).toBeNull();
 const error={code:'42501',message:'denied'};await expect(fetchCompactDurationPage({rpc:async()=>({data:null,error})},options)).rejects.toBe(error);
});
