import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import SkillDashboardPage from "./SkillDashboardPage";
import SkillEvidenceDrawer from "../components/skills/SkillEvidenceDrawer";
import { buildUserSkillEvidence } from "../services/skillEvidence";
import { db } from "../services/store";
import { UserRole, type User } from "../types";
const user = {
  id: "u",
  name: "測試同仁",
  isRadiographer: true,
  role: UserRole.RADIOGRAPHER_STAFF,
  unlockedSkills: ["S1"],
  learningSkills: ["S3"],
  permissions: [],
} as User;
afterEach(() => vi.restoreAllMocks());
describe("skill matrix first phase", () => {
  it("labels breadth accurately and keeps drilldowns read-only", () => {
    vi.spyOn(db, "getUsers").mockReturnValue([user]);
    const html = renderToStaticMarkup(
      <SkillDashboardPage currentUser={user} />,
    );
    expect(html).toContain("技能涵蓋率");
    expect(html).not.toContain("Mastery Score");
    expect(html).not.toContain("Expert");
    expect(html).not.toContain("Unlock Next Level");
    expect(html).toContain("查看分項量與耗時");
    expect(html).toContain("證據尚未完整載入");
    expect(html).not.toContain("已同步工作量 0 件");
    expect(html).toContain("尚未開放工作量與耗時檢視");
  });
  it("does not display missing evidence as zero practice in the drawer", () => {
    const evidence = buildUserSkillEvidence(
      user,
      { startDate: "2026-12-03", endDate: "2026-12-03" },
      [],
      [],
      [],
      "2026-12-03",
      false,
      null,
    ).find((e) => e.skill.id === "S3")!;
    const html = renderToStaticMarkup(
      <SkillEvidenceDrawer
        name={user.name}
        staff={user} currentUser={user} people={[user]}
        evidence={evidence}
        onClose={() => {}}
      />,
    );
    expect(html).toContain("資料待補");
    expect(html).not.toContain(">0 件<");
    expect(html).toContain('role="dialog"');
    expect(html).toContain("品質覆核與培育追蹤");
  });
});
