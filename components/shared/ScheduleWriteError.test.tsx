// @vitest-environment happy-dom
import React from 'react';
import {createRoot} from 'react-dom/client';
import {act} from 'react';
import {it,expect,vi} from 'vitest';
import ScheduleWriteError from './ScheduleWriteError';
(globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;
it('keeps the conflict reason and explicit reload available without retrying a stale draft',async()=>{
 const node=document.createElement('div'),root=createRoot(node),reload=vi.fn(),close=vi.fn();
 await act(async()=>root.render(<ScheduleWriteError error="班表已更新，未覆寫" onReload={reload} onClose={close}/>));
 expect(node.querySelector('[role=alert]')?.textContent).toContain('班表已更新，未覆寫');expect(node.textContent).toContain('重新開啟編輯');
 await act(async()=>node.querySelector('button')!.click());expect(reload).toHaveBeenCalledTimes(1);expect(close).not.toHaveBeenCalled();
 await act(async()=>root.unmount());
});
