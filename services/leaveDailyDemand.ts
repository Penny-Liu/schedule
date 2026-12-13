import type {DailyManpowerStats} from '../types';
export type DemandCampus='beitou'|'dazhi';
export function readLeaveDailyDemand(stats:Partial<DailyManpowerStats>|undefined,campus:DemandCampus){
 const value=(key:string):number|null=>{const n=(stats as Record<string,unknown>|undefined)?.[`${campus}_${key}`];return typeof n==='number'&&Number.isFinite(n)&&n>=0?n:null;};
 const usTotal=value('ultrasound'),fibrosis=value('ultrasound_fibrosis');
 return {clients:value('clients'),explanations:value('health_explanations'),
  mrClients:campus==='beitou'?value('mr'):null,mrOrders:campus==='beitou'?value('mr_orders'):null,
  mrLargeMale:value('mr_large_male'),mrLargeFemale:value('mr_large_female'),mrMedium:value('mr_medium'),mrSmall:value('mr_small'),
  ct:campus==='beitou'?value('ct'):null,cta:campus==='beitou'?value('cta'):null,
  us:usTotal!==null&&fibrosis!==null?Math.max(0,usTotal-fibrosis):null,usTotal,fibrosis,heart:value('ultrasound_heart'),
  usClients:campus==='beitou'?value('ultrasound_clients'):null,
  thyroid:value('ultrasound_thyroid'),cca:value('ultrasound_cca'),abdomen:value('ultrasound_abdomen'),breast:value('ultrasound_breast'),pelvic:value('ultrasound_pelvic'),
  bmd:value('bmd'),dx:value('dx'),mg:value('mg'),gi:value('gi')};
}
