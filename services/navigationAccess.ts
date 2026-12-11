import {PERMISSIONS as P,UserRole,type User} from '../types';
const permissions:Record<string,string|string[]|null>={dashboard:[P.VIEW_DASHBOARD_STAFF,P.VIEW_DASHBOARD_STATION,P.VIEW_DASHBOARD_TODAY],statistics:P.VIEW_STATS,skill_dashboard:null,leave:null,physician_schedule:P.VIEW_PHYSICIAN,doctors:P.MANAGE_DOCTORS,doctor_statistics:P.VIEW_DOCTOR_STATS,physician_settings:P.EDIT_PHYSICIAN,health_mgmt:P.VIEW_HEALTH_MGMT,health_mgmt_statistics:P.VIEW_HEALTH_MGMT,administrative_schedule:P.EDIT_ADMINISTRATIVE,gene_schedule:P.VIEW_GENE_SCHEDULE,meeting_room:P.VIEW_MEETING_ROOM,gene:P.VIEW_GENE,cloud_schedule:P.VIEW_CLOUD_SCHEDULE,staff:P.VIEW_STAFF,settings:null};
export function canOpenSchedulePage(user:User,page:string){
 if(!(page in permissions))return false;
 if(user.role===UserRole.VIEWER&&!['physician_schedule','meeting_room'].includes(page))return false;
 if(['statistics','skill_dashboard','leave'].includes(page)&&!user.isRadiographer&&user.role!==UserRole.SYSTEM_ADMIN)return false;
 const permission=permissions[page];
 return permission===null|| (Array.isArray(permission)?permission.some(p=>user.permissions?.includes(p)):!!user.permissions?.includes(permission));
}
export function accessiblePageAfterUpdate(user:User,current:string){
 return canOpenSchedulePage(user,current)?current:Object.keys(permissions).find(page=>canOpenSchedulePage(user,page))||'settings';
}
