import {it,expect} from 'vitest';
import {sumWorkloadUnits,workloadUnitBreakdown} from './workloadTrace';
it('reconciles weighted totals while excluding informational count/percentage fields',()=>{
 const row={mr:2.5,usTeaching:3,floorControlScore:6,floorControlOrders:50};
 const weights={mr:2,us:1.5,floorControl:999,floorControlPercentage:12};
 const fields=['mr','usTeaching','floorControl','floorControlOrders','floorControlPercentage'];
 expect(sumWorkloadUnits(row,fields,weights)).toBe(15.5);
 const lines=workloadUnitBreakdown(row,fields,weights);expect(lines).toHaveLength(3);expect(lines.find(l=>l.field==='floorControl')).toMatchObject({quantity:50,weight:.12,units:6});
 expect(lines.find(l=>l.field==='usTeaching')).toMatchObject({quantity:3,weight:1.5,units:4.5});
});
it('keeps an explicit zero teaching weight and missing values at zero',()=>{
 expect(sumWorkloadUnits({mrTeaching:2},['mrTeaching','ct'],{mr:5,mrTeaching:0})).toBe(0);
});
it('keeps fractional credits unrounded until the final displayed total',()=>{
 const units=sumWorkloadUnits({mrTeaching:.125,ct:2},['mrTeaching','ct'],{mr:3,ct:1});expect(units).toBe(2.375);expect(Math.round(units)).toBe(2);
});
