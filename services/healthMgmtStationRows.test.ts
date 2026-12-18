import {expect,it} from 'vitest';
import {hmTaskRows,HM_STATION_ROWS,hmOtherTasks,hmSiteAssignment} from './healthMgmtStationRows';
it('shows every assigned task row while deduplicating aliases within a row',()=>{
 expect(hmTaskRows('H','問1,問2,抽1,基A,前流,主控,輔控')).toEqual(['問診','抽血','基礎','外流動','主控','輔控']);
 expect(hmTaskRows('G','診1,麻3,POR')).toEqual(['診1','POR','麻3']);
 expect(hmTaskRows('G','洗流')).toEqual(['洗滌','流動']);
 expect(hmTaskRows('R','早班,晚班')).toEqual(['早班','晚班']);
 expect(hmTaskRows('D','營1,營3')).toEqual(['營1','營3']);
});
it('retains people without a listed station task in their group pending row',()=>{
 expect(hmTaskRows('H',undefined)).toEqual(['未排班人員']);
 expect(hmTaskRows('H','專案,行政')).toEqual(['專案','其它']);
 expect(hmTaskRows('H','問1,專案')).toEqual(['問診','專案']);
 expect(HM_STATION_ROWS.H.slice(-4)).toEqual(['輔控','專案','其它','未排班人員']);
 expect(hmTaskRows('H','非問診,備註@@問1')).toEqual(['其它']);
 expect(HM_STATION_ROWS.H.at(-1)).toBe('未排班人員');
});

it('lists other task labels without duplicating known task labels or notes',()=>{
 expect(hmTaskRows('H','供餐')).toEqual(['其它']);
 expect(hmTaskRows('H','問1,供餐,行政,供餐')).toEqual(['問診','其它']);
 expect(hmOtherTasks('H','問1,供餐,行政,供餐@@備註')).toEqual(['供餐','行政']);
 expect(hmSiteAssignment('H','問診','HA')).toEqual({station:'HA',task:'問診'});
 expect(hmSiteAssignment('G','麻3')).toEqual({station:'A',task:'麻3'});
 expect(hmSiteAssignment('H','其它')).toEqual({station:'H',task:''});
});
