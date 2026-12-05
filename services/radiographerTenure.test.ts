import { describe, it, expect } from 'vitest';
import ExcelJS from 'exceljs';
import { formatTenureOnDate, addTenureColumn } from './radiographerTenure';
describe('monthly report tenure', () => {
 it('uses completed years and months at report cutoff', () => {
  expect(formatTenureOnDate('2020-12-15','2026-12-14')).toBe('5年11個月');
  expect(formatTenureOnDate('2020-12-15','2026-12-15')).toBe('6年0個月');
  expect(formatTenureOnDate('2024-02-29','2025-02-28')).toBe('1年0個月');
  expect(formatTenureOnDate('2026-01-31','2026-02-28')).toBe('0年1個月');
  for(const date of [undefined,'','2026-02-30','2027-01-01']) expect(formatTenureOnDate(date,'2026-12-31')).toBe('');
 });
 it('preserves merged headings and metric values through actual xlsx roundtrip', async () => {
  const book=new ExcelJS.Workbook(), sheet=book.addWorksheet('月報');
  sheet.mergeCells('A1:D1'); sheet.getCell('A1').value='月報';
  sheet.mergeCells('A2:A3'); sheet.getCell('A2').value='年紀';
  sheet.mergeCells('B2:B3'); sheet.getCell('B2').value='姓名';
  sheet.mergeCells('C2:D2'); sheet.getCell('C2').value='工作量';
  sheet.addRow([30,'同仁',10,20]);
  addTenureColumn(sheet,name=>name==='同仁'?'2年3個月':'');
  const loaded=new ExcelJS.Workbook(); await loaded.xlsx.load(await book.xlsx.writeBuffer());
  const result=loaded.getWorksheet('月報')!;
  expect(result.getCell('B2').value).toBe('年資');
  expect(result.getCell('B3').master.address).toBe('B2');
  expect(result.getRow(4).values).toEqual([,30,'2年3個月','同仁',10,20]);
  expect(result.getCell('E1').master.address).toBe('A1');
  expect(result.getCell('E2').master.address).toBe('D2');
 });
});
