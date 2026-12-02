import { cleanText } from '../shared/utils';

export interface WeekendRangeTarget {
  start: string;
  end: string;
}

export interface ResolvedOccurrence {
  datetimeStart: string;
  datetimeEnd?: string;
  occurrenceDate: string;
}

const DATE_TIME_PREFIX_REGEX = /^(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}:\d{2}:\d{2}))?/;

/**
 * Extracts wall-clock YYYY-MM-DD and optional HH:mm:ss directly without timezone shifting,
 * because Eventfinda API v2 returns New Zealand local wall-clock strings without an offset.
 */
function parseWallClockDateTime(value?: string | null): { date: string; time?: string } | null {
  if (!value) return null;
  const trimmed = cleanText(value);
  const match = trimmed.match(DATE_TIME_PREFIX_REGEX);
  if (!match) return null;
  return {
    date: match[1],
    time: match[2],
  };
}

/**
 * Eventfinda generic placeholder URLs currently enter an HTTP redirect loop in undici.
 */
export function isSkippedSampleImageUrl(url?: string | null): boolean {
  if (!url) return false;
  return url.includes('/images/global/sample-images/');
}

/**
 * Expands a raw Eventfinda event into weekend-specific occurrences so recurring or ongoing
 * series whose series `datetime_start` predates the weekend still land inside DynamoDB SK range queries.
 */
export function resolveWeekendOccurrences(
  item: any,
  targetRange: WeekendRangeTarget,
  validWeekendDates: Set<string>
): ResolvedOccurrence[] {
  const rawSessions = item?.sessions?.sessions;
  const sessionList = Array.isArray(rawSessions)
    ? rawSessions
    : rawSessions
      ? [rawSessions]
      : [];

  const earliestByDate = new Map<string, ResolvedOccurrence>();

  for (const session of sessionList) {
    if (!session || session.is_cancelled === true || !session.datetime_start) continue;

    const parsedStart = parseWallClockDateTime(session.datetime_start);
    if (!parsedStart) continue;

    const dateKey = parsedStart.date;
    if (!validWeekendDates.has(dateKey)) continue;
    if (dateKey < targetRange.start || dateKey > targetRange.end) continue;

    const datetimeStart = cleanText(session.datetime_start);
    const datetimeEnd = session.datetime_end ? cleanText(session.datetime_end) : undefined;
    const existing = earliestByDate.get(dateKey);

    if (!existing || datetimeStart < existing.datetimeStart) {
      earliestByDate.set(dateKey, {
        datetimeStart,
        datetimeEnd,
        occurrenceDate: dateKey,
      });
    }
  }

  if (earliestByDate.size > 0) {
    return Array.from(earliestByDate.values()).sort((a, b) =>
      a.occurrenceDate.localeCompare(b.occurrenceDate)
    );
  }

  const parsedFallback = parseWallClockDateTime(item?.datetime_start);
  const fallbackEnd = item?.datetime_end ? cleanText(item.datetime_end) : undefined;

  if (
    parsedFallback &&
    validWeekendDates.has(parsedFallback.date) &&
    parsedFallback.date >= targetRange.start &&
    parsedFallback.date <= targetRange.end
  ) {
    return [
      {
        datetimeStart: cleanText(item.datetime_start),
        datetimeEnd: fallbackEnd,
        occurrenceDate: parsedFallback.date,
      },
    ];
  }

  const timePart = parsedFallback?.time || '10:00:00';
  return [
    {
      datetimeStart: `${targetRange.start} ${timePart}`,
      datetimeEnd: fallbackEnd,
      occurrenceDate: targetRange.start,
    },
  ];
}
