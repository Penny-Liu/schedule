// @vitest-environment happy-dom
import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import {expect,it,vi} from 'vitest';
import ShiftChangeReview from './ShiftChangeReview';
it('requires explicit confirmation and disables actions while saving',async()=>{
 (globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;
 const host=document.createElement('div'),root=createRoot(host),confirm=vi.fn(),cancel=vi.fn();
 const shift={id:'a',userId:'a',date:'2026-12-15',station:'CT',specialRoles:['開機']};
 const render=(saving=false)=>root.render(<ShiftChangeReview shift={shift} name="同仁甲" warnings={['請確認共同作業安排']} saving={saving} onConfirm={confirm} onCancel={cancel}/>);
 try{
  await act(async()=>render());expect(confirm).not.toHaveBeenCalled();expect(host.textContent).toContain('2026-12-15');
  await act(async()=>host.querySelectorAll('button')[0].click());expect(cancel).toHaveBeenCalledOnce();expect(confirm).not.toHaveBeenCalled();
  await act(async()=>host.querySelectorAll('button')[1].click());expect(confirm).toHaveBeenCalledOnce();
  await act(async()=>render(true));expect([...host.querySelectorAll('button')].every(b=>b.disabled)).toBe(true);
 }finally{await act(async()=>root.unmount());}
});
