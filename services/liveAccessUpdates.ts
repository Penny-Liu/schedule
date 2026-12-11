import type {User} from '../types';
import {dataUserKey} from './pageDataPlan';
export function subscribeLiveAccess(store:{currentUser:User|null;subscribe:(fn:()=>void)=>()=>void},user:User,onUpdate:(latest:User)=>void){
 return store.subscribe(()=>{
  const latest=store.currentUser;
  if(latest&&latest.id===user.id&&dataUserKey(latest)!==dataUserKey(user))onUpdate(latest);
 });
}
