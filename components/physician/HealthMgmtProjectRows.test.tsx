import React from 'react';
import {describe,it,expect} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import HealthMgmtProjectRows from './HealthMgmtProjectRows';
import type {HealthMgmtShift,HealthMgmtStaff} from '../../types';
const date='2026-12-10';
const staff:HealthMgmtStaff[]=[{id:'n',name:'北投同仁',isActive:true,location:'北投'},{id:'d',name:'大直主管',isActive:true,location:'大直'},{id:'x',name:'待確認同仁',isActive:true,location:'全部'}];
const shift=(userId:string,extra:Partial<HealthMgmtShift>={}):HealthMgmtShift=>({id:userId,date,userId,station:'H',task:'專案',...extra});
function rows(shifts:HealthMgmtShift[],isMobile=false){return renderToStaticMarkup(<table><tbody><HealthMgmtProjectRows dates={[date]} shifts={shifts} staff={staff} isMobile={isMobile}/></tbody></table>).split('</tr>');}
describe('physician position view health management project campuses',()=>{
 it('separates project staff by actual workplace while retaining home-campus identity',()=>{
  const html=rows([shift('n'),shift('d',{location:'北投'})]);
  expect(html[1]).toContain('北投・專案');expect(html[1]).toContain('北投同仁');expect(html[1]).toContain('大直主管');
  expect(html[2]).toContain('大直・專案');expect(html[2]).not.toContain('大直主管');
  expect(staff[1].location).toBe('大直');
 });
 it('places a Dazhi project only under Dazhi and excludes other tasks',()=>{
  const html=rows([shift('n',{task:'英文接待'}),shift('d')]);
  expect(html[1]).not.toContain('北投同仁');expect(html[1]).not.toContain('大直主管');expect(html[2]).toContain('大直主管');
 });
 it('keeps both campus rows on tablet and preserves single-line names',()=>{
  const html=rows([shift('n'),shift('d')],true).join('');
  expect(html).toContain('北投・專案');expect(html).toContain('大直・專案');expect(html).toContain('whitespace-nowrap');
 });
 it('shows unspecified workplaces for confirmation instead of assigning them to Beitou',()=>{
  const html=rows([shift('x')]);
  expect(html[1]).not.toContain('待確認同仁');expect(html[2]).not.toContain('待確認同仁');
  expect(html[3]).toContain('院區待確認');expect(html[3]).toContain('待確認同仁');
 });
});
