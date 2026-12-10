import {expect,it} from 'vitest';
import {statisticsDataState} from './statisticsDataState';
import type {StatisticsSyncAttempt} from './statisticsSyncStatus';
const attempt:StatisticsSyncAttempt={module:'health_mgmt',exam_date:'2026-11-30',attempted_at:'2026-12-10T01:00:00Z',status:'success',checked_at:'2026-12-10T01:01:00Z',content_changed:false};
it('zero is only confirmed when a complete successful snapshot exists',()=>{
 expect(statisticsDataState({date:attempt.exam_date,ready:false,zero:true}).kind).toBe('missing');
 expect(statisticsDataState({date:attempt.exam_date,ready:true,zero:true,attempt}).kind).toBe('zero');
 expect(statisticsDataState({date:attempt.exam_date,ready:true,zero:false,attempt}).label).toContain('內容未變');
});
it('failed attempts retain a previous good value and show the last successful check',()=>{
 const state=statisticsDataState({date:attempt.exam_date,ready:true,zero:true,attempt:{...attempt,status:'failed'}});
 expect(state.usable).toBe(true);expect(state.kind).toBe('failed');expect(state.label).toContain('上次成功資料');expect(state.checkedAt).toBe(attempt.checked_at);
 expect(statisticsDataState({date:attempt.exam_date,ready:false,zero:true,attempt:{...attempt,status:'failed',checked_at:null}}).usable).toBe(false);
});
it('an interrupted process stays unconfirmed instead of becoming zero',()=>{
 const state=statisticsDataState({date:attempt.exam_date,ready:false,zero:true,attempt:{...attempt,status:'running'}},Date.parse(attempt.attempted_at)+16*60*1000);
 expect(state.label).toContain('未完成');expect(state.usable).toBe(false);
});
