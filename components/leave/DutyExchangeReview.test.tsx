import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {expect,it} from 'vitest';
import DutyExchangeReview from './DutyExchangeReview';
import DutyTransferReview from './DutyTransferReview';
import {UserRole,type User} from '../../types';
const a={id:'a',name:'甲',role:UserRole.RADIOGRAPHER_STAFF,isRadiographer:true,capabilities:['開機','晚班','輔班']} as User;
const b={...a,id:'b',name:'乙'},c={...a,id:'c',name:'丙',capabilities:[]};
const shifts=[{id:'a',userId:'a',date:'2026-12-15',station:'CT',specialRoles:['開機']},{id:'b',userId:'b',date:'2026-12-15',station:'US1',specialRoles:['晚班']},{id:'c',userId:'c',date:'2026-12-15',station:'MG',specialRoles:['輔班']}];
it('shows the actual before/after preview and why a candidate was excluded',()=>{
 const html=renderToStaticMarkup(<DutyExchangeReview requestor={a} target={b} users={[a,b,c]} shifts={shifts} start="2026-12-15" end="2026-12-15" role="開機" targetRole="晚班" showReasons/>);
 expect(html).toContain('交換前');expect(html).toContain('交換後');expect(html).toContain('丙');expect(html).toContain('資格');expect(html).toContain('CT');
});
it('shows transfer results, keeping the station and time unchanged',()=>{
 const html=renderToStaticMarkup(<DutyTransferReview requestor={a} target={b} users={[a,b,c]} shifts={shifts} date="2026-12-15" role="開機" showReasons/>);
 expect(html).toContain('晚班、開機');expect(html).toContain('崗位與工作時間維持原安排');expect(html).toContain('資格');
});
