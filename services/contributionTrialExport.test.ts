import ExcelJS from 'exceljs';import {describe,it,expect} from 'vitest';
import {writeContributionTrialWorkbook} from './contributionTrialExport';
import type {ContributionRecord} from './contributionTrial';
describe('trial Excel snapshot',()=>{
 it('preserves missing versus valid zero, parameters, sources and frozen names after reopening',async()=>{
  const book=new ExcelJS.Workbook();
  const event={id:'e',staff_id:'a',kind:'event',parent_id:null,event_date:'2026-11-30',record_date:'2026-11-30',category:'support',title:'跨區支援',action_text:'支援交接',result_text:'完成',author_name:'甲',created_by:'a',created_at:'2026-11-30T10:00:00Z',note:null,decision:null,trial_score:null} as ContributionRecord;
  writeContributionTrialWorkbook(book,[{id:'a',name:'甲',group:'技術組',from:'2026-11-03',to:'2026-12-02',units:0,days:20,workloadScore:0,extraScore:null,score:null,pending:1,approved:0,unrated:0,reason:'額外貢獻待補'}],[event],'工作量80%；額外20%；日均100分基準30');
  const saved=new ExcelJS.Workbook();await saved.xlsx.load(await book.xlsx.writeBuffer());const sheet=saved.getWorksheet('本期貢獻試算')!,source=saved.getWorksheet('事件與覆核來源')!;
  expect(sheet.getCell('A4').value).toBe('甲');expect(sheet.getCell('H4').value).toBe(0);expect(sheet.getCell('I4').value).toBeNull();expect(sheet.getCell('J4').value).toBeNull();expect(sheet.getCell('A2').value).toContain('日均100分基準30');expect(sheet.views[0]).toMatchObject({state:'frozen',xSplit:1,ySplit:3});expect(source.getCell('H2').value).toBe('跨區支援');expect(source.getColumn(4).hidden).toBe(true);expect(source.views[0]).toMatchObject({xSplit:1,ySplit:1});
 });
});
