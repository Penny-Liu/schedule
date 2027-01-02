import type { Worksheet } from 'exceljs';
import type { User } from '../types';
import { REPORT_SKILL_GROUPS, buildSkillReport } from './radiographerSkillReport';
import { RADIOGRAPHER_SKILLS } from './skills';
import { finalizeExcelWorksheet } from './excelReportUtils';

/** Value-only monthly exports: move the name column while rebuilding all merged headings. */
export function moveMonthlyNameFirst(sheet:Worksheet,nameColumn:number){
 if(nameColumn<=1)return;
 const merges=(sheet.model.merges||[]).map(range=>({range,value:sheet.getCell(range.split(':')[0]).value}));
 merges.forEach(m=>sheet.unMergeCells(m.range));
 const count=sheet.columnCount,widths=Array.from({length:count},(_,i)=>sheet.getColumn(i+1).width);
 const mapped=(col:number)=>col===nameColumn?1:col<nameColumn?col+1:col;
 sheet.eachRow({includeEmpty:true},row=>{
  const cells=Array.from({length:count},(_,i)=>({value:structuredClone(row.getCell(i+1).value),style:structuredClone(row.getCell(i+1).style)}));
  cells.forEach((cell,i)=>{const target=row.getCell(mapped(i+1));target.value=cell.value;target.style=cell.style;});
 });
 widths.forEach((width,index)=>{sheet.getColumn(mapped(index+1)).width=width;});
 const decode=(s:string)=>{const [,label,r]=/^([A-Z]+)(\d+)$/.exec(s)!;return {row:Number(r),col:[...label].reduce((n,c)=>n*26+c.charCodeAt(0)-64,0)};};
 for(const merge of merges){
  const [a,b=a]=merge.range.split(':').map(decode);
  const cols=Array.from({length:b.col-a.col+1},(_,i)=>mapped(a.col+i)).sort((a,b)=>a-b);
  if(cols.at(-1)!-cols[0]+1!==cols.length)throw new Error('無法安全重排合併欄位');
  sheet.mergeCells(a.row,cols[0],b.row,cols.at(-1)!);sheet.getCell(a.row,cols[0]).value=merge.value;
 }
 sheet.getColumn(1).width=14;
}
export function emphasizeMonthlyNames(sheet:Worksheet,names:string[]){
 const known=new Set(names);
 sheet.eachRow(row=>{
  const cell=row.getCell(1);
  if(cell.value==='姓名'||known.has(String(cell.value??''))){
   cell.font={...cell.font,name:'微軟正黑體',size:11,bold:true,color:{argb:'FF17365D'}};
   cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFEAF2F8'}};
   cell.alignment={...cell.alignment,horizontal:'left',vertical:'middle',wrapText:false};
  }
 });
 sheet.pageSetup={...sheet.pageSetup,printTitlesColumn:'A:A'};
}

/** Apply after formatting: age, name, then the existing monthly metrics. */
export function placeMonthlyAgeBeforeName(sheet:Worksheet){
 moveMonthlyNameFirst(sheet,2);
 sheet.getColumn(1).width=7;
 sheet.getColumn(2).width=14;
 sheet.views=sheet.views.map(view=>view.state==='frozen'
  ? {...view,xSplit:2,topLeftCell:`C${(view.ySplit||0)+1}`}
  : view);
 sheet.pageSetup={...sheet.pageSetup,printTitlesColumn:'A:B'};
}
export const skillMatrixColumns=REPORT_SKILL_GROUPS.flatMap(group=>RADIOGRAPHER_SKILLS.filter(s=>s.category===group.category));
export function writeSkillReviewMatrix(sheet:Worksheet,rows:{name:string;group:string;user:User}[],snapshot:string,range:string){
 const total=3+skillMatrixColumns.length;
 sheet.addRow(['技能明細：人員與技能矩陣']);sheet.mergeCells(1,1,1,total);
 sheet.addRow([`技能擷取 ${snapshot}；工作量期間 ${range}。具備＝綠色，學習中＝橘色，—＝未具備。目前登錄狀態，非歷史月底快照。`]);sheet.mergeCells(2,1,2,total);
 sheet.addRow(['姓名','分類','已具備']);sheet.addRow(['','','',...skillMatrixColumns.map(s=>`${s.id}\n${s.name}`)]);
 for(let col=1;col<=3;col++)sheet.mergeCells(3,col,4,col);
 const colors=['FF336B87','FF677AB5','FF397D74','FF9C7956','FF9D5C72'];
 let column=4;
 REPORT_SKILL_GROUPS.forEach((group,index)=>{
  const skills=skillMatrixColumns.filter(s=>s.category===group.category);
  if(skills.length>1)sheet.mergeCells(3,column,3,column+skills.length-1);
  sheet.getCell(3,column).value=group.label;
  for(let col=column;col<column+skills.length;col++)for(const row of [3,4]){
   const cell=sheet.getCell(row,col);cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:colors[index]}};cell.font={name:'微軟正黑體',size:10,bold:true,color:{argb:'FFFFFFFF'}};
  }
  column+=skills.length;
 });
 for(const person of rows){
  const report=buildSkillReport(person.user)!;
  const statuses=skillMatrixColumns.map(skill=>report.details.find(s=>s.id===skill.id)!.status);
  const row=sheet.addRow([person.name,person.group,report.coverage,...statuses.map(status=>status==='未具備'?'—':status==='已具備'?'具備':'學習中')]);
  row.height=26;
  statuses.forEach((status,index)=>{
   const cell=row.getCell(index+4),qualified=status==='已具備',learning=status==='學習中';
   cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:qualified?'FFE2F0E9':learning?'FFFFF0D9':'FFF2F4F7'}};
   cell.font={name:'微軟正黑體',size:10,bold:qualified||learning,color:{argb:qualified?'FF226044':learning?'FF9B5700':'FF8A939F'}};
  });
 }
 sheet.columns=[14,16,12,...skillMatrixColumns.map(()=>12)].map(width=>({width}));
 finalizeExcelWorksheet(sheet,{headerRows:[3,4],dataStartRow:5,lastColumn:total,freezeRows:4,freezeColumns:1,autoFilter:false});
 sheet.getRow(4).height=42;sheet.getRow(2).height=30;
 emphasizeMonthlyNames(sheet,rows.map(r=>r.name));
}

/** Read at 100%, print at actual size, and preserve existing semantic colors. */
export function optimizeMonthlyReadability(sheet:Worksheet,options:{names:string[];headerRows?:number[];skillTextColumns?:number[]}){
 const known=new Set(options.names),headers=new Set(options.headerRows||[]),totalColumns=new Set<number>();
 sheet.eachRow(row=>{
  if(row.getCell(1).value==='姓名')headers.add(row.number);
 });
 for(const rowNumber of headers){
  const row=sheet.getRow(rowNumber);
  row.eachCell((cell,col)=>{if(['總單位','總加權','工作量總單位'].includes(String(cell.value)))totalColumns.add(col);});
 }
 sheet.eachRow(row=>{
  const name=String(row.getCell(1).value??''),data=known.has(name),header=headers.has(row.number);
  row.eachCell({includeEmpty:true},(cell,col)=>{
   const minimum=row.number===1&&!header&&options.headerRows?.length?16:header||data?11:10;
   cell.font={...cell.font,name:'微軟正黑體',size:Math.max(cell.font.size||minimum,minimum)};
   if(data&&col===1)cell.font={...cell.font,size:12,bold:true};
   if(data&&totalColumns.has(col)){
    cell.font={...cell.font,size:12,bold:true,color:{argb:'FF8B4A16'}};
    cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFFFEFD9'}};
   }
   if(data&&typeof cell.value==='number')cell.numFmt=Number.isInteger(cell.value)?'#,##0':'#,##0.0';
  });
  if(row.number===1&&!header&&options.headerRows?.length){
   row.getCell(1).font={...row.getCell(1).font,bold:true};
   row.getCell(1).alignment={...row.getCell(1).alignment,horizontal:'left',vertical:'middle',wrapText:true};
   row.height=Math.max(row.height||0,32);
  }
  if(header)row.height=Math.max(row.height||0,34);
  if(data)row.height=Math.max(row.height||0,30);
 });
 sheet.views=(sheet.views.length?sheet.views:[{state:'normal' as const}]).map(view=>({...view,zoomScale:100,zoomScaleNormal:100,showGridLines:false}));
 // Do not squeeze dozens of columns onto one printed page.
 sheet.pageSetup={...sheet.pageSetup,fitToPage:false,scale:100,fitToWidth:0,fitToHeight:0,printTitlesColumn:'A:A'};
 for(const col of options.skillTextColumns||[])sheet.getColumn(col).hidden=true;
 if(options.skillTextColumns?.length){
  for(const col of options.skillTextColumns)sheet.getColumn(col).outlineLevel=1;
  sheet.properties.outlineLevelCol=1;
  sheet.properties.outlineProperties={summaryRight:false,summaryBelow:true};
 }
 const visibleWidth=Array.from({length:sheet.columnCount},(_,i)=>sheet.getColumn(i+1)).filter(col=>!col.hidden).reduce((sum,col)=>sum+(col.width||10),0);
 sheet.eachRow(row=>{
  const first=row.getCell(1),second=row.getCell(2);
  if(headers.has(row.number)||known.has(String(first.value))||!first.isMerged||second.master.address!==first.master.address||typeof first.value!=='string')return;
  const units=[...first.value].reduce((sum,char)=>sum+(char.charCodeAt(0)>255?2:1),0);
  const size=first.font.size||10;
  row.height=Math.max(row.height||20,Math.ceil(units*size/10/Math.max(visibleWidth,20))*(size+4)+8);
  first.alignment={...first.alignment,vertical:'middle',wrapText:true};
 });
}

/** Compact two-line heading stays legible at 100% and on the first printed page. */
export function setMonthlyReportTitle(sheet:Worksheet,title:string,subtitle:string){
 const cell=sheet.getCell('A1');
 cell.value={richText:[
  {text:`${title}\n`,font:{name:'微軟正黑體',size:20,bold:true,color:{argb:'FF17365D'}}},
  {text:subtitle,font:{name:'微軟正黑體',size:12,bold:false,color:{argb:'FF52677D'}}},
 ]};
 cell.font={name:'微軟正黑體',size:20,bold:true,color:{argb:'FF17365D'}};
 cell.alignment={horizontal:'left',vertical:'middle',wrapText:true};
 sheet.getRow(1).height=64;
}
