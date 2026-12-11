import {expect,it,vi,afterEach} from 'vitest';
import {db,resolveLoadedUserPermissions} from './store';
import {PERMISSIONS as P,UserRole,type User} from '../types';
const store=db as any;
const previous={user:store.currentUser,shifts:store.shifts,reauth:store.needsReauthentication};
afterEach(()=>{store.currentUser=previous.user;store.shifts=previous.shifts;store.needsReauthentication=previous.reauth;vi.restoreAllMocks();});
const actor={id:'a',authUserId:'auth',password:'test-hash',role:UserRole.RADIOGRAPHER_STAFF,permissions:[P.VIEW_STATS]} as User;
it('drops old data and invalidates in-flight epochs before publishing updated permissions',()=>{
 store.currentUser=actor;store.shifts=[{id:'old'}];const epoch=db.getPageReadEpoch();
 const notice=vi.fn(()=>{expect(db.shifts).toEqual([]);expect(db.getPageReadEpoch()).toBeGreaterThan(epoch);});const stop=db.subscribe(notice);
 const latest={...actor,permissions:[]};expect(db.applyAccessRefresh(latest)).toBe('updated');expect(db.currentUser?.permissions).toEqual(resolveLoadedUserPermissions(latest));expect(notice).toHaveBeenCalledOnce();stop();
});
it.each([{...actor,isActive:false},{...actor,password:'changed'},{...actor,authUserId:'other'},undefined])('keeps secure-login changes on the reauthentication path',latest=>{
 store.currentUser=actor;expect(db.applyAccessRefresh(latest)).toBe('reauthenticate');expect(store.needsReauthentication).toBe(true);expect(db.currentUser).toBe(actor);
});
