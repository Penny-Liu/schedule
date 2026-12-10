import {PERMISSIONS as P,UserRole,type User,type SystemSettings} from '../types';
export function dataUserKey(user:User|null){return JSON.stringify(user&&[user.id,user.authUserId,user.role,[...(user.permissions||[])].sort(),user.isRadiographer,user.isHealthMgmt,user.healthMgmtLocation]);}
export function landingPage(user:User){
 if(user.isHealthMgmt||[UserRole.HM_SUPERVISOR,UserRole.HM_STAFF].includes(user.role))return 'health_mgmt';
 if([UserRole.PHYSICIAN_ADMIN,UserRole.SCHEDULER,UserRole.VIEWER].includes(user.role))return 'physician_schedule';
 return user.role===UserRole.FINANCE?'doctor_statistics':'dashboard';
}
export function pageDataPlan(user:User,page:string){
 const perms=user.permissions||[],admin=[UserRole.SYSTEM_ADMIN,UserRole.SUPERVISOR].includes(user.role);
 const radio=admin||user.isRadiographer||[P.VIEW_CLOUD_SCHEDULE,P.VIEW_DASHBOARD_STAFF,P.VIEW_DASHBOARD_STATION,P.VIEW_DASHBOARD_TODAY,P.VIEW_STATS].some(p=>perms.includes(p));
 const physician=admin||user.role===UserRole.FINANCE||perms.includes(P.VIEW_PHYSICIAN);
 const hm=admin||user.isHealthMgmt||[UserRole.HM_SUPERVISOR,UserRole.HM_STAFF].includes(user.role)||perms.includes(P.VIEW_HEALTH_MGMT);
 const radioPage=['dashboard','statistics','skill_dashboard','leave','cloud_schedule'].includes(page);
 const doctorPage=['dashboard','statistics','skill_dashboard','physician_schedule','cloud_schedule','doctor_statistics','doctors'].includes(page);
 const hmPage=['health_mgmt','health_mgmt_statistics'].includes(page);
 return {
  radio:!!(radio&&radioPage),radioSupport:!!(!radioPage&&physician&&['physician_schedule','dashboard'].includes(page)),
  leaves:!!(radio&&radioPage),workloads:!!(radio&&['statistics','skill_dashboard'].includes(page)),
  doctors:!!(physician&&doctorPage),doctorShifts:!!(physician&&doctorPage&&page!=='doctors'),
  hm:!!(hm&&(hmPage||page==='dashboard')),hmSupport:!!(physician&&(page==='physician_schedule'||page==='dashboard'&&!hm)),
  hmStaff:!!(hm&&(hmPage||page==='dashboard')||physician&&['physician_schedule','dashboard'].includes(page)),
  anesthesia:!!(hmPage&&(admin||perms.includes(P.VIEW_ANESTHESIA))),
  meeting:!!(page==='meeting_room'&&(admin||perms.includes(P.VIEW_MEETING_ROOM))),
  gene:!!(page==='gene'&&(admin||perms.includes(P.VIEW_GENE))),
  cloud:!!(radio&&['cloud_schedule','statistics','skill_dashboard'].includes(page)),
  assistants:!!(['dashboard','physician_schedule','cloud_schedule'].includes(page)&&(radio||physician)),
 };
}
export function pageDateWindow(year:number,month:number,page:string,settings:SystemSettings){
 let startDate=`${year}-${String(month).padStart(2,'0')}-01`,endDate=`${year}-${String(month).padStart(2,'0')}-${new Date(year,month,0).getDate()}`;
 const monthStart=startDate,monthEnd=endDate;
 // Scheduling cycles can straddle months. Statistics fetch personal overrides independently.
 const cycles=['dashboard','statistics','skill_dashboard'].includes(page)?settings.cycles:['health_mgmt','health_mgmt_statistics'].includes(page)?settings.healthMgmtCycles:[];
 for(const cycle of cycles||[])if(cycle.startDate<=monthEnd&&cycle.endDate>=monthStart){startDate=cycle.startDate<startDate?cycle.startDate:startDate;endDate=cycle.endDate>endDate?cycle.endDate:endDate;}
 if(page==='leave'){
  const start=new Date(year,month-2,1),end=new Date(year,month+6,0);
  startDate=`${start.getFullYear()}-${String(start.getMonth()+1).padStart(2,'0')}-01`;
  endDate=`${end.getFullYear()}-${String(end.getMonth()+1).padStart(2,'0')}-${end.getDate()}`;
 }
 return {startDate,endDate,startMonth:startDate.slice(0,7),endMonth:endDate.slice(0,7)};
}
/** Exact month pairs also work across New Year without reading both entire years. */
export function workloadMonthFilter(start:string,end:string){
 const [sy,sm]=start.split('-').map(Number),[ey,em]=end.split('-').map(Number);
 if(!Number.isInteger(sy)||!Number.isInteger(ey)||![sm,em].every(m=>m>=1&&m<=12)||start>end||ey-sy>10)throw new Error('工作量月份範圍無效');
 const parts:string[]=[];
 for(let year=sy;year<=ey;year++)for(let month=year===sy?sm:1;month<=(year===ey?em:12);month++)parts.push(`and(year.eq.${year},month.eq.${month})`);
 return parts.join(',');
}

export function visibleMonthKeys(start:string,end:string){
 const valid=(value:string)=>/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value+'T12:00:00Z').toISOString().slice(0,10)===value;
 if(!valid(start)||!valid(end)||start>end)throw new Error('畫面日期範圍無效');
 const keys:string[]=[];let [year,month]=start.slice(0,7).split('-').map(Number);
 while(`${year}-${String(month).padStart(2,'0')}`<=end.slice(0,7)){
  keys.push(`${year}-${String(month).padStart(2,'0')}`);if(keys.length>24)throw new Error('請分段讀取超過兩年的範圍');
  if(++month===13){year++;month=1;}
 }
 return keys;
}
