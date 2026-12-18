/** Project work is available at both campuses, independent of optional custom task lists. */
export const HM_REQUIRED_TASKS=['專案'];
export function withHMRequiredTasks(tasks:readonly string[]){return [...new Set([...tasks,...HM_REQUIRED_TASKS])];}
/** Presets follow staff membership; the workplace marker never changes their settings. */
export function hmEditorCampus(home:string|undefined,view:string){
 return ['北投','大直'].includes(home||'')?home!:view;
}

/** Retain a saved custom time alongside the home-campus presets. */
export function hmEditorTimeOptions(originalTimes:readonly string[],selectedTime:string){
 return [...new Set([...originalTimes,selectedTime].map(time=>time.trim()).filter(Boolean))];
}

export const DAZHI_STATION_TASKS:Record<string,string[]>={
 'H+HA':['主控','輔控','問診','問1','問2','抽1','抽2','基A','基B','前流','後流','外流動','英文接待','晚班','套組合對','CIS','檢前','行政','排班','Call班','供餐','講座'],
 G:['診1','診2','診4','洗滌','流動','洗流','POR','CIS','檢前','行政'],
 A:['麻1','麻2','POR','CIS','檢前','行政'],
 R:['早班','中班','晚班','檢前通知','供餐','行政','CIS'],
 D:['營1','營2','營3','代謝','線上','講座','CIS'],
 M:['早班','晚班'],
};
export function hmTaskStationKey(station:string,campus='大直'){
 const key=station.trim().split(/\s+/).filter(part=>!part.includes(':')).join('');
 return campus==='大直'&&['H','HA','H+HA'].includes(key)?'H+HA':key;
}
export function hmStationTasks(campus:string,station:string,saved:Record<string,string[]>|undefined,legacy:string[]){
 const key=hmTaskStationKey(station,campus);if(!key||key==='假')return [];
 const configured=saved?.[key];
 // Keep the existing shared project task available; historical roster values are never rewritten.
 return withHMRequiredTasks(configured ?? (campus==='大直' ? DAZHI_STATION_TASKS[key] ?? [] : legacy));
}
