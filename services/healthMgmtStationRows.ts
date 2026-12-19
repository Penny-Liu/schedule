import {hmTaskNames} from './healthMgmtProject';
export const HM_STATION_ROWS:Record<string,string[]>={
 H:['問診','抽血','基礎','外流動','主控','輔控','專案','其它','未排班人員'],
 G:['診1','診2','診4','洗滌','流動','POR','麻1','麻2','麻3','其它','未排班人員'],
 R:['早班','中班','晚班','其它','未排班人員'],
 D:['營1','營2','營3','其它','未排班人員'],
};
const aliases:Record<string,string[]>={
 問診:['問診','問1','問2','問１','問２'],抽血:['抽血','抽1','抽2','抽１','抽２'],
 基礎:['基礎','基A','基B','基礎A','基礎B','基礎Ａ','基礎Ｂ'],外流動:['外流動','前流','後流'],
 洗滌:['洗滌','洗流'],流動:['流動','洗流'],
};
export function hmOtherTasks(group:string,tasks:string|string[]|undefined):string[]{
 const known=(HM_STATION_ROWS[group]||[]).filter(row=>!['其它','未排班人員'].includes(row)).flatMap(row=>aliases[row]||[row]);
 return [...new Set(hmTaskNames(tasks).filter(task=>!known.includes(task)))];
}
/** A person may occupy several rows, but aliases never duplicate a person within one row. */
export function hmTaskRows(group:string,tasks:string|string[]|undefined):string[]{
 const rows=HM_STATION_ROWS[group];if(!rows)return [];
 const names=hmTaskNames(tasks);
 const matching=rows.filter(row=>!['其它','未排班人員'].includes(row)&&(aliases[row]||[row]).some(name=>names.includes(name)));
 if(!matching.length&&hmOtherTasks(group,tasks).length)matching.push('其它');
 return matching.length?matching:['未排班人員'];
}
export function hmSiteAssignment(group:string,row:string,existingStation=''){
 if(!HM_STATION_ROWS[group])return {station:existingStation,task:''};
 const station=group==='H' ? (existingStation==='HA'?'HA':'H') : group==='G' ? (/^麻[123]$/.test(row)?'A':row==='POR'&&existingStation==='A'?'A':'G') : group;
 const task=['其它','未排班人員'].includes(row)?'':row==='抽血'?'抽1':row==='基礎'?'基A':row;
 return {station,task};
}
