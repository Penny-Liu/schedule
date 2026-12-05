import { describe,it,expect,vi,afterEach } from 'vitest';
import { applyMonthlyOrder, applyMonthlyClassOrder, readMonthlyOrder } from './monthlyReportOrder';
afterEach(()=>vi.unstubAllGlobals());
describe('monthly report order',()=>{
 const rows=[{id:'a',points:10},{id:'b',points:30},{id:'c',points:20}];
 const fallback=(a:typeof rows[number],b:typeof rows[number])=>b.points-a.points;
 it('uses default sorting without mutating source',()=>{
  expect(applyMonthlyOrder(rows,[],r=>r.id,fallback).map(r=>r.id)).toEqual(['b','c','a']);
  expect(rows.map(r=>r.id)).toEqual(['a','b','c']);
 });
 it('preserves manual order and defaults for new/unlisted staff',()=>{
  expect(applyMonthlyOrder(rows,['a','missing'],r=>r.id,fallback).map(r=>r.id)).toEqual(['a','b','c']);
  expect(applyMonthlyOrder(rows,['c','a','b'],r=>r.id,fallback).map(r=>r.id)).toEqual(['c','a','b']);
 });
 it('applies the same manual order within each LINE category and preserves exclusions',()=>{
  const order=['c','a','b'];
  const grouped=[rows.filter(r=>r.id!=='b'),rows.filter(r=>r.id==='b')];
  expect(grouped.map(group=>applyMonthlyOrder(group,order,r=>r.id,()=>0).map(r=>r.id))).toEqual([['c','a'],['b']]);
  expect(applyMonthlyOrder(rows.filter(r=>r.id!=='c'),order,r=>r.id,()=>0).map(r=>r.id)).toEqual(['a','b']);
 });
 it('prioritizes category order over manual rank, tenure or points',()=>{
  const input=[{id:'senior',category:1,years:20,points:500},{id:'leadB',category:0,years:5,points:20},{id:'leadA',category:0,years:5,points:40},{id:'none',category:2,years:30,points:999}];
  const fallback=(a:typeof input[number],b:typeof input[number])=>b.years-a.years||b.points-a.points;
  expect(applyMonthlyClassOrder(input,[],r=>r.id,r=>r.category,fallback).map(r=>r.id)).toEqual(['leadA','leadB','senior','none']);
  expect(applyMonthlyClassOrder(input,['none','senior','leadB','leadA'],r=>r.id,r=>r.category,fallback).map(r=>r.id)).toEqual(['leadB','leadA','senior','none']);
 });
 it('handles unavailable and malformed local settings',()=>{
  vi.stubGlobal('localStorage',{getItem:()=>'{broken'}); expect(readMonthlyOrder('key')).toEqual([]);
  vi.stubGlobal('localStorage',{getItem:()=>JSON.stringify(['a',null,'a','b'])}); expect(readMonthlyOrder('key')).toEqual(['a','b']);
  vi.stubGlobal('localStorage',{getItem:()=>{throw Error('disabled')}}); expect(readMonthlyOrder('key')).toEqual([]);
 });
});
