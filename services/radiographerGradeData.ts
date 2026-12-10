import {supabase} from './supabaseClient';
import {type GradeApproval,type GradeSummaryRecord,type GradeApprovalInput,type GradeRubric,type GradeRubricInput,validateGradeApproval,validateGradeRubric} from './radiographerGrades';
export function gradeError(error:unknown){const e=error as {code?:string;message?:string};if(['PGRST205','42P01'].includes(e.code||''))return '尚未安裝第四批職等 SQL，請先由系統管理員更新資料庫。';if(e.message?.includes('Grade history changed'))return '此人的核定紀錄已更新，請重新整理後核對最新版本。';if(e.message?.includes('Published rubric required'))return '核定只能使用已發布的資格條件版本。';if(e.code==='42501')return '沒有職等資料的操作權限，請確認主管安全登入。';if(e.message?.includes('安全登入'))return e.message;return '職等資料讀取或儲存失敗，請重新整理再試。';}
async function identity(expected:string|undefined){if(!expected)throw new Error('請先完成安全登入綁定');const {data,error}=await supabase.auth.getUser();if(error||data.user?.id!==expected)throw new Error('安全登入已變更，請重新登入');}
export async function fetchGradeRubrics(authId:string|undefined,signal?:AbortSignal):Promise<GradeRubric[]>{
 await identity(authId);const rows:GradeRubric[]=[];
 for(let offset=0;;offset+=250){let query=supabase.from('radiographer_grade_rubrics').select('*').order('created_at',{ascending:false}).order('id').range(offset,offset+249);if(signal)query=query.abortSignal(signal);const {data,error}=await query;if(error)throw error;rows.push(...(data||[]) as GradeRubric[]);if(!data||data.length<250)return rows;}
}
async function approvalRows<T>(staffIds:string[],authId:string|undefined,columns:string,signal?:AbortSignal):Promise<T[]>{
 await identity(authId);if(!staffIds.length)return [];const rows:T[]=[];
 for(let offset=0;;offset+=500){let query=supabase.from('radiographer_grade_approvals').select(columns).in('staff_id',[...new Set(staffIds)]).order('created_at',{ascending:false}).order('id').range(offset,offset+499);if(signal)query=query.abortSignal(signal);const {data,error}=await query;if(error)throw error;rows.push(...(data||[]) as T[]);if(!data||data.length<500)return rows;}
}
export async function fetchGradeApprovals(staffIds:string[],authId:string|undefined,signal?:AbortSignal):Promise<GradeApproval[]>{return approvalRows<GradeApproval>(staffIds,authId,'*',signal);}
export async function fetchGradeSummary(staffIds:string[],authId:string|undefined,signal?:AbortSignal):Promise<GradeSummaryRecord[]>{return approvalRows<GradeSummaryRecord>(staffIds,authId,'id,staff_id,kind,level,effective_date,target_id,created_at',signal);}
export async function saveGradeRubric(input:GradeRubricInput,authId:string|undefined){const invalid=validateGradeRubric(input);if(invalid)throw new Error(invalid);await identity(authId);const {data,error}=await supabase.from('radiographer_grade_rubrics').insert(input).select('id').single();if(error)throw error;if(!data?.id)throw new Error('尚未確認寫入');}
export async function saveGradeApproval(input:GradeApprovalInput,authId:string|undefined){const invalid=validateGradeApproval(input);if(invalid)throw new Error(invalid);await identity(authId);const {data,error}=await supabase.from('radiographer_grade_approvals').insert(input).select('id').single();if(error)throw error;if(!data?.id)throw new Error('尚未確認寫入');}
