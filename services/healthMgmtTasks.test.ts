import {afterEach,describe,expect,it,vi} from 'vitest';
import {db} from './store';
import {hmEditorCampus,hmEditorTimeOptions} from './healthMgmtTasks';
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
 it('keeps home-campus presets even when the selected view is the support campus',()=>{
  expect(hmEditorCampus('大直','北投')).toBe('大直');
  expect(hmEditorCampus('北投','大直')).toBe('北投');
  expect(hmEditorCampus('大直','全部')).toBe('大直');
  expect(hmEditorCampus(undefined,'北投')).toBe('北投');
  expect(hmEditorCampus('全部','大直')).toBe('大直');
 });
});

describe('health management time options across workplaces',()=>{
 it('uses only the home-campus time presets while retaining the saved selection',()=>{
  db.settings={...original,healthMgmtTimesByLocation:{大直:['07:00-15:00','07:30-','08:30-17:30'],北投:['09:00-17:00']}};
  const campus=hmEditorCampus('大直','北投');
  expect(hmEditorTimeOptions(db.getHealthMgmtTimes(campus),'08:30-17:30')).toEqual(['07:00-15:00','07:30-','08:30-17:30']);
 });
 it('keeps a saved custom time visible even when neither campus lists it',()=>{
  expect(hmEditorTimeOptions(['08:00-16:00'],'08:30-17:30')).toEqual(['08:00-16:00','08:30-17:30']);
 });
 it('deduplicates shared presets without creating blank options',()=>{
  expect(hmEditorTimeOptions(['08:00-16:00','08:00-16:00','  '],'')).toEqual(['08:00-16:00']);
 });
});

describe('station-specific task presets',()=>{
 it('shares H/HA in Dazhi, keeps G and A separate and retains project',()=>{
  db.settings={...original,healthMgmtTasksByStation:undefined};
  expect(db.getHealthMgmtStationTasks('大直','H')).toEqual(db.getHealthMgmtStationTasks('大直','HA'));
  expect(db.getHealthMgmtStationTasks('大直','H')).toContain('套組合對');
  expect(db.getHealthMgmtStationTasks('大直','G')).toContain('診4');
  expect(db.getHealthMgmtStationTasks('大直','G')).not.toContain('麻1');
  expect(db.getHealthMgmtStationTasks('大直','A')).toContain('麻1');
  expect(db.getHealthMgmtStationTasks('大直','A')).not.toContain('診1');
  expect(db.getHealthMgmtStationTasks('大直','M')).toEqual(['早班','晚班','專案']);
  expect(db.getHealthMgmtStationTasks('大直','假')).toEqual([]);
 });
 it('saves one campus/station without changing others and rolls back a failed save',async()=>{
  db.settings={...original,healthMgmtTasksByStation:{北投:{H:['北投任務']},大直:{G:['診4']}}};
  const save=vi.spyOn(db,'saveSettings').mockResolvedValue({error:null});
  await db.updateHealthMgmtStationTasks('大直','HA',['問1','問1']);
  expect(db.getHealthMgmtStationTasks('大直','H')).toEqual(['問1','專案']);
  expect(db.getHealthMgmtStationTasks('大直','G')).toEqual(['診4','專案']);
  expect(db.getHealthMgmtStationTasks('北投','H')).toEqual(['北投任務','專案']);
  save.mockResolvedValue({error:{message:'denied'} as any});
  await expect(db.updateHealthMgmtStationTasks('大直','H',['錯誤'])).rejects.toThrow('儲存失敗');
  expect(db.getHealthMgmtStationTasks('大直','H')).toEqual(['問1','專案']);
 });
});
