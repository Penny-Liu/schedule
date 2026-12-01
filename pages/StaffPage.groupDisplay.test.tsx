import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {afterEach,describe,expect,it,vi} from 'vitest';
import StaffPage from './StaffPage';
import {db} from '../services/store';
import {StaffGroup,UserRole,type User} from '../types';
const user:User={id:'group-test',username:'group-test',name:'測試換組',role:UserRole.RADIOGRAPHER_STAFF,isRadiographer:true,groupId:StaffGroup.GROUP_A,groupHistory:[{date:'2026-12-01',groupId:StaffGroup.GROUP_B},{date:'2027-01-01',groupId:StaffGroup.GROUP_D,groupIndex:2}]} as User;
const admin={...user,id:'admin',role:UserRole.SYSTEM_ADMIN};
const renderFor=(date:Date)=>{
 vi.setSystemTime(date);vi.spyOn(db,'getUsers').mockReturnValue([user]);
 return renderToStaticMarkup(<StaffPage currentUser={admin}/>);
};
afterEach(()=>{vi.restoreAllMocks();vi.useRealTimers();});
describe('effective group displayed on staff cards',()=>{
 it('keeps the original label before the scheduled change',()=>{
  vi.useFakeTimers();const html=renderFor(new Date(2026,10,30,12));
  expect(html).toMatch(/aria-label="目前組別"[^>]*>A 組<\/span>/);
 });
 it('shows the new group on its effective date without rewriting the baseline or history',()=>{
  vi.useFakeTimers();const original=JSON.stringify(user);const html=renderFor(new Date(2026,11,1,0));
  expect(html).toMatch(/aria-label="目前組別"[^>]*>B 組<\/span>/);
  expect(JSON.stringify(user)).toBe(original);
 });
 it('follows subsequent changes while retaining the applicable D rotation index',()=>{
  vi.useFakeTimers();const html=renderFor(new Date(2027,0,1,12));
  expect(html).toMatch(/aria-label="目前組別"[^>]*>D 組<\/span>/);
  expect(db.getEffectiveGroupAndIndex(user,'2027-01-01')).toEqual({groupId:StaffGroup.GROUP_D,groupIndex:2});
  expect(db.getEffectiveGroupAndIndex(user,'2026-12-31').groupId).toBe(StaffGroup.GROUP_B);
 });
});
