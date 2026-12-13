import { NZ_PUBLIC_HOLIDAYS as BACKEND_HOLIDAYS, getHolidayName } from '../lambda/shared/holidays';
import { NZ_PUBLIC_HOLIDAYS as FRONTEND_HOLIDAYS } from '../../frontend/src/lib/holidays';
import { computeTwoWeekendRanges } from '../lambda/shared/utils';

describe('NZ public holidays and long-weekend ranges', () => {
  test('frontend and backend holiday tables stay identical', () => {
    expect(FRONTEND_HOLIDAYS).toEqual(BACKEND_HOLIDAYS);
  });

  test('identifies 2026 Christmas and 2027 New Year holidays', () => {
    expect(getHolidayName('2026-12-25')).toBe('Christmas Day');
    expect(getHolidayName('2026-12-26')).toBe('Boxing Day');
    expect(getHolidayName('2026-12-28')).toBe('Boxing Day (observed)');
    expect(getHolidayName('2027-01-01')).toBe("New Year's Day");
    expect(getHolidayName('2027-01-04')).toBe("Day after New Year's Day (observed)");
  });

  test('widens two-weekend range to include Christmas 2026 long weekend', () => {
    // Mon 2026-12-14 NZDT -> 2026-12-13T21:00:00Z
    const ref = new Date('2026-12-13T21:00:00Z');
    const result = computeTwoWeekendRanges(ref);
    expect(result.dates).toEqual([
      '2026-12-19',
      '2026-12-20',
      '2026-12-25',
      '2026-12-26',
      '2026-12-27',
      '2026-12-28',
    ]);
    expect(result.start).toBe('2026-12-19');
    expect(result.end).toBe('2026-12-28');
    expect(result.ranges[1]).toEqual({
      start: '2026-12-25',
      end: '2026-12-28',
      label: 'next weekend',
    });
  });

  test('widens two-weekend range to include New Year 2027 long weekend', () => {
    // Mon 2026-12-21 NZDT -> 2026-12-20T21:00:00Z
    const ref = new Date('2026-12-20T21:00:00Z');
    const result = computeTwoWeekendRanges(ref);
    expect(result.dates).toEqual([
      '2026-12-25',
      '2026-12-26',
      '2026-12-27',
      '2026-12-28',
      '2027-01-01',
      '2027-01-02',
      '2027-01-03',
      '2027-01-04',
    ]);
    expect(result.start).toBe('2026-12-25');
    expect(result.end).toBe('2027-01-04');
  });
});
