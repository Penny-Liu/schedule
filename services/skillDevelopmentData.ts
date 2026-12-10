import {supabase} from './supabaseClient';
import {type DevelopmentInput,type DevelopmentRecord,validateDevelopment} from './skillDevelopment';
import {toLocalISOString} from './utils';
export function developmentError(error:unknown):string {
 const e=error as {code?:string;message?:string};
 if(e?.message?.startsWith('請先完成安全登入')||e?.message?.startsWith('安全登入已變更'))return e.message;
 if(['42P01','PGRST205'].includes(e?.code||''))return '培育資料表尚未安裝，請先由系統管理員套用第二批 SQL 更新。';
 if(e?.code==='42501')return '目前登入沒有覆核權限，請確認主管安全登入。';
 if(e?.message?.includes('Goal is closed'))return '此目標已結案，請重新整理或建立新目標。';
 if(e?.message?.includes('Practice and feedback'))return '請先補上至少一筆有效練習與回饋，再完成目標。';
 return '紀錄讀取或儲存失敗，請重新整理後再試。';
}
async function requireIdentity(expected:string|undefined){
 if(!expected)throw new Error('請先完成安全登入綁定。');
 const {data,error}=await supabase.auth.getUser();
 if(error||data.user?.id!==expected)throw new Error('安全登入已變更，請重新登入。');
}
export async function fetchDevelopment(staffId:string,skillId:string,authId:string|undefined,signal?:AbortSignal):Promise<DevelopmentRecord[]>{
 await requireIdentity(authId);
 const rows:DevelopmentRecord[]=[];
 for(let offset=0;;offset+=500){
  let query=supabase.from('radiographer_skill_records').select('*').eq('staff_id',staffId).eq('skill_id',skillId).order('created_at',{ascending:false}).order('id').range(offset,offset+499);
  if(signal)query=query.abortSignal(signal);
  const {data,error}=await query;if(error)throw error;
  rows.push(...(data||[]) as DevelopmentRecord[]);if(!data||data.length<500)return rows;
 }
}
export async function saveDevelopment(input:DevelopmentInput,authId:string|undefined){
 const validation=validateDevelopment(input,toLocalISOString(new Date()));if(validation)throw new Error(validation);
 await requireIdentity(authId);
 // Actor, author name and timestamp are set by the database trigger.
 const {data,error}=await supabase.from('radiographer_skill_records').insert({...input,note:input.note.trim()}).select('id').single();
 if(error)throw error;if(!data?.id)throw new Error('紀錄尚未確認寫入，請重新整理核對。');
}

export async function fetchDevelopmentGoals(staffIds:string[],authId:string|undefined,signal?:AbortSignal):Promise<DevelopmentRecord[]>{
 await requireIdentity(authId);if(!staffIds.length)return [];
 const rows:DevelopmentRecord[]=[];
 for(let offset=0;;offset+=500){
  let query=supabase.from('radiographer_skill_records').select('*').in('staff_id',staffIds).in('kind',['goal','review']).order('created_at',{ascending:false}).order('id').range(offset,offset+499);
  if(signal)query=query.abortSignal(signal);
  const {data,error}=await query;if(error)throw error;
  rows.push(...(data||[]) as DevelopmentRecord[]);if(!data||data.length<500)return rows;
 }
}
