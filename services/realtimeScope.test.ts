import {describe,it,expect} from 'vitest';
import {pageRealtimeTables} from './realtimeScope';
import {UserRole,PERMISSIONS,type User} from '../types';
const admin={id:'a',role:UserRole.SYSTEM_ADMIN,permissions:[]} as User;
describe('page-specific realtime tables',()=>{
 it('subscribes HM screens without streaming doctors, workload details or operation logs',()=>{
  const tables=pageRealtimeTables(admin,'health_mgmt');expect(tables).toContain('users');expect(tables).toContain('health_mgmt_shifts');expect(tables).toContain('health_mgmt_staff');
  for(const table of ['doctor_shifts','doctors','operation_logs','radiographer_daily_workload','gene_appointments'])expect(tables).not.toContain(table);
 });
 it('keeps required cross-department support for physician views',()=>{
  expect(pageRealtimeTables(admin,'physician_schedule')).toEqual(expect.arrayContaining(['doctors','doctor_shifts','shifts','health_mgmt_staff','health_mgmt_shifts']));
 });
 it('limits booking and administrative subscriptions to their own visible pages and permissions',()=>{
  expect(pageRealtimeTables(admin,'meeting_room')).toContain('meeting_room_bookings');expect(pageRealtimeTables(admin,'settings')).not.toContain('meeting_room_bookings');
  const viewer={id:'v',role:UserRole.VIEWER,permissions:[]} as User;
  expect(pageRealtimeTables(viewer,'administrative_schedule')).not.toContain('administrative_shifts');
  expect(pageRealtimeTables({...viewer,permissions:[PERMISSIONS.VIEW_ADMINISTRATIVE]},'administrative_schedule')).toContain('administrative_shifts');
 });
});

it('subscribes only statistics-capable pages to compact source notices, not raw workload records',()=>{
 for(const page of ['statistics','skill_dashboard'])expect(pageRealtimeTables(admin,page)).toContain('statistics_source_notifications');
 for(const page of ['dashboard','leave','health_mgmt','physician_schedule'])expect(pageRealtimeTables(admin,page)).not.toContain('statistics_source_notifications');
 for(const page of ['statistics','skill_dashboard'])for(const table of ['radiographer_daily_workload','radiographer_workload','radiographer_teaching_allocations'])expect(pageRealtimeTables(admin,page)).not.toContain(table);
});

it('shares assistant cancellation updates only on pages that read the imported assistant list',()=>{
 for(const page of ['dashboard','physician_schedule','cloud_schedule'])expect(pageRealtimeTables(admin,page)).toContain('assistant_cancellations');
 for(const page of ['health_mgmt','statistics','settings'])expect(pageRealtimeTables(admin,page)).not.toContain('assistant_cancellations');
});
