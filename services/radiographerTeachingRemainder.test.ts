import {describe,expect,it} from 'vitest';
import {getAutomaticTeachingRemainder} from './radiographerTeachingRemainder';
describe('partial manual teaching allocations',()=>{
 it('keeps the November 20 remainder with the scheduled US1 teacher',()=>{
  const actual={us:4,usThy:2,usCCA:2};
  const manuallyGivenToUs2Teacher={us:2,usThy:1,usCCA:1};
  const automaticUs1Teacher=Object.fromEntries(Object.entries(actual).map(([field,amount])=>[
   field,getAutomaticTeachingRemainder(amount,manuallyGivenToUs2Teacher[field as keyof typeof actual],1),
  ]));
  expect(automaticUs1Teacher).toEqual({us:2,usThy:1,usCCA:1});
  for(const field of Object.keys(actual) as (keyof typeof actual)[])expect(automaticUs1Teacher[field]+manuallyGivenToUs2Teacher[field]).toBe(actual[field]);
 });
 it('does not suppress untouched fields when another field has a manual allocation',()=>{
  expect(getAutomaticTeachingRemainder(3,0,1)).toBe(3);
  expect(getAutomaticTeachingRemainder(4,1,1)).toBe(3);
 });
 it('does not duplicate a fully assigned workload or create negative residual credit',()=>{
  expect(getAutomaticTeachingRemainder(4,4,1)).toBe(0);
  expect(getAutomaticTeachingRemainder(4,5,1)).toBe(0);
 });
 it('splits only the remainder among automatic teachers and does not invent a teacher',()=>{
  expect(getAutomaticTeachingRemainder(8,2+2,2)).toBe(2);
  expect(getAutomaticTeachingRemainder(8,2,0)).toBe(0);
 });
});
