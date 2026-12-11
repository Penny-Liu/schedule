// @vitest-environment happy-dom
import React,{act} from 'react';
import {createRoot,type Root} from 'react-dom/client';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
const mocks=vi.hoisted(()=>({copy:vi.fn()}));
vi.mock('../../services/clipboard',()=>({copyTextToClipboard:mocks.copy}));
import AppErrorBoundary from './AppErrorBoundary';
let root:Root,container:HTMLDivElement;
beforeEach(()=>{(globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;vi.spyOn(console,'error').mockImplementation(()=>{});mocks.copy.mockReset();container=document.createElement('div');document.body.appendChild(container);root=createRoot(container);});
afterEach(async()=>{await act(async()=>root.unmount());container.remove();vi.restoreAllMocks();});
function Broken():React.ReactNode{throw new RangeError('nonSundayCount must be a non-negative integer');}
async function mount(){await act(async()=>root.render(<AppErrorBoundary><Broken/></AppErrorBoundary>));}
async function copy(){const button=[...container.querySelectorAll('button')].find(b=>b.textContent==='複製錯誤資訊')!;await act(async()=>button.dispatchEvent(new MouseEvent('click',{bubbles:true})));}
it('shows Chinese recovery actions and copies diagnostic text after a user click',async()=>{
 mocks.copy.mockResolvedValue(true);await mount();expect(container.textContent).toContain('畫面暫時無法開啟');expect(container.textContent).toContain('重新整理 App');expect(mocks.copy).not.toHaveBeenCalled();await copy();expect(container.textContent).toContain('錯誤資訊已複製');expect(mocks.copy.mock.calls[0][0]).toContain('nonSundayCount');
});
it('provides selectable text and does not claim success when clipboard copying fails',async()=>{
 mocks.copy.mockResolvedValue(false);await mount();await copy();expect(container.textContent).toContain('無法自動複製');const text=container.querySelector('textarea')!;expect(text.readOnly).toBe(true);expect(text.value).toContain('瀏覽器：');expect(text.value).toContain('nonSundayCount');
});
