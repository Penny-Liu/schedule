import {expect,it} from 'vitest';
import {inheritHMCycleOrder,orderHMStations,sortHMStaff} from './healthMgmtRoster';
import type {RosterCycle,HealthMgmtStaff} from '../types';
const cycle=(id:string,location:string,startDate:string,endDate:string,staffOrder?:string[])=>({id,location,startDate,endDate,staffOrder}) as RosterCycle;
it('inherits the latest earlier saved same-campus order without changing the source',()=>{
 const current=cycle('new','大直','2026-12-01','2026-12-31');
 const previous=cycle('old','大直','2026-11-01','2026-11-30',['b','a']);
 const foreign=cycle('foreign','北投','2026-11-01','2026-11-30',['wrong']);
 const future=cycle('future','大直','2027-01-01','2027-01-31',['future']);
 expect(inheritHMCycleOrder(current,[current,previous,foreign,future]).staffOrder).toEqual(['b','a']);
 expect(current.staffOrder).toBeUndefined();
 expect(inheritHMCycleOrder({...current,staffOrder:['a','b']},[previous]).staffOrder).toEqual(['a','b']);
});
it('honors explicit manual order across designations and keeps newcomers',()=>{
 const people=[{id:'a',name:'a',designation:'健管師'},{id:'b',name:'b',designation:'醫務助理'},{id:'new',name:'new',designation:'行政人員'}] as HealthMgmtStaff[];
 expect(sortHMStaff(people,{staffOrder:['b','a']} as any).map(p=>p.id)).toEqual(['b','a','new']);
 expect(orderHMStations(['P','M','D','R','A','G','HA','H','自訂'])).toEqual(['H','HA','G','A','R','D','M','P','自訂']);
});
