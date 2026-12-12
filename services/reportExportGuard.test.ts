import {it,expect} from 'vitest';
import {beginReportExport,reportReadLabel} from './reportExportGuard';
it('blocks incomplete and failed reads without confusing zero with missing',()=>{
 expect(()=>beginReportExport(false,'',()=>'' )).toThrow('尚未完整');expect(()=>beginReportExport(true,'連線失敗',()=>'' )).toThrow('連線失敗');expect(()=>beginReportExport(true,'',()=> 'zero rows')()).not.toThrow();
});
it('rejects a changed period, account or data snapshot after asynchronous generation',()=>{
 for(const kind of ['period','account','rows']){let token='original';const check=beginReportExport(true,'',()=>token);token=kind;expect(check).toThrow('已取消匯出');}
});
it('uses Taipei time for an auditable read timestamp',()=>{expect(reportReadLabel('2026-12-12T04:00:00Z')).toContain('12:00:00');});

import {db} from './store';
import {UserRole} from '../types';
it('detects actual schedule and workload changes in each module without issuing a new network read',()=>{
 const store=db as any,original={hm:store.healthMgmtShifts,doctor:store.doctorShifts,workloads:store.workloads,user:store.currentUser};
 try{
 store.currentUser={id:'export-admin',role:UserRole.SYSTEM_ADMIN};
 for(const kind of ['healthMgmt','doctor','radiographer'] as const){
 const check=beginReportExport(true,'',()=>db.getStatisticsExportToken(kind));
 if(kind==='healthMgmt')store.healthMgmtShifts=[...store.healthMgmtShifts,{id:'new',userId:'person',date:'2026-12-15',station:'H',revision:'new'}];
 if(kind==='doctor')store.doctorShifts=[...store.doctorShifts,{id:'new',doctorId:'doctor',date:'2026-12-15',station:'CT',revision:'new'}];
 if(kind==='radiographer')store.workloads=[...store.workloads,{radiographerName:'同仁',date:'2026-12',mr:10}];
 expect(check).toThrow('已取消匯出');
 }
 }finally{store.healthMgmtShifts=original.hm;store.doctorShifts=original.doctor;store.workloads=original.workloads;store.currentUser=original.user;}
});
