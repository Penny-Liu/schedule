import { supabase } from './supabaseClient';
import {isDeveloperSandboxActive} from './developerSandbox';
export type AssistantCancellation = {
  date: string; source_name: string; cancelled: boolean; revision: string; updated_at: string; updated_by: string;
};
export function visibleAssistantNames(names: string[], date: string, cancellations: AssistantCancellation[]) {
  const cancelled = new Set(cancellations.filter(row => row.date === date && row.cancelled).map(row => row.source_name));
  return names.filter(name => !cancelled.has(name));
}
export async function saveAssistantCancellation(date: string, name: string, cancelled: boolean, previous: AssistantCancellation | undefined): Promise<AssistantCancellation> {
  if(isDeveloperSandboxActive())throw new Error('測試模式不支援取消正式工讀安排');
  const { data, error } = await supabase.rpc('set_assistant_cancellation', {
    p_date: date, p_source_name: name, p_cancelled: cancelled, p_expected_revision: previous?.revision || null,
  });
  if (error) throw new Error(error.code === 'PGRST202' ? '助理取消功能的資料庫更新尚未套用' : error.message);
  if (!data?.revision || data.date !== date || data.source_name !== name || data.cancelled !== cancelled) throw new Error('取消紀錄尚未確認，請重新讀取');
  return data as AssistantCancellation;
}
