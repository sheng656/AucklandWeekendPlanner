/**
 * Decodes common HTML entities found in scraped content
 */
import { getHolidayName } from './holidays';

export function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&#x2B;/g, '+')
    .replace(/&#xA0;/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#x101;/g, 'a') // Toi o Tamaki handling
    .replace(/&#x113;/g, 'e')
    .replace(/&#x12B;/g, 'i')
    .replace(/&#x14D;/g, 'o')
    .replace(/&#x16B;/g, 'u')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      try {
        return String.fromCodePoint(parseInt(hex, 16));
      } catch {
        return `&#x${hex};`;
      }
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      try {
        return String.fromCodePoint(parseInt(dec, 10));
      } catch {
        return `&#${dec};`;
      }
    });
}

/**
 * Cleans whitespace, decodes entities, and optionally truncates text
 */
export function cleanText(input?: string | null, maxLength?: number): string {
  if (!input) return '';
  let cleaned = decodeHtmlEntities(input)
    .replace(/\s+/g, ' ')
    .trim();
  
  if (maxLength && cleaned.length > maxLength) {
    return cleaned.substring(0, maxLength) + '...';
  }
  return cleaned;
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface WeekendRange {
  startDate: string;
  endDate: string;
}

/**
 * Computes the upcoming Friday to Sunday range for Auckland timezone.
 * Returns ISO dates (YYYY-MM-DD).
 */
export function computeUpcomingWeekendRange(reference = new Date()): WeekendRange {
  const nowInNz = new Date(reference.toLocaleString('en-US', { timeZone: 'Pacific/Auckland' }));
  const day = nowInNz.getDay();
  
  // Friday is day 5. If today is Friday/Sat/Sun, it stays on this weekend.
  // Otherwise, it looks forward to the next Friday.
  const daysUntilFriday = (5 - day + 7) % 7;
  const friday = new Date(nowInNz);
  friday.setDate(nowInNz.getDate() + daysUntilFriday);
  
  const sunday = new Date(friday);
  sunday.setDate(friday.getDate() + 2);

  const format = (d: Date): string => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${dd}`;
  };

  return {
    startDate: format(friday),
    endDate: format(sunday)
  };
}

export interface TwoWeekendRange {
  thisWeekend: { saturday: string; sunday: string };
  nextWeekend: { saturday: string; sunday: string };
  /** Sorted unique ISO dates including adjacent NZ public holidays (Fri before / Mon-Tue after). */
  dates: string[];
  start: string;
  end: string;
  ranges: Array<{ start: string; end: string; label: string }>;
}

/**
 * Computes two upcoming weekends plus adjacent NZ public holidays for Auckland timezone.
 * Preserves thisWeekend/nextWeekend Saturday & Sunday fields for backwards compatibility.
 */
export function computeTwoWeekendRanges(reference = new Date()): TwoWeekendRange {
  const nowInNz = new Date(reference.toLocaleString('en-US', { timeZone: 'Pacific/Auckland' }));
  const day = nowInNz.getDay();

  // Sunday is day 0, Monday is 1, ..., Saturday is 6.
  // If today is Sunday, this weekend's Saturday was yesterday (-1).
  // Otherwise, this weekend's Saturday is 6 - day.
  const daysUntilThisSat = day === 0 ? -1 : 6 - day;

  const getLocalDateOffset = (offset: number): Date => {
    const d = new Date(nowInNz);
    d.setDate(nowInNz.getDate() + offset);
    return d;
  };

  const format = (d: Date): string => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${dd}`;
  };

  const buildLongWeekendBlock = (satOffset: number): string[] => {
    const block: string[] = [];
    const fri = format(getLocalDateOffset(satOffset - 1));
    const sat = format(getLocalDateOffset(satOffset));
    const sun = format(getLocalDateOffset(satOffset + 1));
    const mon = format(getLocalDateOffset(satOffset + 2));
    const tue = format(getLocalDateOffset(satOffset + 3));

    if (getHolidayName(fri)) block.push(fri);
    block.push(sat, sun);
    if (getHolidayName(mon)) {
      block.push(mon);
      // Include Tuesday observed holiday when Monday is also a holiday (e.g. Dec 27-28, 2027)
      if (getHolidayName(tue)) {
        block.push(tue);
      }
    }
    return block;
  };

  const thisSat = format(getLocalDateOffset(daysUntilThisSat));
  const thisSun = format(getLocalDateOffset(daysUntilThisSat + 1));
  const nextSat = format(getLocalDateOffset(daysUntilThisSat + 7));
  const nextSun = format(getLocalDateOffset(daysUntilThisSat + 8));

  const thisBlock = buildLongWeekendBlock(daysUntilThisSat);
  const nextBlock = buildLongWeekendBlock(daysUntilThisSat + 7);
  const dates = Array.from(new Set([...thisBlock, ...nextBlock])).sort();

  return {
    thisWeekend: {
      saturday: thisSat,
      sunday: thisSun,
    },
    nextWeekend: {
      saturday: nextSat,
      sunday: nextSun,
    },
    dates,
    start: dates[0],
    end: dates[dates.length - 1],
    ranges: [
      { start: thisBlock[0], end: thisBlock[thisBlock.length - 1], label: 'this weekend' },
      { start: nextBlock[0], end: nextBlock[nextBlock.length - 1], label: 'next weekend' },
    ],
  };
}


export async function fetchWithRetry(
  url: string,
  options: RequestInit = {},
  retries = 3,
  backoff = 1000
): Promise<Response> {
  let lastError: any;
  for (let i = 0; i < retries; i++) {
    try {
      const response = await fetch(url, options);
      if (response.ok) {
        return response;
      }
      if (response.status >= 500 || response.status === 429) {
        // Retry on server errors or rate limits
        console.warn(`Retry ${i + 1}/${retries} for ${url} due to status ${response.status}`);
      } else {
        // Don't retry on client errors (4xx)
        return response;
      }
    } catch (err: any) {
      lastError = err;
      const errMsg = `${err?.message || ''} ${err?.cause?.message || ''}`;
      if (errMsg.includes('redirect count exceeded')) {
        throw err;
      }
      console.warn(`Retry ${i + 1}/${retries} for ${url} due to error:`, err);
    }
    await sleep(backoff * (i + 1));
  }
  throw lastError || new Error(`Failed to fetch ${url} after ${retries} retries`);
}
