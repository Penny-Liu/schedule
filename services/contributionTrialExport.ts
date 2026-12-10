import type {Workbook} from 'exceljs';
import type {ContributionRecord} from './contributionTrial';
import {finalizeExcelWorksheet,initializeExcelWorkbook} from './excelReportUtils';
export interface TrialExportRow {id:string;name:string;group:string;from:string;to:string;units:number;days:number;workloadScore:number|null;extraScore:number|null;score:number|null;pending:number|null;approved:number|null;unrated:number|null;reason:string;}
export function writeContributionTrialWorkbook(book:Workbook,rows:TrialExportRow[],records:ContributionRecord[],parameterNote:string){
 initializeExcelWorkbook(book,'本期貢獻試算');const sheet=book.addWorksheet('本期貢獻試算');
 sheet.addRow(['本期貢獻試算（非核定 PPF、薪資或職等）']);sheet.mergeCells('A1:N1');sheet.addRow([parameterNote]);sheet.mergeCells('A2:N2');
 sheet.addRow(['姓名','分類','開始日','結束日','總單位','計算工作日','每工作日單位','工作量參考分','額外貢獻參考分','試算總分','待覆核件數','通過件數','通過未評分','資料／試算狀態']);
 rows.forEach(row=>sheet.addRow([row.name,row.group,row.from,row.to,row.units,row.days,row.days>0?row.units/row.days:null,row.workloadScore,row.extraScore,row.score,row.pending,row.approved,row.unrated,row.reason||'僅供本次試算']));
 sheet.columns=[14,16,14,14,14,14,18,18,18,16,14,14,16,56].map(width=>({width}));for(const i of [7,8,9,10])sheet.getColumn(i).numFmt='0.0';finalizeExcelWorksheet(sheet,{headerRows:[3],dataStartRow:4,lastColumn:14,freezeRows:3,freezeColumns:1});
 const audit=book.addWorksheet('事件與覆核來源');audit.addRow(['姓名','事件日期','紀錄類型','事件ID','關聯事件ID','填寫者','填寫時間','事件名稱','具體行動','結果','覆核結果','試算參考分','依據／更正原因']);
 records.forEach(record=>audit.addRow([rows.find(row=>row.id===record.staff_id)?.name||record.staff_id,record.event_date,record.kind==='event'?'建立事件':record.kind==='review'?'主管覆核':'更正撤銷',record.id,record.parent_id,record.author_name,record.created_at,record.title,record.action_text,record.result_text,record.decision==='approved'?'通過':record.decision==='rejected'?'未通過':null,record.trial_score,record.note]));
 audit.columns=[14,14,14,38,38,14,28,24,48,48,14,16,56].map(width=>({width}));audit.getColumn(4).hidden=true;audit.getColumn(5).hidden=true;
 finalizeExcelWorksheet(audit,{titleRow:0,headerRows:[1],dataStartRow:2,lastColumn:13,freezeRows:1,freezeColumns:1});
}
