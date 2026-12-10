import {describe,it,expect} from 'vitest';
import {calculateContributionTrial,summarizeContributions,validateContribution,type ContributionRecord,type ContributionInput} from './contributionTrial';
const event:ContributionRecord={id:'e',staff_id:'a',kind:'event',parent_id:null,record_date:'2026-11-30',event_date:'2026-11-30',category:'support',title:'臨時支援',action_text:'支援跨區任務',result_text:'完成交接',note:null,decision:null,trial_score:null,created_by:'a',author_name:'甲',created_at:'2026-11-30T10:00:00Z'};
const review=(id:string,score:number|null,date='2026-12-01T10:00:00Z'):ContributionRecord=>({...event,id,kind:'review',parent_id:'e',record_date:'2026-12-01',category:null,title:null,action_text:null,result_text:null,note:'依具體成果覆核',decision:'approved',trial_score:score,created_at:date});
const range={staffId:'a',from:'2026-11-03',to:'2026-12-02'};
describe('period contribution ledger',()=>{
 it('uses original event dates and latest review, including later approvals',()=>{
  const summary=summarizeContributions([event,review('r1',60),review('r2',80,'2026-12-10T10:00:00Z')],range);expect(summary.score).toBe(80);expect(summary.approved).toBe(1);
  expect(summarizeContributions([event,review('r',90)],{...range,from:'2026-12-01'}).events).toHaveLength(0);
 });
 it('does not turn missing/unrated events into zero and preserves real zero',()=>{
  expect(summarizeContributions([],range).score).toBeNull();expect(summarizeContributions([event],range).pending).toBe(1);
  expect(summarizeContributions([event,review('r',null)],range)).toMatchObject({score:null,unrated:1});
  expect(summarizeContributions([event,review('r',0)],range).score).toBe(0);
 });
 it('excludes rejected/void events and other people',()=>{
  const rejected={...review('r',null),decision:'rejected' as const};expect(summarizeContributions([event,rejected],range).approved).toBe(0);
  const voided={...review('v',null),kind:'void' as const,decision:null};expect(summarizeContributions([event,review('r',90),voided],range).score).toBeNull();
  expect(summarizeContributions([{...event,staff_id:'b'}],range).events).toHaveLength(0);
 });
 it('requires action/result and does not allow events to self-approve',()=>{
  const {id,event_date,created_by,author_name,created_at,...input}=event;
  expect(validateContribution(input,'2026-12-09')).toBeNull();expect(validateContribution({...input,decision:'approved'},'2026-12-09')).not.toBeNull();expect(validateContribution({...input,result_text:' '},'2026-12-09')).not.toBeNull();expect(validateContribution({...input,record_date:'2026-02-30'},'2026-12-09')).not.toBeNull();
 });
});
describe('adjustable trial, without preset weights',()=>{
 const data={units:600,days:20,extraScore:80,estimated:false,confirmed:true,workloadReady:true};
 it('withholds totals until weights, source confirmation and required inputs are valid',()=>{
  expect(calculateContributionTrial(data,{workloadWeight:null,extraWeight:null,dailyBenchmark:null}).score).toBeNull();
  expect(calculateContributionTrial(data,{workloadWeight:70,extraWeight:20,dailyBenchmark:30}).score).toBeNull();
  expect(calculateContributionTrial({...data,confirmed:false},{workloadWeight:80,extraWeight:20,dailyBenchmark:30}).score).toBeNull();
  expect(calculateContributionTrial({...data,estimated:true},{workloadWeight:80,extraWeight:20,dailyBenchmark:30}).score).toBeNull();
 });
 it('normalizes workload and caps it at 100 without modifying actual units',()=>{
  expect(calculateContributionTrial(data,{workloadWeight:80,extraWeight:20,dailyBenchmark:30}).score).toBe(96);
  expect(calculateContributionTrial({...data,units:1200},{workloadWeight:80,extraWeight:20,dailyBenchmark:30}).workloadScore).toBe(100);expect(data.units).toBe(600);
 });
 it('handles zero weights, missing contributions, zero days and valid zeros',()=>{
  expect(calculateContributionTrial({...data,extraScore:null},{workloadWeight:100,extraWeight:0,dailyBenchmark:30}).score).toBe(100);
  expect(calculateContributionTrial({...data,extraScore:null},{workloadWeight:80,extraWeight:20,dailyBenchmark:30}).score).toBeNull();
  expect(calculateContributionTrial({...data,days:0},{workloadWeight:100,extraWeight:0,dailyBenchmark:30}).score).toBeNull();
  expect(calculateContributionTrial({...data,units:0,extraScore:0},{workloadWeight:80,extraWeight:20,dailyBenchmark:30}).score).toBe(0);
  expect(calculateContributionTrial({...data,days:0,estimated:true,workloadReady:false},{workloadWeight:0,extraWeight:100,dailyBenchmark:null}).score).toBe(80);
 });
});
