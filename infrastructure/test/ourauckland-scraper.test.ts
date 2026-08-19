import {
  buildSurfaceFormBody,
  evaluateWeekendFromDateText,
  extractListCandidates,
  parseDetailEvent,
  extractLdJson,
  mapToMacroRegion,
  isBotBlockedOrChallenge,
  extractTimesFromText,
  cleanLocationText,
} from '../lambda/ourauckland/scraper';
import { computeUpcomingWeekendRange } from '../lambda/shared/utils';

describe('ourauckland scraper helpers', () => {
  test('buildSurfaceFormBody keeps area and cost empty', () => {
    const body = buildSurfaceFormBody(2, '2026-05-16', '2026-05-17');

    expect(body.get('Page')).toBe('2');
    expect(body.get('SearchArea')).toBe('');
    expect(body.get('SearchCost')).toBe('');
    expect(body.get('SearchDateFrom')).toBe('2026-05-16');
    expect(body.get('SearchDateTo')).toBe('2026-05-17');
  });

  test('computeUpcomingWeekendRange returns ISO strings', () => {
    const range = computeUpcomingWeekendRange();
    expect(range.startDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(range.endDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  test('computeUpcomingWeekendRange is consistent (Sat to Sun)', () => {
    const ref = new Date('2026-05-11T12:00:00Z'); // Monday
    const range = computeUpcomingWeekendRange(ref);
    expect(range.startDate).toBe('2026-05-15'); // Friday
    expect(range.endDate).toBe('2026-05-17');   // Sunday
  });

  test('extractListCandidates gets unique event detail URLs', () => {
    const html = `
      <div>
        <article>
          <a href="/events/2026/05/family-day/">Family day</a>
          <time>Saturday 16 May</time>
        </article>
        <article>
          <a href="/events/2026/05/family-day/">Family day duplicate</a>
        </article>
        <article>
          <a href="/events/2026/05/science-show/">Science show</a>
        </article>
      </div>
    `;

    const rows = extractListCandidates(html, 'https://ourauckland.aucklandcouncil.govt.nz');
    expect(rows).toHaveLength(2);
    expect(rows[0].detailUrl).toContain('/events/2026/05/family-day/');
    expect(rows[1].detailUrl).toContain('/events/2026/05/science-show/');
  });

  test('extractTimesFromText extracts time ranges accurately', () => {
    expect(extractTimesFromText('Saturday 15 August 2026 10am-5pm')).toEqual({ start: '10:00:00', end: '17:00:00' });
    expect(extractTimesFromText('10:00am – 11:30am')).toEqual({ start: '10:00:00', end: '11:30:00' });
    expect(extractTimesFromText('10.05am-4.30pm')).toEqual({ start: '10:05:00', end: '16:30:00' });
    expect(extractTimesFromText('1:00pm - 3:00pm')).toEqual({ start: '13:00:00', end: '15:00:00' });
    expect(extractTimesFromText('1-3pm')).toEqual({ start: '13:00:00', end: '15:00:00' });
    expect(extractTimesFromText('Saturday 11:00am')).toEqual({ start: '11:00:00' });
  });

  test('cleanLocationText strips Show map and extra whitespace', () => {
    expect(cleanLocationText('Homestead Galleries, 2 Mt Lebanon Lane Show map')).toBe('Homestead Galleries, 2 Mt Lebanon Lane');
    expect(cleanLocationText('Takapuna Library View map')).toBe('Takapuna Library');
  });

  test('parseDetailEvent extracts date, location and cost from labeled sections', () => {
    const html = `
      <html>
        <head>
          <meta property="og:title" content="Clay Creations" />
          <meta property="og:image" content="/media/test.jpg" />
        </head>
        <body>
          <h1>Clay Creations</h1>
          <div class="event-panel__group">
            <h3 class="small">When</h3>
            <p>Saturday 16 May 2026 10:00am</p>
          </div>
          <div class="event-panel__group">
            <h3 class="small">Where</h3>
            <p>Takapuna Library</p>
            <a class="location-link" href="https://maps.google.com/?q=Takapuna+Library">Show map</a>
          </div>
          <div class="event-panel__group">
            <h3 class="small">Cost</h3>
            Free
          </div>
        </body>
      </html>
    `;

    const result = parseDetailEvent(html, 'https://ourauckland.aucklandcouncil.govt.nz/events/2026/05/clay-creations/', '2026-05-16');
    expect(result.title).toBe('Clay Creations');
    expect(result.dateText).toContain('Saturday 16 May 2026');
    expect(result.locationText).toBe('Takapuna Library');
    expect(result.costText).toBe('Free');
    expect(result.imageUrl).toContain('/media/test.jpg');
    expect(result.startAtIso).toBe('2026-05-16T10:00:00+12:00');
  });

  test('evaluateWeekendFromDateText identifies weekday and weekend', () => {
    expect(evaluateWeekendFromDateText('Saturday 16 May 2026')).toBe(true);
    expect(evaluateWeekendFromDateText('Tuesday 19 May 2026')).toBe(false);
    expect(evaluateWeekendFromDateText('16 May 2026')).toBeUndefined();
  });

  test('parseDetailEvent extracts from OurAuckland event-panel structure with ward tag', () => {
    const html = `
      <html>
        <head>
          <meta property="og:title" content="Microgreens workshop for kids" />
          <meta property="og:image" content="https://ourauckland.aucklandcouncil.govt.nz/media/m0kfv4cw/kids-microgreens_uxka1mmv.png" />
        </head>
        <body>
          <h1>Microgreens workshop for kids</h1>
          <div class="event-panel__group">
            <h3 class="small">Where</h3>
            <p>Henderson Library</p>
          </div>
          <div class="event-panel__group">
            <h3 class="small">When</h3>
            <p>Thursday 9 April 2026 - Thursday 17 December 2026 10am-12pm</p>
          </div>
          <div class="event-panel__group">
            <h3 class="small">Cost</h3>
            Free
          </div>
          <div class="event-panel__group">
            <ul class="event-panel-tags">
              <li><a href="/local/?local=waitakere-ward">Waitākere Ward</a></li>
            </ul>
          </div>
          <article>
            <p>A fun, hands-on microgreens workshop for kids and their caregivers.</p>
          </article>
        </body>
      </html>
    `;

    const result = parseDetailEvent(html, 'https://ourauckland.aucklandcouncil.govt.nz/events/2026/01/microgreens-workshop-for-kids/', '2026-08-22');
    expect(result.title).toBe('Microgreens workshop for kids');
    expect(result.locationText).toBe('Henderson Library');
    expect(result.wardTag).toBe('Waitākere Ward');
    expect(result.dateText).toContain('April 2026');
    expect(result.costText).toBe('Free');
    expect(result.description).toContain('microgreens workshop');
    expect(result.startAtIso).toBe('2026-08-22T10:00:00+12:00');
    expect(result.endAtIso).toBe('2026-08-22T12:00:00+12:00');
    expect(mapToMacroRegion(result.locationText, result.wardTag)).toBe('West Auckland');
  });
});

describe('ourauckland scraper specific improvements', () => {
  test('extractLdJson parses event data correctly', () => {
    const html = `
      <script type="application/ld+json">
      {
        "@context": "https://schema.org",
        "@type": "Event",
        "name": "JSON-LD Event",
        "startDate": "2026-05-16T10:00:00+12:00",
        "endDate": "2026-05-16T15:00:00+12:00",
        "location": {
          "@type": "Place",
          "name": "Auckland Central Library"
        }
      }
      </script>
    `;
    const data = extractLdJson(html);
    expect(data.name).toBe('JSON-LD Event');
    expect(data.startDate).toBe('2026-05-16T10:00:00+12:00');
    expect(data.endDate).toBe('2026-05-16T15:00:00+12:00');
  });

  test('mapToMacroRegion correctly identifies Wards and venues', () => {
    expect(mapToMacroRegion('Blockhouse Bay Library')).toBe('West Auckland');
    expect(mapToMacroRegion('578 Blockhouse Bay Road')).toBe('West Auckland');
    expect(mapToMacroRegion('Britomart Transport Centre')).toBe('Central Auckland');
    expect(mapToMacroRegion('Takapuna Beach')).toBe('North Shore');
    expect(mapToMacroRegion('Tumeke Cycle Space', 'Waitematā & Gulf Ward')).toBe('Central Auckland');
    expect(mapToMacroRegion('Mairangi Arts Centre')).toBe('North Shore');
    expect(mapToMacroRegion('Regionwide')).toBe('Central Auckland');
    expect(mapToMacroRegion('Middle of nowhere')).toBe('Unknown');
  });

  test('parseDetailEvent handles array image in JSON-LD', () => {
    const html = `
      <html>
        <body>
          <script type="application/ld+json">
          {
            "@type": "Event",
            "name": "Array Image Event",
            "image": ["https://test.com/img1.jpg", "https://test.com/img2.jpg"]
          }
          </script>
        </body>
      </html>
    `;
    const result = parseDetailEvent(html, 'http://test.com');
    expect(result.imageUrl).toBe('https://test.com/img1.jpg');
  });

  test('parseDetailEvent decodes html entity macron characters in location name from LD+JSON', () => {
    const html = `
      <html>
        <body>
          <script type="application/ld+json">
          {
            "@type": "Event",
            "name": "Mindful creative colouring",
            "location": {
              "@type": "Place",
              "name": "&#x14C;rewa Library"
            }
          }
          </script>
        </body>
      </html>
    `;
    const result = parseDetailEvent(html, 'http://test.com');
    expect(result.locationText).toBe('Ōrewa Library');
  });

  test('extractListCandidates ignores pagination links and generic navigation', () => {
    const html = `
      <div>
        <a href="/events/?searchDateFrom=2026-08-22&page=2">Events</a>
        <a href="/events/">Events</a>
        <a href="/events/2026/08/real-art-exhibition/">Real Art Exhibition</a>
      </div>
    `;
    const candidates = extractListCandidates(html, 'https://ourauckland.aucklandcouncil.govt.nz');
    expect(candidates).toHaveLength(1);
    expect(candidates[0].detailUrl).toContain('/events/2026/08/real-art-exhibition/');
    expect(candidates[0].title).toBe('Real Art Exhibition');
  });

  test('isBotBlockedOrChallenge detects Cloudflare challenge pages', () => {
    expect(isBotBlockedOrChallenge('<html><head><title>Just a moment...</title></head></html>')).toBe(true);
    expect(isBotBlockedOrChallenge('<html><body><div class="cf-browser-verification"></div></body></html>')).toBe(true);
    expect(isBotBlockedOrChallenge('<html><body><h1>Real Event</h1></body></html>')).toBe(false);
  });

  test('parseDetailEvent drops Cloudflare challenge pages', () => {
    const cfHtml = '<html><head><title>Just a moment...</title></head><body><h1>Just a moment...</h1></body></html>';
    const result = parseDetailEvent(cfHtml, 'https://ourauckland.aucklandcouncil.govt.nz/events/2026/08/test/');
    expect(result.title).toBe('');
    expect(result.startAtIso).toBe('');
  });
});
