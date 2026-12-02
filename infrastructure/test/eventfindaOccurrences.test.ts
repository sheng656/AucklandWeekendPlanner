import { isSkippedSampleImageUrl, resolveWeekendOccurrences } from '../lambda/cron/eventfindaOccurrences';

describe('eventfindaOccurrences', () => {
  const validWeekendDates = new Set([
    '2026-12-05',
    '2026-12-06',
    '2026-12-12',
    '2026-12-13',
  ]);
  const thisWeekendRange = { start: '2026-12-05', end: '2026-12-06' };
  const nextWeekendRange = { start: '2026-12-12', end: '2026-12-13' };

  test('expands recurring event sessions for target weekend only and ignores older series start', () => {
    const item = {
      id: 883357,
      name: "Parnell Farmers' Market",
      datetime_start: '2025-03-15 08:00:00',
      datetime_end: '2026-12-19 12:00:00',
      sessions: {
        sessions: [
          { datetime_start: '2026-12-02 08:00:00', datetime_end: '2026-12-02 12:00:00', is_cancelled: false },
          { datetime_start: '2026-12-05 08:00:00', datetime_end: '2026-12-05 12:00:00', is_cancelled: false },
          { datetime_start: '2026-12-12 08:00:00', datetime_end: '2026-12-12 12:00:00', is_cancelled: false },
        ],
      },
    };

    expect(resolveWeekendOccurrences(item, thisWeekendRange, validWeekendDates)).toEqual([
      {
        datetimeStart: '2026-12-05 08:00:00',
        datetimeEnd: '2026-12-05 12:00:00',
        occurrenceDate: '2026-12-05',
      },
    ]);

    expect(resolveWeekendOccurrences(item, nextWeekendRange, validWeekendDates)).toEqual([
      {
        datetimeStart: '2026-12-12 08:00:00',
        datetimeEnd: '2026-12-12 12:00:00',
        occurrenceDate: '2026-12-12',
      },
    ]);
  });

  test('ignores cancelled sessions and picks earliest session per day', () => {
    const item = {
      id: 999,
      datetime_start: '2026-01-01 09:00:00',
      sessions: {
        sessions: [
          { datetime_start: '2026-12-05 09:00:00', datetime_end: '2026-12-05 11:00:00', is_cancelled: true },
          { datetime_start: '2026-12-05 14:00:00', datetime_end: '2026-12-05 16:00:00', is_cancelled: false },
          { datetime_start: '2026-12-05 11:30:00', datetime_end: '2026-12-05 13:30:00', is_cancelled: false },
          { datetime_start: '2026-12-06 10:00:00', datetime_end: '2026-12-06 12:00:00', is_cancelled: false },
        ],
      },
    };

    expect(resolveWeekendOccurrences(item, thisWeekendRange, validWeekendDates)).toEqual([
      {
        datetimeStart: '2026-12-05 11:30:00',
        datetimeEnd: '2026-12-05 13:30:00',
        occurrenceDate: '2026-12-05',
      },
      {
        datetimeStart: '2026-12-06 10:00:00',
        datetimeEnd: '2026-12-06 12:00:00',
        occurrenceDate: '2026-12-06',
      },
    ]);
  });

  test('normalizes ongoing event with missing sessions to targetRange.start preserving time', () => {
    const item = {
      id: 921076,
      datetime_start: '2026-01-24 09:30:00',
      datetime_end: '2026-12-19 15:00:00',
    };

    expect(resolveWeekendOccurrences(item, thisWeekendRange, validWeekendDates)).toEqual([
      {
        datetimeStart: '2026-12-05 09:30:00',
        datetimeEnd: '2026-12-19 15:00:00',
        occurrenceDate: '2026-12-05',
      },
    ]);
  });

  test('preserves single-day event already inside target weekend without sessions', () => {
    const item = {
      id: 960119,
      datetime_start: '2026-12-06 13:30:00',
      datetime_end: '2026-12-06 17:00:00',
    };

    expect(resolveWeekendOccurrences(item, thisWeekendRange, validWeekendDates)).toEqual([
      {
        datetimeStart: '2026-12-06 13:30:00',
        datetimeEnd: '2026-12-06 17:00:00',
        occurrenceDate: '2026-12-06',
      },
    ]);
  });

  test('identifies Eventfinda global sample-images placeholder URLs', () => {
    expect(
      isSkippedSampleImageUrl('https://cdn.eventfinda.co.nz/images/global/sample-images/sample-images-festivals-27.webp?b')
    ).toBe(true);
    expect(
      isSkippedSampleImageUrl('https://cdn.eventfinda.co.nz/uploads/events/transformed/2191405-936145-7.jpg')
    ).toBe(false);
    expect(isSkippedSampleImageUrl(undefined)).toBe(false);
  });
});
