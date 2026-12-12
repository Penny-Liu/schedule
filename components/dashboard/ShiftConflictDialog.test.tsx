// @vitest-environment happy-dom
import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import {expect,it,vi} from 'vitest';
import ShiftConflictDialog from './ShiftConflictDialog';
it('keeps the comparison visible until the user explicitly reloads and never offers force overwrite',async()=>{
 (globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;const host=document.createElement('div'),root=createRoot(host),reload=vi.fn(),close=vi.fn();
 try{
  await act(async()=>root.render(<ShiftConflictDialog message={'目前：US1\n本次：CT'} loading={false} onReload={reload} onClose={close}/>));
  expect(host.textContent).toContain('目前：US1');expect(host.textContent).toContain('本次：CT');expect(reload).not.toHaveBeenCalled();expect(host.textContent).not.toContain('強制覆寫');
  await act(async()=>host.querySelectorAll('button')[1].click());expect(reload).toHaveBeenCalledOnce();
  await act(async()=>root.render(<ShiftConflictDialog message="核對中" loading onReload={reload} onClose={close}/>));expect([...host.querySelectorAll('button')].every(b=>b.disabled)).toBe(true);
 }finally{await act(async()=>root.unmount());}
});
