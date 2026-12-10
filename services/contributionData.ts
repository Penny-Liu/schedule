import {supabase} from './supabaseClient';
import {type ContributionInput,type ContributionRecord,type ContributionRange,validateContribution,validContributionRange} from './contributionTrial';
import {toLocalISOString} from './utils';
async function identity(expected:string|undefined){if(!expected)throw new Error('請完成安全登入綁定');const {data,error}=await supabase.auth.getUser();if(error||data.user?.id!==expected)throw new Error('安全登入已變更，請重新登入');}
export function contributionError(e:unknown){const err=e as {code?:string;message?:string};if(['PGRST205','42P01'].includes(err.code||''))return '尚未安裝第三批貢獻紀錄 SQL，暫時不能讀寫事件。';if(err.code==='42501')return '目前登入沒有此紀錄的操作權限。';if(err.message?.includes('安全登入')||err.message?.startsWith('請選擇有效'))return err.message;return '貢獻資料讀取或儲存失敗，請重新整理核對後再試。';}
export async function fetchContributions(ranges:ContributionRange[],authId:string|undefined,signal?:AbortSignal):Promise<ContributionRecord[]>{
 await identity(authId);if(!ranges.length)return [];if(ranges.some(range=>!validContributionRange(range)))throw new Error('請選擇有效且不超過366天的貢獻期間');
 const from=ranges.map(r=>r.from).sort()[0],to=ranges.map(r=>r.to).sort().at(-1)!;
 const ids=[...new Set(ranges.map(r=>r.staffId))];const rows:ContributionRecord[]=[];
 for(let offset=0;;offset+=500){
  let query=supabase.from('radiographer_contribution_records').select('*').in('staff_id',ids).gte('event_date',from).lte('event_date',to).order('event_date').order('created_at').order('id').range(offset,offset+499);
  if(signal)query=query.abortSignal(signal);
  const {data,error}=await query;if(error)throw error;
  rows.push(...(data||[]) as ContributionRecord[]);if(!data||data.length<500)return rows.filter(row=>ranges.some(r=>r.staffId===row.staff_id&&row.event_date>=r.from&&row.event_date<=r.to));
 }
}
export async function saveContribution(input:ContributionInput,authId:string|undefined){
 const validation=validateContribution(input,toLocalISOString(new Date()));if(validation)throw new Error(validation);await identity(authId);
 const {data,error}=await supabase.from('radiographer_contribution_records').insert(input).select('id').single();if(error)throw error;if(!data?.id)throw new Error('未確認寫入，請重新整理');
}
