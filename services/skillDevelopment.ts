import type { User } from '../types';
import { UserRole } from '../types';
import { RADIOGRAPHER_SKILLS } from './skills';
export type DevelopmentKind='quality'|'recognition'|'goal'|'practice'|'review'|'void';
export interface DevelopmentRecord {
 id:string;staff_id:string;skill_id:string;kind:DevelopmentKind;parent_id:string|null;
 record_date:string;note:string;sample_count:number|null;acceptable_count:number|null;
 mentor_id:string|null;review_date:string|null;outcome:string|null;
 created_by:string;author_name:string;created_at:string;
}
export type DevelopmentInput=Omit<DevelopmentRecord,'id'|'created_at'|'created_by'|'author_name'>;
export const developmentLabels:Record<DevelopmentKind,string>={quality:'品質抽核',recognition:'技能認定',goal:'培育目標',practice:'練習與回饋',review:'複評',void:'更正撤銷'};
export const recognitionLabels:Record<string,string>={needs_support:'需協助',independent:'可獨立作業',stable:'品質穩定',mentor:'可帶教'};
export const reviewLabels:Record<string,string>={continue:'持續培育',completed:'目標完成',cancelled:'取消目標'};
export function canManageDevelopment(user:Pick<User,'role'>){return [UserRole.SYSTEM_ADMIN,UserRole.SUPERVISOR].includes(user.role);}
export function canReadDevelopment(user:Pick<User,'role'|'id'>,staffId:string){return canManageDevelopment(user)||user.id===staffId;}
export function liveDevelopment(records:DevelopmentRecord[]){
 const voided=new Set(records.filter(r=>r.kind==='void').map(r=>r.parent_id));
 return records.filter(r=>r.kind!=='void'&&!voided.has(r.id));
}
export function summarizeDevelopment(records:DevelopmentRecord[],today:string){
 const live=liveDevelopment(records);
 const latest=(rows:DevelopmentRecord[])=>[...rows].sort((a,b)=>b.created_at.localeCompare(a.created_at)||b.id.localeCompare(a.id))[0];
 const quality=live.filter(r=>r.kind==='quality');
 const sampled=quality.reduce((n,r)=>n+(r.sample_count||0),0),acceptable=quality.reduce((n,r)=>n+(r.acceptable_count||0),0);
 return {sampled,acceptable,recognition:latest(live.filter(r=>r.kind==='recognition')),goals:live.filter(r=>r.kind==='goal').map(goal=>{
  const status=latest(live.filter(r=>r.kind==='review'&&r.parent_id===goal.id))?.outcome||'continue';
  return {goal,status,overdue:status==='continue'&&!!goal.review_date&&goal.review_date<today,practices:live.filter(r=>r.kind==='practice'&&r.parent_id===goal.id)};
 })};
}
export function validateDevelopment(r:DevelopmentInput,today:string):string|null {
 const validDate=(s:string|null)=>!!s&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&!Number.isNaN(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
 if(!RADIOGRAPHER_SKILLS.some(s=>s.id===r.skill_id)||!r.staff_id)return '請選擇有效人員與技能';
 if(!Object.keys(developmentLabels).includes(r.kind))return '無效的紀錄類型';
 if(!validDate(r.record_date)||r.record_date>today)return '紀錄日期須有效且不能晚於今天';
 if(!r.note.trim()||r.note.trim().length>2000)return '請填寫 1～2000 字的具體依據或回饋';
 if(r.kind==='quality'&&(!Number.isInteger(r.sample_count)||r.sample_count!<1||r.sample_count!>10000||!Number.isInteger(r.acceptable_count)||r.acceptable_count!<0||r.acceptable_count!>r.sample_count!))return '請核對抽核數與符合數';
 if(r.kind==='practice'&&(!Number.isInteger(r.sample_count)||r.sample_count!<1||r.sample_count!>10000))return '請填寫 1～10000 次練習';
 if(!['quality','practice'].includes(r.kind)&&(r.sample_count!==null||r.acceptable_count!==null))return '此類紀錄不接受樣本數';
 if(r.kind!=='quality'&&r.acceptable_count!==null)return '符合數僅供品質抽核';
 if(r.kind==='goal'&&(!r.mentor_id||!validDate(r.review_date)||r.review_date!<r.record_date))return '請指定導師與不早於建立日的複評日期';
 if(r.kind!=='goal'&&(r.mentor_id!==null||r.review_date!==null))return '導師與複評日期僅供培育目標';
 if(['practice','review','void'].includes(r.kind)!==!!r.parent_id)return '請核對關聯的目標或原始紀錄';
 if(r.kind==='recognition'&&!Object.keys(recognitionLabels).includes(r.outcome||''))return '請選擇技能認定結果';
 if(r.kind==='review'&&!Object.keys(reviewLabels).includes(r.outcome||''))return '請選擇複評結果';
 if(!['recognition','review'].includes(r.kind)&&r.outcome!==null)return '此類紀錄不接受認定結果';
 return null;
}
