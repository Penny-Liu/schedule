import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect, vi } from 'vitest';
import { UserRole, PERMISSIONS, type User } from '../../types';
vi.mock('../../services/store',()=>({db:{getDailyStats:()=>({beitou_ultrasound:42,beitou_clients:99}),updateDailyStats:vi.fn()}}));
import { DailyStatsRows } from './DailyStatsRows';
const render=(role: UserRole,permissions: string[]=[])=>renderToStaticMarkup(<table><tbody><DailyStatsRows currentUser={{role,permissions} as User} dateRange={['2026-12-07']} isMobile={false}/></tbody></table>);
describe('ultrasound order visibility',()=>{
 it('shows both campuses and parts as read-only for ordinary staff',()=>{
  const html=render(UserRole.RADIOGRAPHER_STAFF);
  expect(html).toContain('42');expect(html).toContain('北投超音波');expect(html).toContain('大直超音波');expect(html).toContain('骨盆腔');
  expect(html).not.toContain('<input');expect(html).not.toContain('北投客戶數');expect(html).not.toContain('CTA');
 });
 it('hides ultrasound when individually disabled',()=>{
  const html=render(UserRole.RADIOGRAPHER_STAFF,[PERMISSIONS.HIDE_ULTRASOUND_ORDERS]);
  expect(html).not.toContain('超音波');expect(html).not.toContain('42');
 });
 it('preserves manager editing and other statistics',()=>{
  const html=render(UserRole.SUPERVISOR);expect(html).toContain('<input');expect(html).toContain('北投客戶數');expect(html).toContain('北投超音波');
  const hidden=render(UserRole.SYSTEM_ADMIN,[PERMISSIONS.HIDE_ULTRASOUND_ORDERS]);expect(hidden).not.toContain('超音波');expect(hidden).toContain('北投客戶數');
 });
});
