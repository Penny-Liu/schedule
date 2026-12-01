export type StatisticsRange = { startDate: string; endDate: string };

const nextDate = (date: string, offset = 1) => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
};
const validDate = (date: string) => /^\d{4}-\d{2}-\d{2}$/.test(date || '') &&
  Number.isFinite(Date.parse(`${date}T00:00:00Z`)) &&
  new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) === date;

/** Merge only touching ranges, without downloading gaps between distinct cycles. */
export function mergeStatisticsRanges(ranges: StatisticsRange[]): StatisticsRange[] {
  const sorted = ranges.filter(r => validDate(r.startDate) && validDate(r.endDate) && r.startDate <= r.endDate)
    .map(r => ({ startDate: r.startDate, endDate: r.endDate }))
    .sort((a, b) => a.startDate.localeCompare(b.startDate));
  const merged: StatisticsRange[] = [];
  for (const range of sorted) {
    const last = merged[merged.length - 1];
    if (last && range.startDate <= nextDate(last.endDate)) {
      if (range.endDate > last.endDate) last.endDate = range.endDate;
    } else merged.push(range);
  }
  return merged;
}

export function missingStatisticsRanges(requested: StatisticsRange[], covered: StatisticsRange[]): StatisticsRange[] {
  const complete = mergeStatisticsRanges(covered);
  const missing: StatisticsRange[] = [];
  for (const range of mergeStatisticsRanges(requested)) {
    let cursor = range.startDate;
    for (const done of complete) {
      if (done.endDate < cursor) continue;
      if (done.startDate > range.endDate) break;
      if (done.startDate > cursor) missing.push({ startDate: cursor, endDate: nextDate(done.startDate, -1) });
      cursor = nextDate(done.endDate);
      if (cursor > range.endDate) break;
    }
    if (cursor <= range.endDate) missing.push({ startDate: cursor, endDate: range.endDate });
  }
  return missing;
}

export function getPersonalStatisticsRanges(
  fallback: StatisticsRange,
  monthKey: string | null,
  people: { personalCycles?: Record<string, StatisticsRange> }[],
): StatisticsRange[] {
  return mergeStatisticsRanges([fallback, ...people.map(person => monthKey ? person.personalCycles?.[monthKey] : undefined)
    .filter((range): range is StatisticsRange => !!range)]);
}
