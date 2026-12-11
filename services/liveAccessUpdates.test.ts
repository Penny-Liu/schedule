import {expect,it,vi} from 'vitest';
import {subscribeLiveAccess} from './liveAccessUpdates';
import {accessiblePageAfterUpdate,canOpenSchedulePage} from './navigationAccess';
import {UserRole,PERMISSIONS as P,type User} from '../types';
it('updates the same account and redirects from a revoked page; ignores other account callbacks and cleans up',()=>{
 const actor={id:'a',role:UserRole.HM_STAFF,isHealthMgmt:true,permissions:[P.VIEW_HEALTH_MGMT]} as User;
 let listener=()=>{};const cleanup=vi.fn(),update=vi.fn();const store={currentUser:actor,subscribe:vi.fn(fn=>{listener=fn;return cleanup;})};
 const unsubscribe=subscribeLiveAccess(store,actor,update);listener();expect(update).not.toHaveBeenCalled();
 store.currentUser={...actor,permissions:[]};listener();expect(update).toHaveBeenCalledWith(store.currentUser);
 expect(accessiblePageAfterUpdate(store.currentUser,'health_mgmt')).toBe('settings');
 store.currentUser={...actor,id:'b'};listener();expect(update).toHaveBeenCalledTimes(1);unsubscribe();expect(cleanup).toHaveBeenCalledOnce();
});
it('keeps public viewer and radiographer-only navigation restrictions',()=>{
 const viewer={id:'v',role:UserRole.VIEWER,permissions:[P.VIEW_STAFF,P.VIEW_PHYSICIAN]} as User;
 expect(canOpenSchedulePage(viewer,'staff')).toBe(false);expect(canOpenSchedulePage(viewer,'physician_schedule')).toBe(true);
 expect(canOpenSchedulePage({...viewer,role:UserRole.HM_STAFF},'leave')).toBe(false);
});
