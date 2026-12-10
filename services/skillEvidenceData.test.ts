import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ getUser: vi.fn(), from: vi.fn() }));
vi.mock("./supabaseClient", () => ({
  supabase: { auth: { getUser: mocks.getUser }, from: mocks.from },
}));
import { fetchSkillWorkload } from "./skillEvidenceData";
beforeEach(() => vi.clearAllMocks());
describe("skill workload fetch completeness", () => {
  it("fails closed for missing and mismatched identities", async () => {
    await expect(
      fetchSkillWorkload("2026-11-01", "2026-11-30", ["甲"], undefined),
    ).rejects.toThrow("安全登入");
    mocks.getUser.mockResolvedValue({
      data: { user: { id: "other" } },
      error: null,
    });
    await expect(
      fetchSkillWorkload("2026-11-01", "2026-11-30", ["甲"], "self"),
    ).rejects.toThrow("登入");
    expect(mocks.from).not.toHaveBeenCalled();
  });
  it("pages beyond 1000 rows and scopes the query to requested names", async () => {
    mocks.getUser.mockResolvedValue({
      data: { user: { id: "self" } },
      error: null,
    });
    let page = 0;
    const q: any = {
      select: vi.fn(() => q),
      gte: vi.fn(() => q),
      lte: vi.fn(() => q),
      in: vi.fn(() => q),
      order: vi.fn(() => q),
      range: vi.fn(async () => ({
        data: Array.from({ length: page++ === 0 ? 1000 : 1 }, () => ({
          date: "2026-11-01",
          radiographer_name: "甲",
        })),
        error: null,
      })),
    };
    mocks.from.mockReturnValue(q);
    expect(
      await fetchSkillWorkload("2026-11-01", "2026-11-30", ["甲"], "self"),
    ).toHaveLength(1001);
    expect(q.in).toHaveBeenCalledWith("radiographer_name", ["甲"]);
    expect(q.range).toHaveBeenCalledTimes(2);
  });
  it("throws on a later page error instead of returning partial totals", async () => {
    mocks.getUser.mockResolvedValue({
      data: { user: { id: "self" } },
      error: null,
    });
    let page = 0;
    const q: any = {
      select: vi.fn(() => q),
      gte: vi.fn(() => q),
      lte: vi.fn(() => q),
      in: vi.fn(() => q),
      order: vi.fn(() => q),
      range: vi.fn(async () =>
        page++ === 0
          ? { data: Array(1000).fill({}), error: null }
          : { data: null, error: { message: "page failed" } },
      ),
    };
    mocks.from.mockReturnValue(q);
    await expect(
      fetchSkillWorkload("2026-11-01", "2026-11-30", ["甲"], "self"),
    ).rejects.toEqual({ message: "page failed" });
  });
});
