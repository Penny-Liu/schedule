import type {User} from '../types';
import {UserRole} from '../types';
export const contributionCategories={support:'臨時支援',coordination:'排班／任務協調',improvement:'流程改善',project:'專案成果',commendation:'表揚／服務貢獻',special:'特殊事件'};
export type ContributionCategory=keyof typeof contributionCategories;
export interface ContributionRecord {id:string;staff_id:string;kind:'event'|'review'|'void';parent_id:string|null;record_date:string;event_date:string;category:ContributionCategory|null;title:string|null;action_text:string|null;result_text:string|null;note:string|null;decision:'approved'|'rejected'|null;trial_score:number|null;created_by:string;author_name:string;created_at:string;}
export type ContributionInput=Omit<ContributionRecord,'id'|'event_date'|'created_by'|'author_name'|'created_at'>;
export interface ContributionRange{staffId:string;from:string;to:string;}
export function validContributionRange(range:ContributionRange){
 const valid=(date:string)=>/^\d{4}-\d{2}-\d{2}$/.test(date)&&Number.isFinite(Date.parse(date))&&new Date(date).toISOString().slice(0,10)===date;
 return !!range.staffId&&valid(range.from)&&valid(range.to)&&range.from<=range.to&&(Date.parse(range.to)-Date.parse(range.from))/86400000<366;
}
export function managesContributions(user:Pick<User,'role'>){return [UserRole.SYSTEM_ADMIN,UserRole.SUPERVISOR].includes(user.role);}
export function validateContribution(r:ContributionInput,today:string):string|null{
 if(!r.staff_id||!['event','review','void'].includes(r.kind))return '請選擇人員與紀錄類型';
 if(!/^\d{4}-\d{2}-\d{2}$/.test(r.record_date)||!Number.isFinite(Date.parse(r.record_date))||new Date(r.record_date).toISOString().slice(0,10)!==r.record_date||r.record_date>today)return '請填寫有效日期，不能晚於今天';
 const text=(value:string|null,max:number)=>!!value?.trim()&&value.trim().length<=max;
 if(r.kind==='event'){
  if(r.parent_id||!r.category||!Object.keys(contributionCategories).includes(r.category)||!text(r.title,120)||!text(r.action_text,2000)||!text(r.result_text,2000))return '請填寫類型、事件名稱、具體行動與結果';
  if(r.decision!==null||r.trial_score!==null||r.note!==null)return '事件不能自行設定覆核結果或試算分';
 }else{
  if(!r.parent_id||!text(r.note,2000))return '請選擇事件並填寫覆核依據／更正原因';
  if(r.category!==null||r.title!==null||r.action_text!==null||r.result_text!==null)return '覆核不修改事件原文';
  if(r.kind==='review'&&!['approved','rejected'].includes(r.decision||''))return '請選擇覆核結果';
  if(r.kind==='void'&&(r.decision!==null||r.trial_score!==null))return '撤銷紀錄不接受覆核分數';
  if(r.trial_score!==null&&(r.decision!=='approved'||!Number.isFinite(r.trial_score)||r.trial_score<0||r.trial_score>100))return '試算參考分需為 0～100，且只能填於通過覆核的事件';
 }
 return null;
}
export function summarizeContributions(records:ContributionRecord[],range:ContributionRange){
 const scoped=records.filter(r=>r.staff_id===range.staffId&&r.event_date>=range.from&&r.event_date<=range.to);
 const voided=new Set(scoped.filter(r=>r.kind==='void').map(r=>r.parent_id));
 const events=scoped.filter(r=>r.kind==='event').map(event=>{
  const review=scoped.filter(r=>r.kind==='review'&&r.parent_id===event.id).sort((a,b)=>b.created_at.localeCompare(a.created_at)||b.id.localeCompare(a.id))[0];
  return {event,review,status:voided.has(event.id)?'void' as const:review?.decision||'pending' as const};
 });
 const approved=events.filter(e=>e.status==='approved'),rated=approved.filter(e=>e.review?.trial_score!==null&&e.review?.trial_score!==undefined);
 return {events,pending:events.filter(e=>e.status==='pending').length,approved:approved.length,unrated:approved.length-rated.length,score:approved.length&&approved.length===rated.length? rated.reduce((n,e)=>n+Number(e.review!.trial_score),0)/rated.length:null};
}
export interface TrialSettings {workloadWeight:number|null;extraWeight:number|null;dailyBenchmark:number|null;}
export function calculateContributionTrial(input:{units:number;days:number;extraScore:number|null;estimated:boolean;confirmed:boolean;workloadReady:boolean},settings:TrialSettings){
 const {workloadWeight:w,extraWeight:e,dailyBenchmark:b}=settings;
 const blocked=(reason:string)=>({score:null,workloadScore:null,extraScore:input.extraScore,reason});
 if(w===null||e===null||!Number.isFinite(w)||!Number.isFinite(e)||w<0||e<0||w>100||e>100||Math.abs(w+e-100)>0.00001)return blocked('請輸入權重，兩項合計須為 100%');
 if(w>0&&input.estimated)return blocked('含預估工作量，請先關閉預估再試算');
 if(!input.confirmed)return blocked('請先核對工作量、日期範圍及計算工作日');
 let workloadScore:number|null=null;
 if(w>0){
  if(!input.workloadReady)return blocked('工作量或教學來源尚未完整讀取，暫不試算');
  if(b===null||!Number.isFinite(b)||b<=0)return blocked('請填寫大於 0 的日均 100 分基準');
  if(!Number.isFinite(input.units)||input.units<0||!Number.isFinite(input.days)||input.days<=0)return blocked('缺少有效工作量或計算工作日');
  workloadScore=Math.min(100,input.units/input.days/b*100);
 }
 if(e>0&&(input.extraScore===null||!Number.isFinite(input.extraScore)||input.extraScore<0||input.extraScore>100))return blocked('額外貢獻尚缺已覆核且完整填分的事件');
 return {score:(workloadScore||0)*w/100+(input.extraScore||0)*e/100,workloadScore,extraScore:input.extraScore,reason:''};
}
