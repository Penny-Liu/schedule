import { describe,it,expect } from 'vitest';
import { PERMISSIONS } from '../types';
import { canViewUltrasoundOrders, setUltrasoundOrderVisibility } from './ultrasoundOrderVisibility';
describe('ultrasound display permission',()=>{
 it('opens existing accounts by default without granting editing',()=>{expect(canViewUltrasoundOrders({})).toBe(true);expect(canViewUltrasoundOrders({permissions:[]})).toBe(true);});
 it('preserves all other permissions when toggled',()=>{
 const base=[PERMISSIONS.VIEW_WORKLOAD_STATS];const hidden=setUltrasoundOrderVisibility(base,false);
 expect(canViewUltrasoundOrders({permissions:hidden})).toBe(false);expect(setUltrasoundOrderVisibility(hidden,false)).toEqual(hidden);expect(setUltrasoundOrderVisibility(hidden,true)).toEqual(base);expect(base).toEqual([PERMISSIONS.VIEW_WORKLOAD_STATS]);
 });
});
