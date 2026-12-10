import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {describe,it,expect,vi} from 'vitest';
vi.mock('../../services/skillDevelopmentData',()=>({fetchDevelopment:vi.fn(),saveDevelopment:vi.fn(),developmentError:vi.fn()}));
import SkillDevelopmentPanel from './SkillDevelopmentPanel';
import {UserRole,type User} from '../../types';
const staff={id:'a',name:'甲',isRadiographer:true,role:UserRole.RADIOGRAPHER_STAFF} as User;
describe('private skill development panel',()=>{
 it('does not render another colleague quality or training controls',()=>{
  const html=renderToStaticMarkup(<SkillDevelopmentPanel staff={staff} currentUser={{...staff,id:'b'}} people={[staff]} skillId="S1"/>);
  expect(html).toContain('僅供本人與放射師主管查看');expect(html).not.toContain('新增覆核');
 });
 it('does not present loading as missing quality or a numeric zero',()=>{
  const html=renderToStaticMarkup(<SkillDevelopmentPanel staff={staff} currentUser={staff} people={[staff]} skillId="S1"/>);
  expect(html).toContain('正在讀取');expect(html).not.toContain('尚無紀錄');expect(html).not.toContain('0／0');
 });
 it('shows clear quick-record entry points for managers even before schema is ready',()=>{
  const html=renderToStaticMarkup(<SkillDevelopmentPanel staff={staff} currentUser={{...staff,role:UserRole.SUPERVISOR}} people={[staff]} skillId="S1"/>);
  expect(html).toContain('隨手記錄');expect(html).toContain('品質抽核');expect(html).toContain('技能認定');expect(html).toContain('練習與回饋');expect(html).toContain('需先套用第二批 SQL');expect(html).toContain('disabled');
 });

});
