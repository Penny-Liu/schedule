import {afterEach,expect,it,vi} from 'vitest';
import {db} from './store';
import {supabase} from './supabaseClient';
const store=db as any,original={settings:db.settings,rowId:store.settingsRowId};
afterEach(()=>{db.settings=original.settings;store.settingsRowId=original.rowId;vi.restoreAllMocks();});
function database(error:any=null){
 const single=vi.fn().mockResolvedValue({data:error?null:{id:7},error});
 const select=vi.fn(()=>({single})),eq=vi.fn(()=>({select})),update=vi.fn(()=>({eq})),upsert=vi.fn();
 vi.spyOn(supabase,'from').mockReturnValue({update,upsert} as any);
 return {single,select,eq,update,upsert};
}
it('updates the existing settings row without invoking insert guards on unchanged foreign-campus cycles',async()=>{
 store.settingsRowId=7;
 db.settings={...original.settings,healthMgmtCycles:[{id:'north',location:'北投',name:'北投',startDate:'2026-12-02',endDate:'2026-12-31'},{id:'south',location:'大直',name:'大直',startDate:'2026-12-02',endDate:'2026-12-31'}]};
 const api=database();await db.updateHealthMgmtCycle('south',{staffOrder:['a','b']});
 expect(api.update).toHaveBeenCalledWith({data:db.settings});expect(api.eq).toHaveBeenCalledWith('id',7);expect(api.select).toHaveBeenCalledWith('id');expect(api.single).toHaveBeenCalledOnce();expect(api.upsert).not.toHaveBeenCalled();
 expect(db.settings.healthMgmtCycles?.[0]).not.toHaveProperty('staffOrder');
});
it('reports a missing/RLS-filtered row and restores cycle order instead of pretending to save',async()=>{
 db.settings={...original.settings,healthMgmtCycles:[{id:'south',location:'大直',name:'大直',startDate:'2026-12-02',endDate:'2026-12-31',staffOrder:['a','b']}]};
 const before=db.settings.healthMgmtCycles;database({code:'PGRST116',message:'No settings row returned'});
 await expect(db.updateHealthMgmtCycle('south',{staffOrder:['b','a']})).rejects.toThrow('No settings row returned');expect(db.settings.healthMgmtCycles).toEqual(before);
});
it('saves station tasks through the update-only path and propagates actual authorization failures',async()=>{
 db.settings={...original.settings,healthMgmtTasksByStation:{大直:{G:['診1']}}};const api=database();
 await db.updateHealthMgmtStationTasks('大直','G',['診1','Call班']);expect(api.upsert).not.toHaveBeenCalled();expect(db.getHealthMgmtStationTasks('大直','G')).toContain('Call班');
 vi.restoreAllMocks();database({code:'42501',message:'不可修改其他院區預設週期'});
 await expect(db.updateHealthMgmtStationTasks('大直','G',['變更'])).rejects.toThrow('不可修改其他院區');expect(db.getHealthMgmtStationTasks('大直','G')).toContain('Call班');
});
