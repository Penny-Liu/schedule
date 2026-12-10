import { describe, expect, it } from "vitest";
import {
  buildUserSkillEvidence,
  getSkillCoverage,
  isSkillRangeValid,
} from "./skillEvidence";
import type { User } from "../types";
import type { ExamDurationRow } from "./radiographerExamDuration";
const person = {
  id: "u",
  name: "甲",
  unlockedSkills: ["S1", "M2", "S1", "unknown"],
  learningSkills: ["S3"],
} as User;
const range = { startDate: "2026-11-20", endDate: "2026-11-20" };
const days = [
  {
    exam_date: "2026-11-20",
    algorithm: "actual-flow-v4",
    source_count: 4,
    synced_at: "2026-11-20",
  },
];
const row = (override: Partial<ExamDurationRow> = {}): ExamDurationRow => ({
  exam_date: "2026-11-20",
  radiographer_id: "u",
  radiographer_name: "甲",
  metric_scope: "allocated",
  category: "US",
  exam_name: "US 均攤｜超音波流程｜甲狀腺超音波",
  location: "北投",
  resource_name: "US1",
  total_count: 3,
  valid_count: 3,
  missing_time_count: 0,
  invalid_time_count: 0,
  zero_count: 0,
  negative_count: 0,
  shared_interval_count: 0,
  duplicate_count: 0,
  outlier_count: 0,
  missing_staff_count: 0,
  duration_histogram: { "300": 2, "900": 1 },
  synced_at: "2026-11-20",
  algorithm: "actual-flow-v4",
  ...override,
});
describe("skill matrix evidence", () => {
  it("counts only known distinct skills and never interprets coverage as expert grading", () => {
    expect(getSkillCoverage(person)).toEqual({ count: 2, total: 12, rate: 17 });
  });
  it("keeps paired skills as separate components and calculates medians from the same population", () => {
    const evidence = buildUserSkillEvidence(
      person,
      range,
      [{ date: "2026-11-20", radiographer_name: "甲", us_thy: 3, us_cca: 0 }],
      [row()],
      days,
      "2026-11-20",
      true,
      {},
    );
    const skill = evidence.find((e) => e.skill.id === "S1")!;
    expect(skill.components.map((c) => c.quantity)).toEqual([3, 0]);
    expect(skill.components[0].comparison?.value).toBeCloseTo(25 / 3);
    expect(skill.components[0].median).toBe(5);
    expect(skill.emptyComponents).toEqual(["US 頸動脈"]);
    expect(skill.status).toBe("qualified");
  });
  it("does not attribute general MR or CT totals to body-part skill achievement", () => {
    const evidence = buildUserSkillEvidence(
      person,
      range,
      [{ date: "2026-11-20", radiographer_name: "甲", mr: 20, ct: 30 }],
      [],
      days,
      "2026-11-20",
      true,
      {},
    );
    for (const id of ["M1", "M2", "M3", "C1", "C3"]) {
      const skill = evidence.find((e) => e.skill.id === id)!;
      expect(skill.mapping.direct).toBe(false);
      expect(skill.flag).toBe("mapping");
    }
  });
  it("does not turn failed or incomplete loads into lack of practice", () => {
    const none = buildUserSkillEvidence(
      person,
      range,
      [],
      [],
      [],
      "2026-11-20",
      false,
      null,
    ).find((e) => e.skill.id === "S1")!;
    expect(none.loaded).toBe(false);
    expect(none.flag).toBe("data");
    expect(none.status).toBe("qualified");
    const gap = buildUserSkillEvidence(
      person,
      range,
      [{ date: "2026-11-20", radiographer_name: "甲", us_thy: 0 }],
      [],
      [],
      "2026-11-20",
      true,
      {},
    ).find((e) => e.skill.id === "S1")!;
    expect(gap.flag).toBe("data");
    const opportunity = buildUserSkillEvidence(
      person,
      range,
      [{ date: "2026-11-20", radiographer_name: "甲", us_thy: 0 }],
      [],
      days,
      "2026-11-20",
      true,
      {},
    ).find((e) => e.skill.id === "S1")!;
    expect(opportunity.flag).toBe("opportunity");
    expect(opportunity.status).toBe("qualified");
  });
  it("uses personal range boundaries and excludes stale algorithms and other staff", () => {
    const evidence = buildUserSkillEvidence(
      person,
      range,
      [
        { date: "2026-11-19", radiographer_name: "甲", us_thy: 100 },
        { date: "2026-11-20", radiographer_name: "乙", us_thy: 50 },
        { date: "2026-11-20", radiographer_name: "甲", us_thy: 3 },
      ],
      [row({ algorithm: "actual-flow-v3" })],
      days,
      "2026-11-20",
      true,
      null,
    ).find((e) => e.skill.id === "S1")!;
    expect(evidence.quantity).toBe(3);
    expect(evidence.components[0].comparison).toBeUndefined();
    expect(evidence.components[0].standardMinutes).toBeNull();
  });
  it("rejects malformed or excessively wide date windows", () => {
    expect(
      isSkillRangeValid({ startDate: "2026-02-30", endDate: "2026-03-01" }),
    ).toBe(false);
    expect(
      isSkillRangeValid({ startDate: "2025-01-01", endDate: "2026-12-31" }),
    ).toBe(false);
    expect(isSkillRangeValid(range)).toBe(true);
  });
});
