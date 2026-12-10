import {describe,it,expect} from 'vitest';
import ExcelJS from 'exceljs';
import {buildSkillReport,contributionPerDay} from './radiographerSkillReport';
import {addTenureColumn,addMonthlyReportColumn} from './radiographerTenure';
import {RADIOGRAPHER_SKILLS} from './skills';
describe('skill report phase one',()=>{
 it('counts only known distinct qualified skills, separating learning',()=>{
  const report=buildSkillReport({unlockedSkills:['R1','R1','M3','unknown'],learningSkills:['R1','S4','S4']})!;
  expect(report.coverage).toBe('2／12');expect(report.distribution).toBe('R 1／1・MR 1／3・US 0／4・CT 0／3・MG 0／1');
  expect(report.learning).toContain('S4');expect(report.learning).not.toContain('R1');expect(report.details).toHaveLength(12);
  expect(buildSkillReport(undefined)).toBeNull();
 });
 it('reports the requested 11/12 example without MG',()=>{
  const report=buildSkillReport({unlockedSkills:RADIOGRAPHER_SKILLS.filter(s=>s.category!=='Mammo').map(s=>s.id)})!;
  expect(report.coverage).toBe('11／12');expect(report.distribution).toBe('R 1／1・MR 3／3・US 4／4・CT 3／3・MG 0／1');
 });
 it('never produces a daily score without a positive denominator',()=>{
  expect(contributionPerDay(100,4)).toBe(25);expect(contributionPerDay(100,0)).toBeNull();expect(contributionPerDay(100,-1)).toBeNull();
 });
 it('inserts summary columns and preserves repeated headings, merged ranges and workload values in Excel',async()=>{
  const book=new ExcelJS.Workbook(),sheet=book.addWorksheet('月報');
  sheet.mergeCells('A1:D1');sheet.getCell('A1').value='標題';
  sheet.mergeCells('A2:A3');sheet.getCell('A2').value='年紀';
  sheet.mergeCells('B2:B3');sheet.getCell('B2').value='姓名';
  sheet.mergeCells('C2:D2');sheet.getCell('C2').value='工作量';sheet.getCell('C3').value='現場';sheet.getCell('D3').value='遠班';
  sheet.addRow([35,'甲',123,456]);sheet.addRow(['年紀','姓名','現場','遠班']);sheet.addRow([40,'乙',20,30]);
  addTenureColumn(sheet,name=>name==='甲'?'5.0年':'');
  addMonthlyReportColumn(sheet,3,'已具備技能',name=>name==='甲'?'11／12':'');
  addMonthlyReportColumn(sheet,4,'技能分布',name=>name==='甲'?'R 1／1・MR 3／3・US 4／4・CT 3／3・MG 0／1':'');
  addMonthlyReportColumn(sheet,5,'學習中技能',name=>name==='甲'?'MG':'');
  const loaded=new ExcelJS.Workbook();await loaded.xlsx.load(await book.xlsx.writeBuffer());const result=loaded.getWorksheet('月報')!;
  expect(result.getRow(4).values).toEqual([,35,'5.0年','11／12','R 1／1・MR 3／3・US 4／4・CT 3／3・MG 0／1','MG','甲',123,456]);
  expect(result.getCell('H1').master.address).toBe('A1');expect(result.getCell('H2').master.address).toBe('G2');expect(result.getCell('E3').master.address).toBe('E2');
  expect((result.getRow(5).values as ExcelJS.CellValue[]).slice(1,7)).toEqual(['年紀','年資','已具備技能','技能分布','學習中技能','姓名']);
 });
});
