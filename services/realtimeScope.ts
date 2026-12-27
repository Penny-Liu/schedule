import {pageDataPlan} from './pageDataPlan';
import {PERMISSIONS as P,UserRole,type User} from '../types';
/** Only scheduling data needed by the visible module; published by the paired migration. */
export function pageRealtimeTables(user:User,page:string){
 const plan=pageDataPlan(user,page),tables=new Set<string>(['settings','users']);
 if(plan.radio||plan.radioSupport)tables.add('shifts');
 if(plan.assistants)tables.add('assistant_cancellations');
 if(plan.leaves||user.isRadiographer||[UserRole.SYSTEM_ADMIN,UserRole.SUPERVISOR].includes(user.role))tables.add('leaves');
 if(plan.doctors)tables.add('doctors');
 if(plan.doctorShifts)tables.add('doctor_shifts');
 if(plan.hmStaff)tables.add('health_mgmt_staff');
 if(plan.hm||plan.hmSupport)tables.add('health_mgmt_shifts');
 if(plan.anesthesia){tables.add('anesthesia_staff');tables.add('anesthesia_shifts');}
 if(plan.meeting)tables.add('meeting_room_bookings');
 if(plan.gene)tables.add('gene_appointments');
 if(plan.cloud)tables.add('cloud_schedule_entries');
 if(plan.workloads)tables.add('statistics_source_notifications');
 const admin=[UserRole.SYSTEM_ADMIN,UserRole.SUPERVISOR].includes(user.role),permissions=user.permissions||[];
 if(page==='administrative_schedule'&&(admin||permissions.includes(P.VIEW_ADMINISTRATIVE))||page==='gene_schedule'&&(admin||permissions.includes(P.VIEW_GENE_SCHEDULE))){tables.add('administrative_staff');tables.add('administrative_shifts');}
 return [...tables].sort();
}
