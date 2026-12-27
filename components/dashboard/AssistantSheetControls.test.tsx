import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {beforeEach,describe,expect,it,vi} from 'vitest';
vi.mock('../../services/store',()=>({db:{assistantSync:{pending:false,updatedAt:'',error:''},assistantCancellations:[],refreshAssistantData:vi.fn(),setAssistantCancelled:vi.fn()}}));
import {db} from '../../services/store';
import {AssistantSheetStatus,AssistantCancelledNames,AssistantCancellationDialog} from './AssistantSheetControls';
beforeEach(()=>{db.assistantSync={pending:false,updatedAt:'',error:''};db.assistantCancellations=[];});
describe('assistant source controls',()=>{
 it('provides manual refresh and does not call old data the latest when refresh failed',()=>{
  db.assistantSync={pending:false,updatedAt:'2026-12-27T01:00:00Z',error:'Google offline'};
  const html=renderToStaticMarkup(<AssistantSheetStatus start="2026-12-01" end="2026-12-31"/>);
  expect(html).toContain('更新工讀班表');expect(html).toContain('尚未取得最新名單');expect(html).toContain('保留上次資料');expect(html).toContain('role="alert"');
 });
 it('offers restore only in edit mode and only for cancelled records on this date',()=>{
  db.assistantCancellations=[{date:'2026-12-27',source_name:'小明',cancelled:true,revision:'r',updated_by:'admin',updated_at:''},{date:'2026-12-28',source_name:'小華',cancelled:true,revision:'r2',updated_by:'admin',updated_at:''}];
  const html=renderToStaticMarkup(<AssistantCancelledNames date="2026-12-27" editable onAction={()=>{}}/>);
  expect(html).toContain('小明');expect(html).toContain('恢復');expect(html).not.toContain('小華');
  expect(renderToStaticMarkup(<AssistantCancelledNames date="2026-12-27" editable={false} onAction={()=>{}}/>)).toBe('');
 });
 it('clearly confirms the date/name and explains sheet and restore behavior',()=>{
  const cancel=renderToStaticMarkup(<AssistantCancellationDialog action={{date:'2026-12-27',name:'小明',cancelled:true}} onClose={()=>{}}/>);
  expect(cancel).toContain('2026-12-27');expect(cancel).toContain('小明');expect(cancel).toContain('Google Sheet 原始資料不變');expect(cancel).toContain('確認取消');
  const restore=renderToStaticMarkup(<AssistantCancellationDialog action={{date:'2026-12-27',name:'小明',cancelled:false}} onClose={()=>{}}/>);
  expect(restore).toContain('若最新 Google Sheet 仍有安排');expect(restore).toContain('確認恢復');
 });
});
