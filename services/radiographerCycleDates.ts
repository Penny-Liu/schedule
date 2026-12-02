import type { RosterCycle } from "../types";

const getNamedCycleMonthKey = (name: string): string | null => {
  const normalized = name.trim();
  const match = normalized.match(/^(\d{4})\/(\d{1,2})$/)
    ?? normalized.match(/^(\d{4})年第(\d{1,2})週期$/);
  return match
    ? `${match[1]}-${match[2].padStart(2, "0")}`
    : null;
};

export const getRadiographerCycleMonthKey = (cycle: RosterCycle): string =>
  getNamedCycleMonthKey(cycle.name) ?? cycle.startDate.slice(0, 7);

export const getRadiographerCycleForMonth = (
  yearMonth: string,
  cycles: RosterCycle[],
): RosterCycle | undefined => {
  const [year, month] = yearMonth.split("-").map(Number);
  const monthStart = `${yearMonth}-01`;
  const monthEnd = `${yearMonth}-${String(new Date(year, month, 0).getDate()).padStart(2, "0")}`;
  // A numbered cycle can start in the preceding month. Match its name first,
  // before the legacy date fallback, so two January starts cannot swap cycles.
  const namedCycle = cycles.find(
    (cycle) => getNamedCycleMonthKey(cycle.name) === yearMonth,
  );
  return namedCycle
    ?? cycles.find((candidate) => candidate.startDate.startsWith(yearMonth))
    ?? cycles.find((candidate) => candidate.startDate <= monthEnd && candidate.endDate >= monthStart);
};

export const getRadiographerDefaultDatesForMonth = (
  yearMonth: string,
  cycles: RosterCycle[],
): { startDate: string; endDate: string } => {
  const [year, month] = yearMonth.split("-").map(Number);
  const monthStart = `${yearMonth}-01`;
  const monthEnd = `${yearMonth}-${String(new Date(year, month, 0).getDate()).padStart(2, "0")}`;

  const cycle = getRadiographerCycleForMonth(yearMonth, cycles);

  return cycle
    ? { startDate: cycle.startDate, endDate: cycle.endDate }
    : { startDate: monthStart, endDate: monthEnd };
};

/** Initial reporting period follows the cycle containing today, including its last day. */
export const getRadiographerDefaultCycleSelection = (
  today: string,
  cycles: RosterCycle[],
): { cycleId: string; monthKey: string } => {
  const active = cycles.filter(cycle => cycle.startDate <= today && today <= cycle.endDate)
    .sort((a, b) => b.startDate.localeCompare(a.startDate) || a.id.localeCompare(b.id))[0];
  return active
    ? { cycleId: active.id, monthKey: getRadiographerCycleMonthKey(active) }
    : { cycleId: "rolling", monthKey: today.slice(0, 7) };
};
