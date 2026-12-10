import { supabase } from "./supabaseClient";
import { fetchExamDuration } from "./radiographerExamDuration";
import type { SkillWorkloadRow } from "./skillEvidence";
const fields =
  "id,date,radiographer_name,mr,ct,cta,cta_post_processing,dx,bmd,us_a,us_pelvis_female,us_pelvis_male,us_breast,us_heart,us_thy,us_cca,mg,last_updated";
export async function fetchSkillWorkload(
  from: string,
  to: string,
  names: string[],
  authId: string | undefined,
  signal?: AbortSignal,
): Promise<SkillWorkloadRow[]> {
  if (!authId)
    throw new Error("此帳號尚未完成安全登入設定，無法讀取技能實作證據。");
  const { data, error } = await supabase.auth.getUser();
  if (error || data.user?.id !== authId)
    throw new Error("安全登入已變更或逾期，請重新登入。");
  if (!names.length) return [];
  const rows: SkillWorkloadRow[] = [];
  for (let offset = 0; ; offset += 1000) {
    let query = supabase
      .from("radiographer_daily_workload")
      .select(fields)
      .gte("date", from)
      .lte("date", to)
      .in("radiographer_name", names)
      .order("date")
      .order("radiographer_name")
      .order("id")
      .range(offset, offset + 999);
    if (signal) query = query.abortSignal(signal);
    const { data, error } = await query;
    if (error) throw error;
    rows.push(...((data || []) as unknown as SkillWorkloadRow[]));
    if (!data || data.length < 1000) break;
  }
  return rows;
}
export async function fetchSkillEvidenceData(
  from: string,
  to: string,
  names: string[],
  authId: string | undefined,
  signal?: AbortSignal,
) {
  if (!names.length)
    return { workload: [] as SkillWorkloadRow[], rows: [], days: [] };
  const [workload, duration] = await Promise.all([
    fetchSkillWorkload(from, to, names, authId, signal),
    fetchExamDuration(from, to, signal, authId, {
      staffNames: names,
      metricScopes: ["item", "flow", "allocated", "allocation_flow"],
    }),
  ]);
  return { workload, ...duration };
}
export type SkillEvidenceData = Awaited<
  ReturnType<typeof fetchSkillEvidenceData>
>;
