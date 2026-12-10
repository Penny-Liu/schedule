import type { User } from "../types";
import { RADIOGRAPHER_SKILLS } from "./skills";
import {
  buildDurationComparison,
} from "./examDurationComparison";
import type {
  ExamDurationRow,
  DurationSyncDay,
} from "./radiographerExamDuration";
import type { DurationStandardOverrides } from "./examDurationStandards";
export type SkillRange = { startDate: string; endDate: string };
export type SkillWorkloadRow = {
  date: string;
  radiographer_name: string;
  [field: string]: unknown;
};
export type SkillStatus = "unqualified" | "learning" | "qualified";
export type EvidenceFlag =
  | "data"
  | "mapping"
  | "opportunity"
  | "reference"
  | "attention";
export const evidenceLabels: Record<EvidenceFlag, string> = {
  data: "待補資料",
  mapping: "醫令待對照",
  opportunity: "機會待了解",
  reference: "有實作紀錄",
  attention: "耗時待了解",
};
export const statusLabels: Record<SkillStatus, string> = {
  unqualified: "未具備",
  learning: "學習中",
  qualified: "具備",
};
type Component = { label: string; workload: string; duration: string };
type Mapping = { direct: boolean; note?: string; components: Component[] };
const mrReference: Component[] = [
  { label: "MR 醫令參考", workload: "mr", duration: "mr" },
];
export const skillEvidenceMappings: Record<string, Mapping> = {
  R1: {
    direct: true,
    components: [
      { label: "DX", workload: "dx", duration: "dx" },
      { label: "BMD", workload: "bmd", duration: "bmd" },
    ],
  },
  C1: {
    direct: false,
    note: "目前 CT 總量不能直接代表 LDCT；待補醫令對照。",
    components: [
      { label: "CT 總量參考", workload: "ct", duration: "ctGeneral" },
    ],
  },
  C2: {
    direct: true,
    components: [{ label: "CTA", workload: "cta", duration: "cta" }],
  },
  C3: {
    direct: false,
    note: "目前僅有 CT 後處理彙總，須確認 CTA 歸屬後才能認列該技能實績。",
    components: [
      {
        label: "CT 後處理參考",
        workload: "cta_post_processing",
        duration: "ctaPostProcessing",
      },
    ],
  },
  M1: {
    direct: false,
    note: "MR 大／中／小套與全身部位不是相同分類，先保留相關量參考，待醫令對照。",
    components: mrReference,
  },
  M2: {
    direct: false,
    note: "MR 總量無法區分四肢檢查，不能推定此技能實作量。",
    components: mrReference,
  },
  M3: {
    direct: false,
    note: "MR 總量無法區分心臟檢查，不能推定此技能實作量。",
    components: mrReference,
  },
  S1: {
    direct: true,
    components: [
      { label: "US 甲狀腺", workload: "us_thy", duration: "usThy" },
      { label: "US 頸動脈", workload: "us_cca", duration: "usCCA" },
    ],
  },
  S2: {
    direct: true,
    components: [
      { label: "US 腹部", workload: "us_a", duration: "usA" },
      {
        label: "US 骨盆女",
        workload: "us_pelvis_female",
        duration: "usPelvisFemale",
      },
      {
        label: "US 骨盆男",
        workload: "us_pelvis_male",
        duration: "usPelvisMale",
      },
    ],
  },
  S3: {
    direct: true,
    components: [
      { label: "US 乳房", workload: "us_breast", duration: "usBreast" },
    ],
  },
  S4: {
    direct: true,
    components: [
      { label: "US 心臟", workload: "us_heart", duration: "usHeart" },
    ],
  },
  MG: {
    direct: true,
    components: [{ label: "MG", workload: "mg", duration: "mg" }],
  },
};
export function getSkillStatus(user: User, skillId: string): SkillStatus {
  return user.unlockedSkills?.includes(skillId)
    ? "qualified"
    : user.learningSkills?.includes(skillId)
      ? "learning"
      : "unqualified";
}
export function getSkillCoverage(user: User) {
  const count = RADIOGRAPHER_SKILLS.filter((s) =>
    user.unlockedSkills?.includes(s.id),
  ).length;
  return {
    count,
    total: RADIOGRAPHER_SKILLS.length,
    rate: Math.round((count / RADIOGRAPHER_SKILLS.length) * 100),
  };
}
export function isSkillRangeValid(range: SkillRange) {
  return (
    [range.startDate, range.endDate].every(
      (v) =>
        /^\d{4}-\d{2}-\d{2}$/.test(v) &&
        Number.isFinite(Date.parse(v)) &&
        new Date(v).toISOString().slice(0, 10) === v,
    ) &&
    range.startDate <= range.endDate &&
    (Date.parse(range.endDate) - Date.parse(range.startDate)) / 86400000 <= 366
  );
}
export function buildUserSkillEvidence(
  user: User,
  range: SkillRange,
  workload: SkillWorkloadRow[],
  duration: ExamDurationRow[],
  days: DurationSyncDay[],
  today: string,
  loaded: boolean,
  standards: DurationStandardOverrides | null,
) {
  workload = loaded ? workload : [];
  duration = loaded ? duration : [];
  days = loaded ? days : [];
  const ownWork = workload.filter(
    (r) =>
      r.radiographer_name === user.name &&
      r.date >= range.startDate &&
      r.date <= range.endDate,
  );
  const ownDuration = duration.filter(
    (r) =>
      r.radiographer_name === user.name &&
      r.exam_date >= range.startDate &&
      r.exam_date <= range.endDate &&
      (r.category === "US"
        ? r.algorithm === "actual-flow-v4"
        : ["actual-flow-v3", "actual-flow-v4"].includes(r.algorithm)),
  );
  const syncDates = new Set(
    days
      .filter((d) => d.algorithm === "actual-flow-v4")
      .map((d) => d.exam_date),
  );
  let expectedDays = 0,
    syncedDays = 0;
  for (
    let t = isSkillRangeValid(range) ? Date.parse(range.startDate) : NaN;
    t <= Math.min(Date.parse(range.endDate), Date.parse(today));
    t += 86400000
  ) {
    expectedDays++;
    if (syncDates.has(new Date(t).toISOString().slice(0, 10))) syncedDays++;
  }
  const syncComplete = expectedDays > 0 && expectedDays === syncedDays;
  const latest = (values: unknown[]) => {
    const timestamps = values
      .map((v) => (typeof v === "string" ? Date.parse(v) : NaN))
      .filter(Number.isFinite);
    return timestamps.length
      ? new Date(
          timestamps.reduce((max, value) => Math.max(max, value), -Infinity),
        ).toISOString()
      : null;
  };
  const lastWorkloadSync = latest(ownWork.map((r) => r.last_updated));
  const lastDurationSync = latest(ownDuration.map((r) => r.synced_at));
  const compared = buildDurationComparison(
    ownDuration,
    "",
    !syncComplete,
    standards || {},
  );
  return RADIOGRAPHER_SKILLS.map((skill) => {
    const mapping = skillEvidenceMappings[skill.id];
    const components = mapping.components.map((component) => {
      const quantity = ownWork.reduce(
        (sum, row) => sum + Number(row[component.workload] || 0),
        0,
      );
      const comparison = compared.find(
        (c) => c.fieldKey === component.duration,
      );
      const median = comparison?.medianValue ?? null;
      return {
        ...component,
        quantity,
        comparison,
        median,
        standardMinutes:
          standards === null ? null : (comparison?.standardMinutes ?? null),
      };
    });
    const quantity = components.reduce((n, c) => n + c.quantity, 0);
    const hasTiming = components.some((c) => c.comparison?.eligible);
    const incompleteTiming = components.some(
      (c) =>
        c.quantity > 0 &&
        (!c.comparison?.eligible ||
          c.comparison.coverage < 0.8 ||
          c.comparison.flowCount === 0),
    );
    const attention =
      standards !== null &&
      syncComplete &&
      components.some(
        (c) =>
          c.comparison &&
          c.comparison.coverage >= 0.8 &&
          c.comparison.flowCount >= 2 &&
          c.comparison.durationZone === "slower",
      );
    let flag: EvidenceFlag = !loaded
      ? "data"
      : !mapping.direct
        ? "mapping"
        : quantity === 0
          ? syncComplete && ownWork.length > 0
            ? "opportunity"
            : "data"
          : !syncComplete || !hasTiming || incompleteTiming
            ? "data"
            : attention
              ? "attention"
              : "reference";
    const emptyComponents = components
      .filter((c) => c.quantity === 0)
      .map((c) => c.label);
    return {
      skill,
      loaded,
      status: getSkillStatus(user, skill.id),
      range,
      mapping,
      lastWorkloadSync,
      lastDurationSync,
      components,
      quantity,
      flag,
      emptyComponents,
      syncComplete,
      syncedDays,
      expectedDays,
      note: !loaded
        ? "尚未完整載入本期證據，不能解讀為沒有實作。"
        : mapping.note ||
          (flag === "opportunity"
            ? "已載入紀錄未見實作，請核對排班機會與工作量同步；不代表能力不足。"
            : flag === "attention"
              ? "耗時超出標準，先了解個案、等待及帶教情境；本頁尚無品質評核。"
              : flag === "data"
                ? "工作量、有效計時或對照仍待補齊；不據此升降資格。"
                : emptyComponents.length
                  ? `${emptyComponents.join("、")}尚未見實作，請分項檢視。`
                  : "已有本期實作證據，仍需搭配品質與主管覆核。"),
    };
  });
}
export type SkillEvidence = ReturnType<typeof buildUserSkillEvidence>[number];
