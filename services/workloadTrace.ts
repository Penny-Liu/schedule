export interface UnitTrace {field:string;quantity:number;weight:number;units:number;source:string;}
export interface TeachingTrace {date:string;student:string;field:string;amount:number;source:'人工分配'|'自動分攤';}
export interface WorkdayTrace {date:string;station:string;roles:string[];included:boolean;throughCutoff:boolean;reason:string;}
/** The same contributions power both displayed totals and their read-only explanation. */
export function workloadUnitBreakdown(row:Record<string,any>,fields:readonly string[],weights:Record<string,number>):UnitTrace[]{
 return fields.filter(field=>!['floorControlOrders','floorControlPercentage'].includes(field)).map(field=>{
  if(field==='floorControl')return {field,quantity:row.floorControlOrders||0,weight:(weights.floorControlPercentage??12)/100,units:row.floorControlScore||0,source:'每日場控醫令 × 場控比例加總'};
  let weight=weights[field];
  if(field.endsWith('Teaching')&&weight===undefined)weight=weights[field.replace('Teaching','')]||0;
  const quantity=row[field]||0;
  return {field,quantity,weight:weight||0,units:quantity*(weight||0),source:field.endsWith('Teaching')?'教學分配（含彙總取整）':field==='proofreader'?'影像校對工作量':field==='assist'||field==='scheduler'?'班表任務':'檢查／報告工作量'};
 });
}
export const sumWorkloadUnits=(row:Record<string,any>,fields:readonly string[],weights:Record<string,number>)=>workloadUnitBreakdown(row,fields,weights).reduce((sum,line)=>sum+line.units,0);
