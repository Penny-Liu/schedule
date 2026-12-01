import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {describe,expect,it} from 'vitest';
import DatabaseRestore from './DatabaseRestore';
describe('restore initial state',()=>{
 it('offers file selection and preservation rules without enabling restore before preview',()=>{
  const html=renderToStaticMarkup(<DatabaseRestore/>);
  expect(html).toContain('備份檔還原');expect(html).toContain('只補回缺少的資料');expect(html).toContain('type="file"');
  expect(html).not.toContain('確認補回缺少的資料');expect(html).not.toContain('輸入確認還原');
 });
});
