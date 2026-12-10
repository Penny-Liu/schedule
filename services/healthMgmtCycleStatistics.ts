import type {HealthMgmtStaff,HealthMgmtShift,Holiday,RosterCycle} from '../types';
import {effectiveHMCycle,hmCycleDates,type HMCampus,type HMPersonalCycle} from './healthMgmtPersonalCycles';
import {hmShiftCampus,isHMHomeStaff,selectHMPeriodStaff} from './healthMgmtRoster';
import {hmTaskNames} from './healthMgmtProject';
export type HMStatisticsScope='person'|'campus';
const baseStation=(station:string)=>station.trim().replace(/^\S*:\S*\s+/, '');
const isWorking=(station:string)=>!!station&&!/^(?:假|休|V|E|補|病|特|外)(?:$|[\s（(])/.test(station);
const endoscopy=(station:string)=>/^(?:G(?:$|[^A-Z])|腸胃|內視鏡|診[1-4]|POR|洗滌|洗流|流動)/.test(station);
export function calculateHMCycleStatistics(staff:HealthMgmtStaff[],shifts:HealthMgmtShift[],stations:string[],holidays:Holiday[],dates:string[],campus:string,cycle:RosterCycle|undefined,overrides:HMPersonalCycle[],scope:HMStatisticsScope='campus'){
 const byPersonDate=new Map<string,HealthMgmtShift[]>();
 for(const shift of shifts){const key=JSON.stringify([shift.userId,shift.date]);const rows=byPersonDate.get(key)||[];rows.push(shift);byPersonDate.set(key,rows);}
 const roster=selectHMPeriodStaff(staff,shifts,campus,cycle?.startDate||dates[0]||'',cycle?.endDate||dates.at(-1)||'',cycle,overrides);
 return roster.map(person=>{
  const home=isHMHomeStaff(person,campus),allCampuses=scope==='person'&&home;
  const effective=cycle&&(campus==='北投'||campus==='大直')?(home?effectiveHMCycle(person,cycle,campus as HMCampus,overrides):{startDate:cycle.startDate,endDate:cycle.endDate,memo:'支援人員，僅計本院班表',customized:false,dates:hmCycleDates(cycle.startDate,cycle.endDate)}):{dates,startDate:dates[0]||'',endDate:dates.at(-1)||'',memo:'',customized:false};
  const counts:Record<string,number>={},roleCounts:Record<string,number>={主控:0,輔控:0,晚班:0,call班:0,排班:0,外流動:0},campusCounts:Record<string,number>={北投:0,大直:0,未指定:0};let total=0,weekday=0,holidayCount=0;
  for(const date of effective.dates.filter(date=>(!person.hireDate||date>=person.hireDate)&&(!person.terminationDate||date<=person.terminationDate))){
   // Count a person once per working day, including legacy duplicate rows only once per role/station.
   const rows=(byPersonDate.get(JSON.stringify([person.id,date]))||[]).filter(s=>allCampuses||campus==='全部'||hmShiftCampus(s,person)===campus).filter(s=>isWorking(baseStation(s.station||'')));
   if(!rows.length)continue;
   total++;const day=new Date(date+'T12:00:00').getDay();
   if(day===0||day===6||holidays.some(h=>h.date===date&&(h.type==='NATIONAL'||h.type==='CLOSED')))holidayCount++;else weekday++;
   const campuses=new Set(rows.map(s=>hmShiftCampus(s,person)));
   // Ambiguous same-day cross-campus duplicates stay visible without doubling headcount.
   const workplace=campuses.size===1?[...campuses][0]:'未指定';campusCounts[workplace]=(campusCounts[workplace]||0)+1;
   for(const station of new Set(rows.map(s=>baseStation(s.station))))if(stations.includes(station))counts[station]=(counts[station]||0)+1;
   const roles=new Set<string>();
   for(const shift of rows){
    const station=baseStation(shift.station),tasks=hmTaskNames([shift.task||'',...shift.specialRoles||[]]);
    for(const role of ['主控','輔控','晚班','call班','排班'])if(tasks.some(t=>t.toLowerCase()===role.toLowerCase())||station===role)roles.add(role);
    if(!endoscopy(station)&&[station,...tasks].some(t=>['外流動','後流','前流'].includes(t)))roles.add('外流動');
   }
   for(const role of roles)roleCounts[role]++;
  }
  return {staff:person,counts,total,weekday,holidayCount,roleCounts,campusCounts,effective,allCampuses};
 });
}
