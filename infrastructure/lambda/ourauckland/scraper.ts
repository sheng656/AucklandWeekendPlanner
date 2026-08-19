import * as cheerio from 'cheerio';
import { cleanText as sharedCleanText } from '../shared/utils';
import { mapToMacroRegion as sharedMapToMacroRegion } from '../shared/regions';

export interface ListEventCandidate {
  title: string;
  detailUrl: string;
  dateSnippet?: string;
  imageUrl?: string;
}

export interface DetailEventData {
  title: string;
  description?: string;
  dateText?: string;
  locationText?: string;
  wardTag?: string;
  costText?: string;
  imageUrl?: string;
  startAtIso?: string;
  endAtIso?: string;
}

const WEEKDAY_WEEKEND_REGEX = /\b(sat(?:urday)?|sun(?:day)?)\b/i;
const WEEKDAY_WEEKDAY_REGEX = /\b(mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:rsday)?|fri(?:day)?)\b/i;

const ADULT_KEYWORDS = [
  'revue', 'strip', 'burlesque', '18+', 'r18',
  'adults only', 'adult only', 'male revue', 'female revue',
  'exotic dance', 'gentleman', 'lingerie', 'erotic'
];

export function buildSurfaceFormBody(page: number, startDate: string, endDate: string): URLSearchParams {
  const body = new URLSearchParams();
  body.set('Page', String(page));
  body.set('SearchArea', '');
  body.set('SearchQuickDate', '');
  body.set('SearchArg', '');
  body.set('SearchCategory', '');
  body.set('SearchDateFrom', startDate);
  body.set('SearchDateTo', endDate);
  body.set('SearchCost', '');
  return body;
}

function cleanText(input?: string | null, maxLength?: number): string {
  return sharedCleanText(input, maxLength);
}

function absolutizeUrl(rawUrl: string, baseUrl: string): string {
  try {
    return new URL(rawUrl, baseUrl).toString();
  } catch {
    return rawUrl;
  }
}

/**
 * Umbraco CMS stores media links in bracket notation: [https://ourauckland.aucklandcouncil.govt.nz/media/...]
 * absolutizeUrl treats these as relative paths and prepends the base URL, producing 404 URLs.
 * This function extracts the real URL from within the brackets before resolution.
 */
function sanitizeImageUrl(raw: string): string {
  const bracketMatch = raw.match(/\[([^\]]+)\]/);
  if (bracketMatch) return bracketMatch[1].trim();
  return raw;
}

function normalizeImageUrl(input: any, detailUrl: string): string | undefined {
  if (!input) return undefined;

  let raw: string | undefined;
  if (typeof input === 'string') {
    raw = input;
  } else if (Array.isArray(input) && input.length > 0) {
    const first = input[0];
    raw = typeof first === 'string' ? first : first?.url;
  } else if (typeof input === 'object') {
    raw = input.url;
  }

  if (!raw) return undefined;
  return absolutizeUrl(sanitizeImageUrl(raw), detailUrl);
}

export function isBotBlockedOrChallenge(html: string): boolean {
  if (!html) return true;
  const lower = html.toLowerCase();
  return (
    lower.includes('just a moment...') ||
    lower.includes('cf-browser-verification') ||
    lower.includes('attention required! | cloudflare') ||
    lower.includes('challenge-platform') ||
    lower.includes('403 forbidden')
  );
}

export function extractListCandidates(html: string, baseUrl: string): ListEventCandidate[] {
  if (isBotBlockedOrChallenge(html)) {
    return [];
  }

  const $ = cheerio.load(html);
  const seen = new Set<string>();
  const out: ListEventCandidate[] = [];

  $('a[href*="/events/"]').each((_, elem) => {
    const href = $(elem).attr('href');
    if (!href) return;

    // Filter out pagination links, query string filters, or root/search links
    if (href.includes('?') || href === '/events/' || href === '/events' || href.endsWith('/events/')) {
      return;
    }

    const detailUrl = absolutizeUrl(href, baseUrl);
    if (seen.has(detailUrl)) return;

    const card = $(elem).closest('article, li, .event, .search-result, .result, .card, div');
    const titleFromLink = cleanText($(elem).text());
    const titleFromCard = cleanText(card.find('h1, h2, h3, .title, .event-title').first().text());
    const title = titleFromCard || titleFromLink || '';

    // Discard generic navigation titles
    const lowerTitle = title.toLowerCase();
    if (!title || lowerTitle === 'events' || lowerTitle === 'search' || lowerTitle === 'next' || lowerTitle === 'previous') {
      return;
    }

    const dateSnippet = cleanText(card.find('time, .date, .event-date, .when').first().text()) || undefined;
    
    // Support lazy-loaded images & srcset
    const imgEl = card.find('img').first();
    const rawImgSrc =
      imgEl.attr('src') ||
      imgEl.attr('data-src') ||
      imgEl.attr('data-lazy-src') ||
      imgEl.attr('data-original') ||
      undefined;
    const imageUrl = rawImgSrc ? sanitizeImageUrl(rawImgSrc) : undefined;

    out.push({ title, detailUrl, dateSnippet, imageUrl: imageUrl ? absolutizeUrl(imageUrl, baseUrl) : undefined });
    seen.add(detailUrl);
  });

  return out;
}

// Cleans "Show map", "View map", icons and whitespace from location text
export function cleanLocationText(raw?: string): string | undefined {
  if (!raw) return undefined;
  const cleaned = cleanText(raw)
    .replace(/\b(show|view)\s+map\b/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return cleaned || undefined;
}

function getByLabeledBlock($: cheerio.CheerioAPI, labels: string[]): string | undefined {
  const lowered = labels.map((l) => l.toLowerCase());

  // OurAuckland pattern: <div class="event-panel__group"><h3 class="small">Where</h3><p>Location</p></div>
  const h3Small = $('h3.small').filter((_, el) => {
    const text = cleanText($(el).text()).toLowerCase().replace(/:$/, '');
    return lowered.includes(text);
  }).first();

  if (h3Small.length) {
    const panelGroup = h3Small.parent();
    if (panelGroup.hasClass('event-panel__group')) {
      const clone = panelGroup.clone();
      clone.find('h3, .location-link, a, svg').remove();
      return cleanText(clone.text());
    }

    const nextP = h3Small.next('p');
    if (nextP.length) {
      const pClone = nextP.clone();
      pClone.find('.location-link, a, svg').remove();
      return cleanText(pClone.text());
    }

    const directParent = h3Small.parent();
    const allText = cleanText(directParent.text());
    const labelText = cleanText(h3Small.text());
    const remaining = allText.replace(labelText, '').trim();
    if (remaining) return remaining;
  }

  // Fallback: dt/dd pattern
  const dtValue = $('dt').filter((_, el) => {
    const text = cleanText($(el).text()).toLowerCase().replace(/:$/, '');
    return lowered.includes(text);
  }).first().next('dd');
  const dtText = cleanText(dtValue.text());
  if (dtText) return dtText;

  // Fallback: generic heading+sibling pattern
  const heading = $('h1,h2,h3,h4,strong,b,p,span,div').filter((_, el) => {
    const text = cleanText($(el).text()).toLowerCase();
    return lowered.some((l) => text === l || text.startsWith(`${l}:`));
  }).first();

  if (heading.length) {
    const sibling = cleanText(heading.next().text());
    if (sibling) return sibling;
    const inline = cleanText(heading.text()).replace(/^([^:]+):\s*/i, '');
    if (inline && !lowered.includes(inline.toLowerCase())) return inline;
  }

  return undefined;
}

function parseTimeComponent(t: string): { hour: number; minute: number } | undefined {
  const match = t.trim().match(/^(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?$/i);
  if (!match) return undefined;
  let h = parseInt(match[1], 10);
  const m = match[2] ? parseInt(match[2], 10) : 0;
  const mer = match[3] ? match[3].toLowerCase() : undefined;
  if (mer === 'pm' && h < 12) h += 12;
  if (mer === 'am' && h === 12) h = 0;
  if (h >= 0 && h < 24 && m >= 0 && m < 60) {
    return { hour: h, minute: m };
  }
  return undefined;
}

export function extractTimesFromText(text?: string): { start?: string; end?: string } {
  if (!text) return {};
  const normalized = text.replace(/\s+/g, ' ');

  // Range format: "10am-5pm", "10:00am – 11:30am", "10.05am-4.30pm", "1pm - 3pm", "10am - 12pm"
  const rangeMatch = normalized.match(/(\d{1,2}(?:[:.]\d{2})?\s*(?:am|pm)?)\s*(?:-|–|to)\s*(\d{1,2}(?:[:.]\d{2})?\s*(?:am|pm))/i);
  if (rangeMatch) {
    let startComp = parseTimeComponent(rangeMatch[1]);
    let endComp = parseTimeComponent(rangeMatch[2]);
    if (startComp && endComp && !rangeMatch[1].toLowerCase().includes('am') && !rangeMatch[1].toLowerCase().includes('pm')) {
      const endMer = rangeMatch[2].toLowerCase().includes('pm') ? 'pm' : 'am';
      if (endMer === 'pm' && startComp.hour < 12 && startComp.hour < endComp.hour) {
        startComp.hour += 12;
      }
    }
    const startStr = startComp ? `${String(startComp.hour).padStart(2, '0')}:${String(startComp.minute).padStart(2, '0')}:00` : undefined;
    const endStr = endComp ? `${String(endComp.hour).padStart(2, '0')}:${String(endComp.minute).padStart(2, '0')}:00` : undefined;
    return { start: startStr, end: endStr };
  }

  // Single time: "10am", "10:30am", "11:00am", "14:00"
  const singleMatch = normalized.match(/\b(\d{1,2}(?:[:.]\d{2})?\s*(?:am|pm))\b/i);
  if (singleMatch) {
    const comp = parseTimeComponent(singleMatch[1]);
    if (comp) {
      return { start: `${String(comp.hour).padStart(2, '0')}:${String(comp.minute).padStart(2, '0')}:00` };
    }
  }

  return {};
}

// Convert any Date/ISO or time string into ISO 8601 string in Auckland timezone
export function formatToAucklandIso(dateStr: string, timeStr?: string): string {
  try {
    const decoded = dateStr.replace(/&#x2B;/g, '+');
    if (decoded.includes('T') && !timeStr) {
      const d = new Date(decoded);
      if (!isNaN(d.getTime())) {
        const formatter = new Intl.DateTimeFormat('en-CA', {
          timeZone: 'Pacific/Auckland',
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: false
        });
        const parts = formatter.formatToParts(d);
        const map: Record<string, string> = {};
        parts.forEach(p => map[p.type] = p.value);
        let h = map.hour || '00';
        if (h === '24') h = '00';
        return `${map.year}-${map.month}-${map.day}T${h}:${map.minute || '00'}:${map.second || '00'}+12:00`;
      }
    }

    const ymdMatch = decoded.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (ymdMatch) {
      const time = timeStr || '00:00:00';
      return `${ymdMatch[1]}-${ymdMatch[2]}-${ymdMatch[3]}T${time}+12:00`;
    }

    return decoded;
  } catch {
    return dateStr;
  }
}

export function parseDateTextToIso(dateText?: string, targetDate?: string): string | undefined {
  if (!dateText && !targetDate) return undefined;
  const times = extractTimesFromText(dateText);

  let resolvedDate = targetDate;
  if (!resolvedDate && dateText) {
    const dmyMatch = dateText.match(/(\d{1,2})\s+([a-zA-Z]+)\s+(\d{4})/);
    if (dmyMatch) {
      const parsed = Date.parse(`${dmyMatch[1]} ${dmyMatch[2]} ${dmyMatch[3]} 12:00:00 GMT+12`);
      if (!isNaN(parsed)) {
        const d = new Date(parsed);
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        resolvedDate = `${y}-${m}-${day}`;
      }
    }
  }

  if (resolvedDate) {
    return formatToAucklandIso(resolvedDate, times.start);
  }

  return undefined;
}

export function evaluateWeekendFromDateText(dateText?: string): boolean | undefined {
  if (!dateText) return undefined;
  const text = dateText.toLowerCase();
  if (WEEKDAY_WEEKEND_REGEX.test(text)) return true;
  if (WEEKDAY_WEEKDAY_REGEX.test(text)) return false;
  return undefined;
}

export function extractLdJson(html: string): any | null {
  const $ = cheerio.load(html);
  let data: any = null;

  $('script[type="application/ld+json"]').each((_, elem) => {
    try {
      const json = JSON.parse($(elem).html() || '');
      const items = Array.isArray(json) ? json : [json];
      const eventObj = items.find((item: any) => 
        item['@type'] === 'Event' || 
        (Array.isArray(item['@type']) && item['@type'].includes('Event'))
      );
      
      if (eventObj) {
        data = eventObj;
        return false; // break loop
      }
      return true;
    } catch {
      return true;
    }
  });

  return data;
}

export function parseDetailEvent(html: string, detailUrl: string, targetDate?: string): DetailEventData {
  if (isBotBlockedOrChallenge(html)) {
    return { title: '', startAtIso: '' };
  }

  const $ = cheerio.load(html);
  const ldJson = extractLdJson(html);

  // 1. Title
  const metaTitle = cleanText($('meta[property="og:title"]').attr('content'));
  const rawTitle =
    cleanText($('h1').first().text()) ||
    metaTitle ||
    cleanText($('title').first().text()) ||
    '';

  const title = cleanText(ldJson?.name || rawTitle);
  if (!title || title.toLowerCase() === 'events' || title.toLowerCase().includes('just a moment') || title.toLowerCase().includes('cloudflare')) {
    return { title: '', startAtIso: '' };
  }

  // 2. Description
  const description = cleanText(
    $('meta[property="og:description"]').attr('content') ||
    $('article p').first().text() ||
    $('.content p').first().text()
  ) || undefined;

  // 3. Date / Time Text
  const dateText =
    getByLabeledBlock($, ['when', 'date', 'time']) ||
    cleanText($('time').first().text()) ||
    undefined;

  // 4. Location & Council Ward Tag
  const rawWhereText = getByLabeledBlock($, ['where', 'location', 'venue', 'address']);
  let cleanWhere = cleanLocationText(rawWhereText);

  // Google Maps link query parameter (if available)
  const mapsLink = $('a[href*="maps.google.com/?q="], a[href*="google.com/maps"]').attr('href');
  let gmapsQuery: string | undefined = undefined;
  if (mapsLink) {
    try {
      const u = new URL(mapsLink);
      gmapsQuery = decodeURIComponent(u.searchParams.get('q') || '').trim();
    } catch {}
  }

  const locationText = cleanLocationText(ldJson?.location?.name || ldJson?.location?.address?.streetAddress || cleanWhere || gmapsQuery);

  // Extract Council Ward / Local Board tag
  const wardTag = $('.event-panel-tags a[href*="local="], .event-panel-tags a').filter((_, el) => {
    const t = $(el).text().toLowerCase();
    return t.includes('ward') || t.includes('local board');
  }).first().text().trim() || undefined;

  // 5. Cost Text
  const costText =
    getByLabeledBlock($, ['cost', 'price', 'entry', 'admission']) ||
    undefined;

  // 6. Image Candidate
  const rawImageCandidate =
    $('meta[property="og:image"]').attr('content') ||
    $('.c-event-header img, .article-header img, .hero img, .event-image img, .feature-image img, .article-image img').first().attr('src') ||
    $('figure img').first().attr('src') ||
    $('article img').first().attr('src') ||
    undefined;
  const imageUrlRaw = rawImageCandidate ? sanitizeImageUrl(rawImageCandidate) : undefined;

  // 7. Resolve Start & End Date Time
  const times = extractTimesFromText(dateText);
  let resolvedStartDate = targetDate;
  if (!resolvedStartDate && dateText) {
    const dmyMatch = dateText.match(/(\d{1,2})\s+([a-zA-Z]+)\s+(\d{4})/);
    if (dmyMatch) {
      const parsed = Date.parse(`${dmyMatch[1]} ${dmyMatch[2]} ${dmyMatch[3]} 12:00:00 GMT+12`);
      if (!isNaN(parsed)) {
        const d = new Date(parsed);
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        resolvedStartDate = `${y}-${m}-${day}`;
      }
    }
  }

  let startAtIso: string | undefined = undefined;
  let endAtIso: string | undefined = undefined;

  if (ldJson?.startDate && !targetDate) {
    startAtIso = formatToAucklandIso(ldJson.startDate);
    if (ldJson?.endDate) {
      endAtIso = formatToAucklandIso(ldJson.endDate);
    }
  } else if (resolvedStartDate) {
    startAtIso = formatToAucklandIso(resolvedStartDate, times.start);
    if (times.end) {
      endAtIso = formatToAucklandIso(resolvedStartDate, times.end);
    }
  }

  return {
    title,
    description: cleanText(ldJson?.description || description, 200),
    dateText,
    locationText,
    wardTag,
    costText: cleanText(costText),
    imageUrl: normalizeImageUrl(ldJson?.image, detailUrl) || (imageUrlRaw ? absolutizeUrl(imageUrlRaw, detailUrl) : undefined),
    startAtIso: startAtIso || (targetDate ? `${targetDate}T00:00:00+12:00` : ''),
    endAtIso,
  };
}

export function isAppropriateEvent(event: { title: string; description?: string }): boolean {
  const title = (event.title || '').trim();
  if (!title || title.length < 3) return false;

  const lowerTitle = title.toLowerCase();
  if (lowerTitle === 'events' || lowerTitle.includes('just a moment') || lowerTitle.includes('attention required') || lowerTitle.includes('403 forbidden')) {
    return false;
  }

  const text = `${lowerTitle} ${(event.description || '').toLowerCase()}`;
  return !ADULT_KEYWORDS.some((kw) => text.includes(kw));
}

export function mapToMacroRegion(locationSummary?: string, wardTag?: string): string {
  return sharedMapToMacroRegion(locationSummary, wardTag);
}

export function deriveSourceEventId(detailUrl: string): string {
  const slug = detailUrl
    .replace(/\?.*$/, '')
    .replace(/\/$/, '')
    .split('/')
    .pop();
  return slug || Buffer.from(detailUrl).toString('base64').slice(0, 24);
}

export function estimateIsFree(costText?: string): boolean | undefined {
  if (!costText) return undefined;
  const text = costText.toLowerCase();
  if (text.includes('free')) return true;
  if (text.includes('paid') || text.includes('$') || text.includes('from ')) return false;
  return undefined;
}
