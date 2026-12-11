// @vitest-environment happy-dom
import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import {expect,it,vi} from 'vitest';
import ScheduleReadStatus from './ScheduleReadStatus';
it('shows cross-month coverage, distinguishes read time from source sync, and retries failures',async()=>{
 (globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;
 const host=document.createElement('div'),root=createRoot(host),retry=vi.fn();
 const ranges=[{startDate:'2026-10-31',endDate:'2026-12-02'},{startDate:'2026-11-03',endDate:'2026-12-02'}];
 try{
  await act(async()=>root.render(<ScheduleReadStatus ranges={ranges} ready checkedAt="2026-12-11T01:00:00Z" onRetry={retry}/>));
  expect(host.textContent).toContain('2026-10-31 ～ 2026-12-02');expect(host.textContent).toContain('非 Salesforce');
  await act(async()=>root.render(<ScheduleReadStatus ranges={ranges} ready={false} checkedAt="" error="連線失敗" onRetry={retry}/>));
  expect(host.textContent).toContain('暫停顯示統計');expect(host.textContent).toContain('不代表零');
  await act(async()=>host.querySelector('button')!.click());expect(retry).toHaveBeenCalledOnce();
 }finally{await act(async()=>root.unmount());}
});
