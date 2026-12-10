import {afterEach,describe,expect,it,vi} from 'vitest';
import {db} from './store';
import {hmEditorCampus} from './healthMgmtTasks';
const original=db.settings;
afterEach(()=>{db.settings=original;vi.restoreAllMocks();});
describe('campus project tasks',()=>{
 it('always offers project at both campuses while keeping their custom tasks separate',()=>{
  db.settings={...original,healthMgmtTasksByLocation:{北投:['專案','北投自訂'],大直:['問診']}};
  expect(db.getHealthMgmtTasks('大直')).toEqual(['問診','專案']);
  expect(db.getHealthMgmtTasks('大直')).not.toContain('北投自訂');
  expect(db.getHealthMgmtTasks('北投').filter(t=>t==='專案')).toHaveLength(1);
 });
 it('does not pretend a failed task save succeeded',async()=>{
  db.settings={...original,healthMgmtTasksByLocation:{大直:['問診']}};
  vi.spyOn(db,'saveSettings').mockResolvedValue({error:{message:'permission denied'} as any});
  await expect(db.updateHealthMgmtTasks(['問診','新任務'],'大直')).rejects.toThrow('健管任務儲存失敗');
  expect(db.getHealthMgmtTasks('大直')).toEqual(['問診','專案']);
 });
 it('persists project with successful edits and retains the other campus tasks',async()=>{
  db.settings={...original,healthMgmtTasksByLocation:{北投:['北投'],大直:['問診']}};
  vi.spyOn(db,'saveSettings').mockResolvedValue({error:null});
  await db.updateHealthMgmtTasks(['問診','新任務'],'大直');
  expect(db.settings.healthMgmtTasksByLocation).toEqual({北投:['北投'],大直:['問診','新任務','專案']});
 });
 it('chooses task options from the working campus rather than changing home membership',()=>{
  expect(hmEditorCampus('北投','大直','大直')).toBe('北投');
  expect(hmEditorCampus(undefined,'北投','大直')).toBe('北投');
  expect(hmEditorCampus(undefined,'全部','大直')).toBe('大直');
 });
});
