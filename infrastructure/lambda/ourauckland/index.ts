import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import { chromium as playwright, Browser } from 'playwright-core';
import {
  buildSurfaceFormBody,
  deriveSourceEventId,
  estimateIsFree,
  evaluateWeekendFromDateText,
  extractListCandidates,
  isAppropriateEvent,
  isBotBlockedOrChallenge,
  mapToMacroRegion,
  parseDetailEvent,
} from './scraper';
import { loadAllStoredEvents, persistEventWithDedupe } from '../shared/dedupe';
import { sleep, fetchWithRetry, computeTwoWeekendRanges } from '../shared/utils';
import { getHolidayName } from '../shared/holidays';

const ddbClient = new DynamoDBClient({});
const docClient = DynamoDBDocumentClient.from(ddbClient);
const s3Client = new S3Client({});

async function uploadImageToS3(imageUrl: string, sourceEventId: string): Promise<string> {
  const bucket = process.env.IMAGE_BUCKET_NAME;
  const cloudfrontDomain = process.env.CLOUDFRONT_DOMAIN;
  if (!bucket || !cloudfrontDomain) return '';

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 15000); // 15s timeout

  try {
    const imgResponse = await fetchWithRetry(
      imageUrl,
      { 
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
          // Referer is required to bypass hotlink protection on ourauckland.aucklandcouncil.govt.nz
          'Referer': 'https://ourauckland.aucklandcouncil.govt.nz',
        },
        signal: controller.signal
      },
      2,
    );

    if (!imgResponse.ok) {
      console.warn(`Image fetch returned ${imgResponse.status} for event ${sourceEventId}, skipping upload.`);
      return '';
    }

    let arrayBuffer: any = await imgResponse.arrayBuffer();
    let buffer: any = Buffer.from(arrayBuffer);
    const objectKey = `events/ourauckland-${sourceEventId}.jpg`;

    await s3Client.send(new PutObjectCommand({
      Bucket: bucket,
      Key: objectKey,
      Body: buffer,
      ContentType: imgResponse.headers.get('content-type') || 'image/jpeg',
    }));

    (buffer as any) = null;
    (arrayBuffer as any) = null;

    return `https://${cloudfrontDomain}/${objectKey}`;
  } catch (err: any) {
    if (err.name === 'AbortError') {
      console.error(`Image upload timed out for event ${sourceEventId}`);
    } else {
      console.error('Image upload failed for event', sourceEventId, err);
    }
    return '';
  } finally {
    clearTimeout(timeoutId);
  }
}

export const handler = async (): Promise<{ statusCode: number; body: string }> => {
  const dryRun = process.env.INGEST_DRY_RUN === 'true';
  const listDelayMs = Number(process.env.OURAUCKLAND_LIST_DELAY_MS || '500');
  const detailDelayMs = Number(process.env.OURAUCKLAND_DETAIL_DELAY_MS || '800');
  const maxPages = Number(process.env.OURAUCKLAND_MAX_PAGES || '12');
  const maxDetails = Number(process.env.OURAUCKLAND_MAX_DETAILS_PER_RUN || '300');
  const tableName = process.env.TABLE_NAME;

  if (!tableName) {
    throw new Error('TABLE_NAME is required');
  }

  const { ranges, dates, start, end } = computeTwoWeekendRanges();
  const validDates = new Set(dates);
  console.log(`OurAuckland Playwright ingest started for range ${start} to ${end}`);

  const allCandidates: (ReturnType<typeof extractListCandidates>[number] & { fallbackStartDate: string })[] = [];
  const pageFingerprints = new Set<string>();
  const existingRecords = await loadAllStoredEvents(docClient, tableName, {
    start,
    end,
  });

  const isLocal = Boolean(!process.env.AWS_EXECUTION_ENV && !process.env.AWS_LAMBDA_FUNCTION_NAME);
  let browser: Browser | null = null;

  try {
    console.log("Launching headless Chromium via Playwright...");
    let chromiumArgs = ['--disable-blink-features=AutomationControlled', '--no-sandbox', '--disable-setuid-sandbox'];
    let execPath: string | undefined = undefined;

    if (!isLocal) {
      const chromiumModule = await import('@sparticuz/chromium');
      const chromium = chromiumModule.default || chromiumModule;
      chromiumArgs = [...chromium.args, '--disable-blink-features=AutomationControlled', '--no-sandbox', '--disable-setuid-sandbox'];
      execPath = await chromium.executablePath();
    }

    browser = await playwright.launch({
      args: chromiumArgs,
      executablePath: execPath,
      headless: true,
    });

    const context = await browser.newContext({
      viewport: { width: 1920, height: 1080 },
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
      locale: 'en-NZ',
      timezoneId: 'Pacific/Auckland'
    });

    const page = await context.newPage();
    console.log("Navigating to OurAuckland events root to establish session & pass Cloudflare challenge...");
    await page.goto('https://ourauckland.aucklandcouncil.govt.nz/events/', {
      waitUntil: 'domcontentloaded',
      timeout: 30000,
    });
    // Give Turnstile / challenge scripts a few seconds to finish and set cookies
    await page.waitForTimeout(3500);

    for (const range of ranges) {
      console.log(`Paginating for ${range.label} (${range.start} to ${range.end})...`);
      for (let p = 1; p <= maxPages; p += 1) {
        let html = '';
        try {
          html = await page.evaluate(async ({ pageNum, startDate, endDate }) => {
            const body = new URLSearchParams();
            body.set('Page', String(pageNum));
            body.set('SearchArea', '');
            body.set('SearchQuickDate', '');
            body.set('SearchArg', '');
            body.set('SearchCategory', '');
            body.set('SearchDateFrom', startDate);
            body.set('SearchDateTo', endDate);
            body.set('SearchCost', '');

            const res = await fetch('/umbraco/surface/EventSurface/GetSearchResults', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
                'X-Requested-With': 'XMLHttpRequest',
                'Accept': 'text/html, */*; q=0.01'
              },
              body
            });
            return await res.text();
          }, { pageNum: p, startDate: range.start, endDate: range.end });
        } catch (err) {
          console.error(`Surface search fetch failed on page ${p} for ${range.label}:`, err);
          break;
        }

        const listCandidates = extractListCandidates(html, 'https://ourauckland.aucklandcouncil.govt.nz');
        const fingerprint = listCandidates.map((c) => c.detailUrl).slice(0, 20).join('|');

        if (!listCandidates.length) {
          console.log(`No list candidates found on page ${p} for ${range.label}. Stop pagination.`);
          break;
        }
        if (fingerprint && pageFingerprints.has(fingerprint)) {
          console.log(`Duplicate page fingerprint on page ${p} for ${range.label}. Stop pagination.`);
          break;
        }

        pageFingerprints.add(fingerprint);
        allCandidates.push(...listCandidates.map((c) => ({ ...c, fallbackStartDate: range.start })));
        console.log(`Page ${p} (${range.label}): extracted ${listCandidates.length} candidates`);

        // Jitter delay between list pages
        await sleep(listDelayMs + Math.floor(Math.random() * 400));
      }
    }

    // Deduplicate candidates by detailUrl
    const dedupCandidates = Array.from(new Map(allCandidates.map((c) => [c.detailUrl, c])).values()).slice(0, maxDetails);
    console.log(`Proceeding with ${dedupCandidates.length} unique detail pages`);

    let stored = 0;
    let skippedNotWeekend = 0;
    let skippedAdult = 0;
    let skippedInvalid = 0;

    for (const candidate of dedupCandidates) {
      const sourceEventId = deriveSourceEventId(candidate.detailUrl);
      const warnings: string[] = [];

      try {
        // Check if exact ID is already in DB with valid data
        const alreadyStored = existingRecords.find(
          (r) => r.source === 'ourauckland-surface' && String(r.source_event_id) === sourceEventId && r.name && r.name !== 'Events'
        );

        const isAlreadyStoredComplete = Boolean(
          alreadyStored &&
          alreadyStored.name &&
          alreadyStored.name !== 'Events' &&
          alreadyStored.image_url &&
          alreadyStored.location_summary &&
          alreadyStored.location_summary !== 'Unknown Location' &&
          !alreadyStored.location_summary.includes('Show map') &&
          alreadyStored.mapped_region &&
          alreadyStored.mapped_region !== 'Unknown' &&
          alreadyStored.datetime_start &&
          !alreadyStored.datetime_start.endsWith('T00:00:00.000Z')
        );

        let detailHtml = '';
        if (!isAlreadyStoredComplete) {
          try {
            detailHtml = await page.evaluate(async (url) => {
              try {
                const res = await fetch(url, {
                  headers: {
                    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
                  }
                });
                return await res.text();
              } catch {
                return '';
              }
            }, candidate.detailUrl);
          } catch {
            detailHtml = '';
          }

          if (!detailHtml || isBotBlockedOrChallenge(detailHtml)) {
            try {
              await page.goto(candidate.detailUrl, { waitUntil: 'domcontentloaded', timeout: 15000 });
              detailHtml = await page.content();
            } catch (navErr) {
              console.warn(`Navigation fallback failed for ${candidate.detailUrl}:`, navErr);
            }
          }
        }

        const parsed = isAlreadyStoredComplete && alreadyStored
          ? {
              title: alreadyStored.name || candidate.title,
              description: alreadyStored.description,
              dateText: undefined,
              locationText: alreadyStored.location_summary,
              wardTag: undefined,
              costText: alreadyStored.cost_text || undefined,
              imageUrl: alreadyStored.image_url || undefined,
              startAtIso: alreadyStored.datetime_start,
              endAtIso: alreadyStored.datetime_end || undefined,
            }
          : parseDetailEvent(detailHtml, candidate.detailUrl, candidate.fallbackStartDate);

        const title = parsed.title || candidate.title;
        const description = parsed.description;

        if (!title || title.toLowerCase() === 'events' || title.toLowerCase().includes('just a moment')) {
          skippedInvalid += 1;
          continue;
        }

        if (!isAppropriateEvent({ title, description })) {
          skippedAdult += 1;
          continue;
        }

        const eventStart = parsed.startAtIso || `${candidate.fallbackStartDate}T00:00:00+12:00`;
        const eventDateKey = eventStart.slice(0, 10);
        // Preserve Friday/Monday holiday events that weekday-only regex would otherwise skip
        const isTargetHoliday = validDates.has(eventDateKey) && Boolean(getHolidayName(eventDateKey));
        const weekendHint = evaluateWeekendFromDateText(parsed.dateText || candidate.dateSnippet);
        if (weekendHint === false && !isTargetHoliday) {
          skippedNotWeekend += 1;
          continue;
        }
        if (weekendHint === undefined) {
          warnings.push('weekend_unconfirmed_from_text');
        }
        const locationSummary = parsed.locationText || 'Auckland';
        const mappedRegion = mapToMacroRegion(locationSummary, parsed.wardTag);
        const isFree = estimateIsFree(parsed.costText);

        const imageUrlCandidate = parsed.imageUrl || candidate.imageUrl || '';
        const cloudfrontUrl = !dryRun && imageUrlCandidate && !alreadyStored?.image_url
          ? await uploadImageToS3(imageUrlCandidate, sourceEventId)
          : (alreadyStored?.image_url || '');

        if (dryRun) {
          console.log(`DRY_RUN would persist OurAuckland event ${sourceEventId}: ${title}`);
        }

        await persistEventWithDedupe(docClient, tableName, existingRecords, {
          source: 'ourauckland-surface',
          sourceEventId,
          name: title,
          description,
          url: candidate.detailUrl,
          datetimeStart: eventStart,
          datetimeEnd: parsed.endAtIso || null,
          locationSummary,
          mappedRegion,
          isFree,
          imageUrl: cloudfrontUrl || undefined,
          sourceImageUrl: imageUrlCandidate || undefined,
          costText: parsed.costText,
          parseWarnings: warnings,
          scrapedAt: new Date().toISOString(),
        }, { dryRun });

        stored += 1;
      } catch (err) {
        console.error(`Detail fetch/parse failed for ${candidate.detailUrl}`, err);
      }

      // Jitter delay between detail requests
      await sleep(detailDelayMs + Math.floor(Math.random() * 500));
    }

    const summary = {
      startDate: start,
      endDate: end,
      discoveredCandidates: allCandidates.length,
      processedDetails: dedupCandidates.length,
      stored,
      skippedNotWeekend,
      skippedAdult,
      skippedInvalid,
    };

    console.log('OurAuckland Playwright ingest finished successfully', summary);
    return {
      statusCode: 200,
      body: JSON.stringify(summary),
    };
  } finally {
    if (browser) {
      console.log("Closing Playwright browser...");
      await browser.close().catch(() => {});
    }
  }
};
