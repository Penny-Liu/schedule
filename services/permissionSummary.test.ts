import {expect,it} from 'vitest';
import {summarizePermissions} from './permissionSummary';
import {PERMISSIONS as P,UserRole} from '../types';
it('separates view and edit, and never treats edit as approval',()=>{
 const result=summarizePermissions({role:UserRole.RADIOGRAPHER_STAFF,permissions:[P.VIEW_STATS,P.EDIT_HEALTH_MGMT,P.HIDE_ULTRASOUND_ORDERS]});
 expect(result.view).toContain(P.VIEW_STATS);expect(result.edit).toContain(P.EDIT_HEALTH_MGMT);expect(result.approve).toEqual([]);expect(result.ultrasound).toBe(false);
});
it('shows role-derived radiographer approval separately',()=>{
 expect(summarizePermissions({role:UserRole.SUPERVISOR,permissions:[]}).approve).toEqual(['放射師請假／任務互換核准']);
});
