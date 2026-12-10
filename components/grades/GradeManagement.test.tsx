import React from 'react';import {renderToStaticMarkup} from 'react-dom/server';import {describe,it,expect,vi} from 'vitest';
import {UserRole,type User} from '../../types';
vi.mock('../../services/radiographerGradeData',()=>({fetchGradeRubrics:vi.fn(),fetchGradeApprovals:vi.fn(),saveGradeRubric:vi.fn(),saveGradeApproval:vi.fn(),gradeError:vi.fn()}));
import GradeManagement from './GradeManagement';
const user={id:'a',name:'甲',isRadiographer:true,role:UserRole.RADIOGRAPHER_STAFF} as User;
describe('manual grade UI loading',()=>{
 it('does not mistake uninstalled/unloaded data for no grade or preselect T1',()=>{
  const html=renderToStaticMarkup(<GradeManagement people={[user]} currentUser={user}/>);expect(html).toContain('讀取職等資料中');expect(html).not.toContain('：未核定');expect(html).not.toContain('人工核定 甲');
 });
 it('does not expose editor or colleagues grades to ordinary staff',()=>{
  const html=renderToStaticMarkup(<GradeManagement people={[user,{...user,id:'b',name:'乙'}]} currentUser={user}/>);expect(html).not.toContain('乙');expect(html).not.toContain('發布新資格版本');
 });
});
