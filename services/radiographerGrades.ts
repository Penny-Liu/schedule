import {UserRole,type User} from '../types';
export const gradeCriteriaFields={technical:'技術／獨立作業',quality:'品質與改善',teaching:'教學／培育',leadership:'Leadership／任務承擔',experience:'經驗與其他條件'};
export interface GradeCriteria {level:number;technical:string;quality:string;teaching:string;leadership:string;experience:string;}
export interface GradeRubric {id:string;title:string;status:'draft'|'published';criteria:GradeCriteria[];based_on:string|null;note:string;created_by:string;author_name:string;created_at:string;}
export type GradeRubricInput=Omit<GradeRubric,'id'|'created_by'|'author_name'|'created_at'>;
export interface GradeApproval {id:string;staff_id:string;kind:'approve'|'void';level:number|null;rubric_id:string|null;effective_date:string|null;previous_id:string|null;target_id:string|null;reason:string;evidence:string|null;created_by:string;author_name:string;created_at:string;}
export type GradeSummaryRecord=Pick<GradeApproval,'id'|'staff_id'|'kind'|'level'|'effective_date'|'target_id'|'created_at'>;
export type GradeApprovalInput=Omit<GradeApproval,'id'|'created_by'|'author_name'|'created_at'>;
export function canManageGrades(user:Pick<User,'role'>){return [UserRole.SYSTEM_ADMIN,UserRole.SUPERVISOR].includes(user.role);}
export function canReadGrades(user:Pick<User,'role'|'id'>,staffId:string){return canManageGrades(user)||user.id===staffId;}
export function blankGradeCriteria():GradeCriteria[]{return Array.from({length:10},(_,i)=>({level:i+1,technical:'',quality:'',teaching:'',leadership:'',experience:''}));}
export function validateGradeRubric(input:GradeRubricInput):string|null{
 if(!input.title.trim()||input.title.trim().length>120||!input.note.trim()||input.note.trim().length>2000)return '請填寫資格表名稱與版本／發布說明';
 if(!['draft','published'].includes(input.status)||!Array.isArray(input.criteria)||input.criteria.length!==10)return '資格表需包含 T1～T10';
 for(let i=0;i<10;i++){
  const row=input.criteria[i];if(!row||row.level!==i+1)return '資格條件需依 T1～T10 順序且不可重複';
  const values=Object.keys(gradeCriteriaFields).map(key=>row[key as keyof typeof gradeCriteriaFields]);
  if(values.some(v=>typeof v!=='string'||v.length>2000))return `T${i+1} 每項條件最多2000字`;
  if(input.status==='published'&&values.every(v=>!v.trim()))return `T${i+1} 尚未填寫資格條件，只能保存草稿`;
 }
 return null;
}
export function validateGradeApproval(input:GradeApprovalInput):string|null{
 if(!input.staff_id||!['approve','void'].includes(input.kind)||!input.reason.trim()||input.reason.trim().length>2000)return '請選擇人員並填寫核定／撤銷原因';
 if(input.kind==='approve'){
  if(!Number.isInteger(input.level)||input.level!<1||input.level!>10||!input.rubric_id||input.target_id)return '請選擇 T1～T10 與已發布資格版本';
  if(!input.effective_date||!/^\d{4}-\d{2}-\d{2}$/.test(input.effective_date)||!Number.isFinite(Date.parse(input.effective_date))||new Date(input.effective_date).toISOString().slice(0,10)!==input.effective_date)return '請選擇有效的生效日期';
  if(!input.evidence?.trim()||input.evidence.trim().length>4000)return '請填寫具體核定依據與覆核資料';
 }else if(!input.target_id||input.level!==null||input.rubric_id!==null||input.effective_date!==null||input.evidence!==null)return '撤銷需選擇原核定紀錄，不接受新的職等內容';
 return null;
}
export function latestGradeRecord(records:GradeApproval[],staffId:string){return records.filter(r=>r.staff_id===staffId).sort((a,b)=>b.created_at.localeCompare(a.created_at)||b.id.localeCompare(a.id))[0];}
export function effectiveGrade<T extends GradeSummaryRecord>(records:T[],staffId:string,asOf:string):T|null{
 const own=records.filter(r=>r.staff_id===staffId),voided=new Set(own.filter(r=>r.kind==='void').map(r=>r.target_id));
 return own.filter(r=>r.kind==='approve'&&!voided.has(r.id)&&!!r.effective_date&&r.effective_date<=asOf).sort((a,b)=>b.effective_date!.localeCompare(a.effective_date!)||b.created_at.localeCompare(a.created_at)||b.id.localeCompare(a.id))[0]||null;
}
