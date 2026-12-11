import {resolveLoadedUserPermissions} from "./store";
import {PERMISSIONS as P,PERMISSION_LABELS,UserRole,type User} from '../types';
export function permissionKind(permission:string):'view'|'edit'|'other'{
 const label=PERMISSION_LABELS[permission]||'';
 return label.startsWith('查看')?'view':/^(編輯|管理|系統設定|變更|修改)/.test(label)||permission===P.EDIT_PASSWORD?'edit':'other';
}
export function summarizePermissions(user:Pick<User,'role'|'permissions'|'isRadiographer'|'isHealthMgmt'>){
 const permissions=resolveLoadedUserPermissions(user).filter(p=>p!==P.HIDE_ULTRASOUND_ORDERS);
 return {view:permissions.filter(p=>permissionKind(p)==='view'),edit:permissions.filter(p=>permissionKind(p)==='edit'),other:permissions.filter(p=>permissionKind(p)==='other'),approve:[UserRole.SYSTEM_ADMIN,UserRole.SUPERVISOR].includes(user.role)?['放射師請假／任務互換核准']:[],ultrasound:!user.permissions?.includes(P.HIDE_ULTRASOUND_ORDERS)};
}
