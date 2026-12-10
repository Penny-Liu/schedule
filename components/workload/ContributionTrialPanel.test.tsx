import React from 'react';import {renderToStaticMarkup} from 'react-dom/server';import {describe,it,expect,vi} from 'vitest';
import type {User} from '../../types';import {UserRole} from '../../types';
vi.mock('../../services/contributionData',()=>({fetchContributions:vi.fn(),saveContribution:vi.fn(),contributionError:vi.fn()}));
import ContributionTrialPanel from './ContributionTrialPanel';import ContributionLedger from './ContributionLedger';
const user={id:'a',name:'甲',isRadiographer:true,role:UserRole.RADIOGRAPHER_STAFF} as User;
describe('contribution interface',()=>{
 it('does not expose department trial controls to ordinary staff',()=>{
  expect(renderToStaticMarkup(<ContributionTrialPanel rows={[]} currentUser={user} estimated={false} workloadReady={true}/>)).toBe('');
 });
 it('starts with blank weights and does not output an unreviewed total',()=>{
  const html=renderToStaticMarkup(<ContributionTrialPanel rows={[{id:'a',name:'甲',user,groupName:'組別',from:'2026-11-01',to:'2026-11-30',age:35,tenure:'5.0年',points:600,days:20,teaching:'',learning:''}]} currentUser={{...user,role:UserRole.SUPERVISOR}} estimated={false} workloadReady={true}/>);
  expect(html).toContain('請輸入權重');expect(html).toContain('資料未就緒');expect(html).toContain('value=""');expect(html).not.toContain('96.0');
 });
 it('does not show another colleague ledger or reviewer controls to ordinary staff',()=>{
  const html=renderToStaticMarkup(<ContributionLedger staff={{id:'b',name:'乙'}} currentUser={user} range={{staffId:'b',from:'2026-11-01',to:'2026-11-30'}}/>);expect(html).toContain('僅供本人');expect(html).not.toContain('主管覆核');
 });
});
