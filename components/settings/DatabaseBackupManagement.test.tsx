import React from 'react';
import {describe,expect,it} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import {readFileSync} from 'node:fs';
import DatabaseBackupManagement from './DatabaseBackupManagement';
describe('database maintenance screen',()=>{
 it('offers complete backup and category preview without initially exposing deletion',()=>{
  const html=renderToStaticMarkup(<DatabaseBackupManagement/>);
  expect(html).toContain('完整備份');expect(html).toContain('分類封存清理');
  expect(html).toContain('預覽封存範圍與筆數');expect(html).not.toContain('清除已備份資料');
  expect(html).toContain('醫師檢查量');expect(html).toContain('健管 Slot');
  expect(html).toContain('Auth');expect(html).toContain('Storage');
 });
 it('removes obsolete repair, force-clear and incomplete LINE template controls',()=>{
  const source=readFileSync(new URL('../../pages/SettingsPage.tsx',import.meta.url),'utf8');
  expect(source).not.toContain('資料庫維護 (異常修復)');expect(source).not.toContain('核彈選項');
  expect(source).not.toContain('Line 複製格式設定');expect(source).not.toContain('purgeOldData');
  expect(source).toContain('isSystemAdmin && <DatabaseBackupManagement');
 });
});
