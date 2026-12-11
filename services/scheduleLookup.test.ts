import {expect,it,vi} from 'vitest';
import {createScheduleLookup,firstById} from './scheduleLookup';
it('retains first-match semantics, duplicate assignments and original ordering across months and campuses',()=>{
 const rows=[
  {id:'one',person:'a',date:'2026-11-30',station:'解說',location:'北投'},
  {id:'two',person:'a',date:'2026-11-30',station:'婦科',location:'北投'},
  {id:'three',person:'a',date:'2026-12-01',station:'GI1',location:'大直'},
  {id:'four',person:'b',date:'2026-12-01',station:'遠班',location:'北投'},
  {id:'five',person:'a',date:'2027-01-01',station:'影像',location:'大直'},
 ];
 const lookup=createScheduleLookup(rows,row=>row.person);
 for(const person of ['a','b','missing'])for(const date of ['2026-11-30','2026-12-01','2026-12-31','2027-01-01']){
  expect(lookup.first(person,date)).toBe(rows.find(row=>row.person===person&&row.date===date));
  expect(lookup.forPersonDate(person,date)).toEqual(rows.filter(row=>row.person===person&&row.date===date));
  expect(lookup.forDate(date)).toEqual(rows.filter(row=>row.date===date));
  expect(lookup.forPerson(person)).toEqual(rows.filter(row=>row.person===person));
 }
 expect(lookup.forPersonDate('a','2026-11-30').map(row=>row.station)).toEqual(['解說','婦科']);
});
it('keeps simulation overlay precedence and all assignments for station views',()=>{
 const raw=[{date:'2026-12-01',doctor:'a',station:'解說',generated:false},{date:'2026-12-01',doctor:'b',station:'GI1',generated:true}];
 const active=raw.filter(row=>!row.generated),sim=[{date:'2026-12-01',doctor:'a',station:'影像',generated:true}];
 const activeIndex=createScheduleLookup(active,row=>row.doctor),simIndex=createScheduleLookup(sim,row=>row.doctor),combined=createScheduleLookup([...active,...sim],row=>row.doctor);
 expect((simIndex.first('a','2026-12-01')||activeIndex.first('a','2026-12-01'))?.station).toBe('影像');
 expect(combined.forDate('2026-12-01')).toEqual([...active,...sim]);
 expect(combined.first('b','2026-12-01')).toBeUndefined();
});
it('does not merge colliding composite keys or lose unassigned source rows',()=>{
 const rows=[{date:'c',person:'a:b'},{date:'b:c',person:'a'},{date:'c',person:undefined}];
 const lookup=createScheduleLookup(rows,row=>row.person);
 expect(lookup.first('a:b','c')).toBe(rows[0]);expect(lookup.first('a','b:c')).toBe(rows[1]);expect(lookup.forDate('c')).toEqual([rows[0],rows[2]]);
});
it('builds once and performs repeated lookups without rescanning records',()=>{
 const rows=Array.from({length:10000},(_,i)=>({date:`date-${i%31}`,person:`person-${i%80}`}));
 const identify=vi.fn(row=>row.person);const lookup=createScheduleLookup(rows,identify);
 expect(identify).toHaveBeenCalledTimes(rows.length);
 for(let i=0;i<5000;i++){lookup.first(`person-${i%80}`,`date-${i%31}`);lookup.forDate(`date-${i%31}`);}
 expect(identify).toHaveBeenCalledTimes(rows.length);
});
it('rebuilds after edits and restores original source order when duplicate IDs occur',()=>{
 const first={id:'a',name:'first'},second={id:'a',name:'second'};
 expect(firstById([first,second]).get('a')).toBe(first);
 const original=[{person:'a',date:'2026-12-01',station:'影像'}];const old=createScheduleLookup(original,row=>row.person);
 const fresh=createScheduleLookup([{...original[0],date:'2026-12-02',station:'遠班'}],row=>row.person);
 expect(old.first('a','2026-12-01')?.station).toBe('影像');expect(fresh.first('a','2026-12-01')).toBeUndefined();expect(fresh.first('a','2026-12-02')?.station).toBe('遠班');
});
