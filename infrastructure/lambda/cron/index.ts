import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, PutCommand } from "@aws-sdk/lib-dynamodb";
import { SSMClient, GetParametersByPathCommand } from "@aws-sdk/client-ssm";
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import { loadAllStoredEvents, persistEventWithDedupe, isAppropriateEvent, findMatchingRecord, toAucklandDateKey } from '../shared/dedupe';
import { sleep, fetchWithRetry, computeTwoWeekendRanges, cleanText } from '../shared/utils';
import { mapToMacroRegion } from '../shared/regions';
import { resolveWeekendOccurrences, isSkippedSampleImageUrl } from './eventfindaOccurrences';

const ddbClient = new DynamoDBClient({});
const docClient = DynamoDBDocumentClient.from(ddbClient);
const ssmClient = new SSMClient({});
const s3Client = new S3Client({});



// A utility function to fetch Eventfinda configuration from SSM Parameter Store
async function getEventfindaConfig() {
  const response = await ssmClient.send(new GetParametersByPathCommand({
    Path: process.env.SSM_PATH || '/AucklandPlanner/Config',
    WithDecryption: true,
  }));
  
  const config: Record<string, string> = {};
  response.Parameters?.forEach((p: any) => {
    const key = p.Name?.split('/').pop();
    if (key && p.Value) config[key] = p.Value;
  });
  
  return {
    username: config['EVENTFINDA_USERNAME'] || '',
    password: config['EVENTFINDA_PASSWORD'] || ''
  };
}

export const handler = async (event: any) => {
  console.log("Starting Pre-Warming Cron Job for Eventfinda Data...");
  
  try {
    const dryRun = process.env.INGEST_DRY_RUN === 'true';
    const ssmConfig = await getEventfindaConfig();
    const token = Buffer.from(`${ssmConfig.username}:${ssmConfig.password}`).toString('base64');
    const imageBucketName = process.env.IMAGE_BUCKET_NAME;
    const cloudfrontDomain = process.env.CLOUDFRONT_DOMAIN;
    
    // Dynamic lookup of Auckland Location ID
    let locationId = '2';
    try {
      console.log("Checking Auckland location ID...");
      const locResponse = await fetch(`https://api.eventfinda.co.nz/v2/locations.json?q=auckland&venue=off&fields=location:(id,name)`, {
        headers: { 'Authorization': `Basic ${token}` }
      });
      if (locResponse.ok) {
        const locData: any = await locResponse.json();
        const aucklandLoc = locData.locations?.find((l: any) => l.name === 'Auckland');
        if (aucklandLoc) {
          locationId = aucklandLoc.id.toString();
          console.log(`Found Auckland Location ID: ${locationId}`);
        }
      }
      await sleep(1500); // respect rate limit
    } catch (e) {
      console.error("Failed to fetch location ID, falling back to 2", e);
    }
    
    const eventsToStore = [];
    
    const { thisWeekend, nextWeekend } = computeTwoWeekendRanges();
    const weekendRanges = [
      { start: thisWeekend.saturday, end: thisWeekend.sunday, label: 'this weekend' },
      { start: nextWeekend.saturday, end: nextWeekend.sunday, label: 'next weekend' }
    ];
    const validWeekendDates = new Set([
      thisWeekend.saturday,
      thisWeekend.sunday,
      nextWeekend.saturday,
      nextWeekend.sunday,
    ]);
    
    const fields = 'event:(id,name,description,url,datetime_start,datetime_end,location_summary,is_free,restrictions,admission_prices,images,sessions),image:(transforms),transform:(url,transformation_id),session:(datetime_start,datetime_end,is_cancelled)';
    
    const rawFetchedEntries: Array<{ item: any; range: { start: string; end: string } }> = [];
    const maxRows = 20;

    for (const range of weekendRanges) {
      let currentOffset = 0;
      let hasMore = true;

      console.log(`Starting full fetch for Auckland (Location ID: ${locationId}) for ${range.label} from ${range.start} to ${range.end}`);

      while (hasMore) {
        try {
          console.log(`Fetching ${range.label} offset ${currentOffset}...`);
          const response = await fetch(`https://api.eventfinda.co.nz/v2/events.json?rows=${maxRows}&offset=${currentOffset}&location=${locationId}&start_date=${range.start}&end_date=${range.end}&fields=${fields}&order=popularity`, {
            headers: {
              'Authorization': `Basic ${token}`,
              'User-Agent': 'AucklandWeekendPlanner/1.0'
            }
          });

          if (response.ok) {
            const data: any = await response.json();
            const fetchedEvents = data.events || [];
            
            for (const item of fetchedEvents) {
              rawFetchedEntries.push({ item, range: { start: range.start, end: range.end } });
            }
            console.log(`Successfully fetched ${fetchedEvents.length} events for ${range.label}.`);

            if (fetchedEvents.length < maxRows) {
              hasMore = false;
            } else {
              currentOffset += maxRows;
            }
          } else {
            console.error(`API Error: Status ${response.status} - ${response.statusText}`);
            if (response.status === 429) {
              console.log("Hit rate limit, waiting 5 seconds before retrying...");
              await sleep(5000);
              continue;
            }
            hasMore = false;
          }
        } catch (err) {
          console.error(`Fetch failed at offset ${currentOffset} for ${range.label}:`, err);
          hasMore = false;
        }
        
        await sleep(2000); 
      }
    }
    
    // Expand recurring/multi-day events into weekend-specific occurrences so each weekend day gets a queryable SK
    const seenOccurrenceKeys = new Set<string>();
    const expandedOccurrences: Array<{ item: any; occurrence: { datetimeStart: string; datetimeEnd?: string; occurrenceDate: string } }> = [];
    let filteredOutCount = 0;

    for (const entry of rawFetchedEntries) {
      const { item, range } = entry;
      if (!item?.id) continue;
      if (!isAppropriateEvent(item)) {
        filteredOutCount += 1;
        continue;
      }

      const occurrences = resolveWeekendOccurrences(item, range, validWeekendDates);
      for (const occurrence of occurrences) {
        const key = `${item.id}#${occurrence.occurrenceDate}`;
        if (seenOccurrenceKeys.has(key)) continue;
        seenOccurrenceKeys.add(key);
        expandedOccurrences.push({ item, occurrence });
      }
    }

    console.log(`Fetch complete. Raw entries: ${rawFetchedEntries.length}, expanded weekend occurrences: ${expandedOccurrences.length}, filtered inappropriate: ${filteredOutCount}.`);

    const tableName = process.env.TABLE_NAME;
    if (!tableName) {
      throw new Error('TABLE_NAME is required');
    }
    const existingRecords = await loadAllStoredEvents(docClient, tableName, {
      start: thisWeekend.saturday,
      end: nextWeekend.sunday
    });

    const processedImagesByEventId = new Map<string, { cloudfrontUrl: string; sourceImageUrl: string }>();
    let skippedCachedCount = 0;
    let persistedCount = 0;
    
    for (const { item, occurrence } of expandedOccurrences) {
      const sourceEventId = String(item.id);

      // Match by both source_event_id and weekend occurrence date so multi-day/weekly events cache per day
      const alreadyStored = existingRecords.find(
        (r) =>
          r.source === 'eventfinda' &&
          String(r.source_event_id) === sourceEventId &&
          toAucklandDateKey(r.datetime_start as string | undefined) === occurrence.occurrenceDate
      );

      // Extract the original image URL from the API payload to check if it has changed.
      let originalImageUrl = "";
      if (item.images && item.images.images) {
        const imageList = Array.isArray(item.images.images) ? item.images.images : [item.images.images];
        const firstImage = imageList[0];

        if (firstImage && firstImage.transforms && firstImage.transforms.transforms) {
          const transforms = Array.isArray(firstImage.transforms.transforms) 
            ? firstImage.transforms.transforms 
            : [firstImage.transforms.transforms];

          const targetTransform = transforms.find((t: any) => t && (t.transformation_id === 7 || t.transformation_id === 27)) 
                                  || transforms[0];
          
          originalImageUrl = targetTransform?.url || "";
        }
      }

      if (isSkippedSampleImageUrl(originalImageUrl)) {
        console.log(`Skipping Eventfinda global sample image for event ${item.id}: ${originalImageUrl}`);
        originalImageUrl = "";
      }

      if (alreadyStored && (!originalImageUrl || alreadyStored.source_image_url === originalImageUrl)) {
        if (alreadyStored.image_url) {
          processedImagesByEventId.set(sourceEventId, {
            cloudfrontUrl: String(alreadyStored.image_url),
            sourceImageUrl: String(alreadyStored.source_image_url || originalImageUrl || ''),
          });
        }
        skippedCachedCount += 1;
        console.log(`Event ${item.id} (${item.name}) on ${occurrence.occurrenceDate} already in database cache. Skipping.`);
        continue;
      }

      const mappedRegion = mapToMacroRegion(item.location_summary || "");
      
      // Look up cross-source duplicates if exact ID/date wasn't found in cache
      const existingMatch = alreadyStored || findMatchingRecord(existingRecords, {
        source: 'eventfinda',
        sourceEventId,
        name: item.name,
        datetimeStart: occurrence.datetimeStart,
        mappedRegion,
        url: item.url,
        description: item.description,
      });

      const cachedInRun = processedImagesByEventId.get(sourceEventId);
      let cloudfrontUrl = cachedInRun?.cloudfrontUrl || existingMatch?.image_url || '';

      // Download/upload image only once per event ID when missing or updated
      if (
        originalImageUrl &&
        (!cloudfrontUrl || (cachedInRun ? cachedInRun.sourceImageUrl !== originalImageUrl : existingMatch?.source_image_url !== originalImageUrl))
      ) {
        try {
            console.log(`Processing image for event ${item.id}: Downloading from ${originalImageUrl}`);
            if (!dryRun) {
              const controller = new AbortController();
              const timeoutId = setTimeout(() => controller.abort(), 15000); // 15s timeout covering both headers and body
              let buffer: Buffer | null = null;

              try {
                const imgResponse = await fetchWithRetry(originalImageUrl, {
                  headers: { 'User-Agent': 'Mozilla/5.0 (AucklandWeekendPlanner/1.0)' },
                  signal: controller.signal
                });

                if (imgResponse.ok) {
                  let arrayBuffer: ArrayBuffer | null = await imgResponse.arrayBuffer();
                  buffer = Buffer.from(arrayBuffer);
                  arrayBuffer = null;
                } else {
                  console.error(`Download failed for ${item.id}: ${imgResponse.status}`);
                }
              } finally {
                clearTimeout(timeoutId);
              }

              if (buffer) {
                const objectKey = `events/${item.id}.jpg`;
                await s3Client.send(new PutObjectCommand({
                  Bucket: imageBucketName,
                  Key: objectKey,
                  Body: buffer,
                  ContentType: 'image/jpeg',
                }));

                cloudfrontUrl = `https://${cloudfrontDomain}/${objectKey}`;
                processedImagesByEventId.set(sourceEventId, {
                  cloudfrontUrl,
                  sourceImageUrl: originalImageUrl,
                });
                buffer = null;
              }

              await sleep(1500);
            }
          } catch (err: any) {
            if (err.name === 'AbortError') {
              console.error(`Image download timed out for event ${item.id}`);
            } else {
              console.error(`Error processing image for ${item.id}:`, err);
            }
          }
        } else if (cloudfrontUrl && !cachedInRun) {
          processedImagesByEventId.set(sourceEventId, {
            cloudfrontUrl: String(cloudfrontUrl),
            sourceImageUrl: originalImageUrl,
          });
        }

      // Handle cost_text intelligently
      let costText = item.is_free ? 'Free' : 'Paid';
      let priceDetail = '';
      
      if (!item.is_free && item.admission_prices && item.admission_prices.admission_prices) {
        const prices = Array.isArray(item.admission_prices.admission_prices) 
          ? item.admission_prices.admission_prices 
          : [item.admission_prices.admission_prices];
          
        if (prices.length > 0) {
          const p = prices[0];
          if (p.price === 0) {
            priceDetail = 'Free';
          } else if (p.price && p.name) {
            priceDetail = `${p.name}: $${p.price}`;
          } else if (p.price) {
            priceDetail = `$${p.price}`;
          }
        }
      }

      if (priceDetail) {
        costText = priceDetail;
      }

      // Append restrictions (like RP18, All Ages) as supplementary info if present
      if (typeof item.restrictions === 'string' && item.restrictions !== costText) {
        costText = `${costText} (${item.restrictions})`;
      }

      await persistEventWithDedupe(docClient, tableName || '', existingRecords, {
        source: 'eventfinda',
        sourceEventId: String(item.id),
        name: cleanText(item.name),
        description: cleanText(item.description, 200),
        url: item.url,
        datetimeStart: occurrence.datetimeStart,
        datetimeEnd: occurrence.datetimeEnd,
        locationSummary: cleanText(item.location_summary || 'Unknown Location'),
        mappedRegion,
        isFree: item.is_free,
        imageUrl: cloudfrontUrl || undefined,
        sourceImageUrl: originalImageUrl || undefined,
        costText: cleanText(costText),
        scrapedAt: new Date().toISOString(),
      }, { dryRun });
      persistedCount += 1;
    }
    
    console.log("Completed Cron job pre-warm successfully.", {
      rawFetched: rawFetchedEntries.length,
      expandedOccurrences: expandedOccurrences.length,
      skippedCached: skippedCachedCount,
      persisted: persistedCount,
    });
    return { statusCode: 200, body: 'Pre-warming succeeded.' };
  } catch (error) {
    console.error("Cron Error", error);
    throw error;
  }
};