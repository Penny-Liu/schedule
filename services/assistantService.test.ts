import {afterEach,describe,expect,it,vi} from 'vitest';
import {assistantDate,fetchAssistantData,parseAssistantCsv,parseAssistantData} from './assistantService';
const users='ID,Name\nu1,小明\nu2,小華\nu3,英平';
const header='Date,Signups_JSON,ConfirmedUserID,Note\n';
const csv=(date:string,signups:string,confirmed:string,note='')=>`${date},"${signups.replaceAll('"','""')}",${confirmed},"${note}"`;
afterEach(()=>vi.unstubAllGlobals());
describe('assistant sheet snapshot',()=>{
 it('honors explicit no-student even when a stale single signup remains',()=>{
  expect(parseAssistantData(users,header+csv('2026-12-27','["u1"]','NO_STUDENT'))).toEqual({'2026-12-27':[]});
 });
 it('keeps confirmed precedence, single-signup fallback, and excludes the managed assistant',()=>{
  const data=parseAssistantData(users,header+[
   csv('2026/12/7','["u1"]','u2'),csv('2026-12-08','["u1"]',''),csv('2026-12-09','["u1","u2"]',''),csv('2026-12-10','[]','u3'),
  ].join('\n'));
  expect(data).toEqual({'2026-12-07':['小華'],'2026-12-08':['小明'],'2026-12-09':[],'2026-12-10':[]});
 });
 it('parses multiline memos without introducing phantom dates',()=>{
  expect(parseAssistantData(users,header+csv('2026-12-27','[]','u1','上午\n下午'))).toEqual({'2026-12-27':['小明']});
  expect(parseAssistantCsv('a,b\r\n"x,y","說""明"\r\n')).toEqual([['a','b'],['x,y','說"明']]);
 });
 it('rejects malformed snapshots instead of treating them as a successful empty roster',()=>{
  for(const source of ['<html>login</html>','Date,Wrong\n',header+csv('2026-02-30','[]','u1'),header+csv('2026-12-27','broken','')])expect(()=>parseAssistantData(users,source)).toThrow();
  expect(()=>assistantDate('')).toThrow();expect(()=>parseAssistantCsv('"unfinished')).toThrow();
  expect(parseAssistantData(users,header)).toEqual({});
 });
 it('checks response status and bypasses browser cache for an explicit refresh',async()=>{
  const fetch=vi.fn().mockResolvedValueOnce({ok:true,text:async()=>users}).mockResolvedValueOnce({ok:true,text:async()=>header});vi.stubGlobal('fetch',fetch);
  expect(await fetchAssistantData()).toEqual({});
  expect(fetch.mock.calls.every(call=>call[0].includes('&_=')&&call[1].cache==='no-store')).toBe(true);
  fetch.mockResolvedValue({ok:false,status:503});await expect(fetchAssistantData()).rejects.toThrow('503');
 });
});
