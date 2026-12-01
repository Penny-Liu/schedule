import { describe, expect, it } from 'vitest';
import { getPersonalStatisticsRanges, missingStatisticsRanges } from './statisticsCoverage';
const range = (startDate: string, endDate: string) => ({ startDate, endDate });
describe('personal cycle coverage', () => {
  it('includes October for all reported November personal cycles', () => {
    const people = ['2026-10-27', '2026-10-29', '2026-10-31', '2026-10-31'].map(startDate => ({
      personalCycles: { '2026-11': range(startDate, '2026-11-30') },
    }));
    expect(getPersonalStatisticsRanges(range('2026-11-01', '2026-11-30'), '2026-11', people))
      .toEqual([range('2026-10-27', '2026-11-30')]);
  });
  it('only requests missing days, including cross-year gaps', () => {
    expect(missingStatisticsRanges([range('2026-12-29', '2027-01-05')], [range('2027-01-01', '2027-01-03')]))
      .toEqual([range('2026-12-29', '2026-12-31'), range('2027-01-04', '2027-01-05')]);
  });
  it('does not refill complete overlapping ranges or gaps between separate cycles', () => {
    expect(missingStatisticsRanges([range('2026-10-27', '2026-11-30')], [range('2026-10-01', '2026-12-01')])).toEqual([]);
    expect(getPersonalStatisticsRanges(range('2026-11-01', '2026-11-30'), '2026-11', [{personalCycles: {'2026-11': range('2026-08-01','2026-08-05')}}]))
      .toEqual([range('2026-08-01','2026-08-05'),range('2026-11-01','2026-11-30')]);
  });
});
