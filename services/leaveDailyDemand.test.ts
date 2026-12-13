import {it,expect} from 'vitest';
import {readLeaveDailyDemand} from './leaveDailyDemand';
it('keeps campus data and MR clients/orders independent while excluding fibrosis from US',()=>{
 const stats={beitou_clients:25,beitou_mr:15,beitou_mr_orders:31,beitou_ultrasound:22,beitou_ultrasound_fibrosis:4,beitou_ultrasound_heart:3,dazhi_clients:9,dazhi_ultrasound:8,dazhi_ultrasound_fibrosis:1};
 expect(readLeaveDailyDemand(stats,'beitou')).toMatchObject({clients:25,mrClients:15,mrOrders:31,us:18,heart:3});
 expect(readLeaveDailyDemand(stats,'dazhi')).toMatchObject({clients:9,mrClients:null,mrOrders:null,ct:null,us:7});
});
it('distinguishes missing and invalid data from explicit zero without inferring MR orders',()=>{
 expect(readLeaveDailyDemand({beitou_mr:5,beitou_clients:0,beitou_ct:NaN,beitou_dx:-1,beitou_ultrasound:10},'beitou')).toMatchObject({clients:0,mrOrders:null,ct:null,dx:null,us:null});
 expect(readLeaveDailyDemand(undefined,'beitou').clients).toBeNull();
 expect(readLeaveDailyDemand({beitou_ultrasound:0,beitou_ultrasound_fibrosis:0},'beitou').us).toBe(0);
 expect(readLeaveDailyDemand({beitou_ultrasound:2,beitou_ultrasound_fibrosis:3},'beitou').us).toBe(0);
});
