import fs from 'node:fs/promises';
import ExcelJS from 'exceljs';
import {describe,it,expect} from 'vitest';
import type {User} from '../types';
import {moveMonthlyNameFirst,emphasizeMonthlyNames,writeSkillReviewMatrix,optimizeMonthlyReadability,setMonthlyReportTitle,placeMonthlyAgeBeforeName} from './monthlyReportLayout';
import {addTenureColumn,addMonthlyReportColumn} from './radiographerTenure';
import {finalizeExcelWorksheet} from './excelReportUtils';
describe('monthly review layout',()=>{
 it('puts names first, freezes them and preserves values and merged headings after reopening',async()=>{
  const book=new ExcelJS.Workbook(),sheet=book.addWorksheet('工作量統計');
  sheet.mergeCells('A1:D1');sheet.getCell('A1').value='月報';sheet.mergeCells('A2:A3');sheet.getCell('A2').value='年紀';sheet.mergeCells('B2:B3');sheet.getCell('B2').value='姓名';sheet.mergeCells('C2:D2');sheet.getCell('C2').value='工作量';sheet.getCell('C3').value='現場';sheet.getCell('D3').value='遠班';
  sheet.addRow([35,'同仁甲',123,456]);sheet.addRow(['年紀','姓名','現場','遠班']);sheet.addRow([40,'同仁乙',20,30]);
  addTenureColumn(sheet,name=>name==='同仁甲'?'5.0年':'');
  addMonthlyReportColumn(sheet,3,'已具備技能',name=>name==='同仁甲'?'2／12':'');
  addMonthlyReportColumn(sheet,4,'技能分布',()=> '');addMonthlyReportColumn(sheet,5,'學習中技能',()=> '');
  moveMonthlyNameFirst(sheet,6);finalizeExcelWorksheet(sheet,{headerRows:[2,3],dataStartRow:4,lastColumn:8,freezeRows:3,freezeColumns:1});emphasizeMonthlyNames(sheet,['同仁甲','同仁乙']);
  sheet.getCell('A1').font={name:'微軟正黑體',size:16,bold:true};
  optimizeMonthlyReadability(sheet,{names:['同仁甲','同仁乙'],headerRows:[2,3],skillTextColumns:[5,6]});
  const reopened=new ExcelJS.Workbook();await reopened.xlsx.load(await book.xlsx.writeBuffer());const saved=reopened.getWorksheet('工作量統計')!;
  expect(Array.from({length:8},(_,i)=>saved.getCell(4,i+1).value)).toEqual(['同仁甲',35,'5.0年','2／12',null,null,123,456]);
  expect(saved.getCell('A2').value).toBe('姓名');expect(saved.getCell('A3').master.address).toBe('A2');expect(saved.getCell('H2').master.address).toBe('G2');
  expect((saved.getRow(5).values as ExcelJS.CellValue[]).slice(1,5)).toEqual(['姓名','年紀','年資','已具備技能']);
  expect(saved.views[0]).toMatchObject({state:'frozen',xSplit:1,ySplit:3});expect(saved.getCell('A4').font.bold).toBe(true);expect(saved.pageSetup.printTitlesColumn).toBe('A:A');
  placeMonthlyAgeBeforeName(saved);
  const finalBook=new ExcelJS.Workbook();await finalBook.xlsx.load(await reopened.xlsx.writeBuffer());const finalSheet=finalBook.getWorksheet('工作量統計')!;
  expect(Array.from({length:8},(_,i)=>finalSheet.getCell(4,i+1).value)).toEqual([35,'同仁甲','5.0年','2／12',null,null,123,456]);
  expect(finalSheet.getCell('A2').value).toBe('年紀');expect(finalSheet.getCell('B2').value).toBe('姓名');
  expect(finalSheet.getCell('B3').master.address).toBe('B2');expect(finalSheet.getCell('H2').master.address).toBe('G2');
  expect((finalSheet.getRow(5).values as ExcelJS.CellValue[]).slice(1,5)).toEqual(['年紀','姓名','年資','已具備技能']);
  expect(finalSheet.views[0]).toMatchObject({state:'frozen',xSplit:2,ySplit:3,topLeftCell:'C4'});
  expect(finalSheet.getCell('B4').font).toMatchObject({bold:true,size:12});expect(finalSheet.getColumn(5).hidden).toBe(true);
  expect(finalSheet.pageSetup.printTitlesColumn).toBe('A:B');
  if(process.env.MONTHLY_REPORT_PREVIEW)await fs.writeFile(process.env.MONTHLY_REPORT_PREVIEW,Buffer.from(await book.xlsx.writeBuffer()));
 });
 it('groups all twelve skills horizontally with one colored row per person',async()=>{
  const book=new ExcelJS.Workbook(),sheet=book.addWorksheet('技能明細');
  const user={id:'demo',name:'示範甲',unlockedSkills:['R1','M1'],learningSkills:['S3']} as User;
  writeSkillReviewMatrix(sheet,[{name:'示範甲',group:'技術組',user},{name:'示範乙',group:'培育組',user:{...user,id:'demo2',unlockedSkills:['C1','C2','C3'],learningSkills:['MG']}}],'2026-12-09','2026-11-03～2026-12-02');
  optimizeMonthlyReadability(sheet,{names:['示範甲','示範乙'],headerRows:[3,4]});
  const reopened=new ExcelJS.Workbook();await reopened.xlsx.load(await book.xlsx.writeBuffer());const saved=reopened.getWorksheet('技能明細')!;
  expect(saved.getCell('A1').font.size).toBeGreaterThanOrEqual(16);expect(saved.rowCount).toBe(6);expect(saved.columnCount).toBe(15);expect(saved.getCell('A5').value).toBe('示範甲');expect(saved.getCell('C5').value).toBe('2／12');expect(saved.getCell('D5').value).toBe('具備');expect(saved.getCell('J5').value).toBe('學習中');expect(saved.getCell('O5').value).toBe('—');
  expect(saved.views[0]).toMatchObject({state:'frozen',xSplit:1,ySplit:4});expect(saved.getCell('D5').fill).toMatchObject({fgColor:{argb:'FFE2F0E9'}});expect(saved.getCell('J5').fill).toMatchObject({fgColor:{argb:'FFFFF0D9'}});
  if(process.env.SKILL_REVIEW_PREVIEW)await fs.writeFile(process.env.SKILL_REVIEW_PREVIEW,Buffer.from(await book.xlsx.writeBuffer()));
 });
 it('keeps original values/colors, enlarges text and prevents fit-to-one-page shrinking',async()=>{
  const book=new ExcelJS.Workbook(),sheet=book.addWorksheet('排序');
  sheet.addRow(['姓名','年紀','年資','已具備技能','技能分布','學習中技能','總單位']);
  sheet.addRow(['甲',35,'5.0年','11／12','完整分布','MG',12345]);
  sheet.getCell('G2').font={name:'微軟正黑體',size:9};sheet.getCell('D2').fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFE2F0E9'}};
  finalizeExcelWorksheet(sheet,{titleRow:0,headerRows:[1],dataStartRow:2,freezeRows:1,freezeColumns:1});
  optimizeMonthlyReadability(sheet,{names:['甲'],headerRows:[1],skillTextColumns:[5,6]});
  const reopened=new ExcelJS.Workbook();await reopened.xlsx.load(await book.xlsx.writeBuffer());const saved=reopened.getWorksheet('排序')!;
  expect(saved.views[0]).toMatchObject({state:'frozen',xSplit:1,ySplit:1,zoomScale:100});
  expect(saved.pageSetup).toMatchObject({fitToPage:false,scale:100});
  expect(saved.getCell('A2').font).toMatchObject({size:12,bold:true});expect(saved.getCell('G2').font).toMatchObject({size:12,bold:true});expect(saved.getCell('G2').value).toBe(12345);
  expect(saved.getCell('D2').fill).toMatchObject({fgColor:{argb:'FFE2F0E9'}});expect(saved.getColumn(5)).toMatchObject({hidden:true,outlineLevel:1});expect(saved.getCell('E2').value).toBe('完整分布');expect(saved.getCell('F2').value).toBe('MG');expect(saved.getRow(2).height).toBeGreaterThanOrEqual(30);
 });

 it('preserves a large two-line month and cycle heading in the saved Excel',async()=>{
  const book=new ExcelJS.Workbook(),sheet=book.addWorksheet('工作量統計');sheet.mergeCells('A1:H1');
  setMonthlyReportTitle(sheet,'2026年 12月放射師工作量統計','排班週期：第12週期（12/03-12/31）');
  const reopened=new ExcelJS.Workbook();await reopened.xlsx.load(await book.xlsx.writeBuffer());const saved=reopened.getWorksheet('工作量統計')!;
  expect(saved.getCell('A1').value).toMatchObject({richText:[{text:'2026年 12月放射師工作量統計\n',font:{size:20,bold:true}},{text:'排班週期：第12週期（12/03-12/31）',font:{size:12}}]});
  expect(saved.getRow(1).height).toBe(64);expect(saved.getCell('A1').alignment).toMatchObject({horizontal:'left',wrapText:true});expect(saved.getCell('H1').master.address).toBe('A1');
 });

});
