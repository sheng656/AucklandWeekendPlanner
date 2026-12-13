import { DynamoDBDocumentClient, QueryCommand } from "@aws-sdk/lib-dynamodb";
import { computeTwoWeekendRanges } from '../shared/utils';

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const MAX_DATE_RANGE_DAYS = 31;
const DEFAULT_LIMIT = 100;
const MAX_LIMIT = 200;

/**
 * GET /api/v2/events
 *
 * Returns raw event data for upcoming weekends without invoking the LLM.
 * Supports bounded pagination via limit and nextToken (LastEvaluatedKey).
 * Does NOT count against rate limits.
 */
export async function handleEventsRequest(
  event: any,
  docClient: DynamoDBDocumentClient,
  tableName: string
) {
  try {
    const queryParams = event.queryStringParameters || {};
    
    let startDate: string;
    let endDate: string;

    if (queryParams.startDate || queryParams.endDate) {
      if (!queryParams.startDate || !queryParams.endDate) {
        return {
          statusCode: 400,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ success: false, error: 'Both startDate and endDate must be provided.' }),
        };
      }

      if (!DATE_REGEX.test(queryParams.startDate) || !DATE_REGEX.test(queryParams.endDate)) {
        return {
          statusCode: 400,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ success: false, error: 'Invalid date format. Expected YYYY-MM-DD.' }),
        };
      }

      startDate = queryParams.startDate;
      endDate = queryParams.endDate;

      const start = new Date(startDate);
      const end = new Date(endDate);
      const diffDays = Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));

      if (diffDays < 0 || diffDays > MAX_DATE_RANGE_DAYS) {
        return {
          statusCode: 400,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ success: false, error: `Date range must be between 0 and ${MAX_DATE_RANGE_DAYS} days.` }),
        };
      }
    } else {
      // Default: cover both upcoming weekends plus any adjacent NZ public holidays
      const rangeInfo = computeTwoWeekendRanges();
      startDate = rangeInfo.start;
      endDate = rangeInfo.end;
    }

    // Limit and pagination
    let limit = DEFAULT_LIMIT;
    if (queryParams.limit) {
      const parsed = parseInt(queryParams.limit, 10);
      if (!isNaN(parsed) && parsed > 0) {
        limit = Math.min(parsed, MAX_LIMIT);
      }
    }

    let exclusiveStartKey: Record<string, any> | undefined = undefined;
    if (queryParams.nextToken) {
      try {
        const decoded = Buffer.from(queryParams.nextToken, 'base64').toString('utf-8');
        exclusiveStartKey = JSON.parse(decoded);
      } catch {
        return {
          statusCode: 400,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ success: false, error: 'Invalid nextToken pagination token.' }),
        };
      }
    }

    console.log(`[eventsHandler] Fetching events from ${startDate} to ${endDate}, limit: ${limit}`);

    // Query DynamoDB for events in date range
    const query = new QueryCommand({
      TableName: tableName,
      KeyConditionExpression: "PK = :pk AND SK BETWEEN :start AND :end",
      ExpressionAttributeValues: {
        ":pk": "REGION#AUCKLAND",
        ":start": `EVENT#${startDate}`,
        ":end": `EVENT#${endDate}\uffff`
      },
      Limit: limit,
      ExclusiveStartKey: exclusiveStartKey,
    });

    const eventsData = await docClient.send(query);
    const rawEvents = eventsData.Items || [];

    // Map DynamoDB records to frontend EventData shape
    const events = rawEvents.map((e: any) => ({
      id: e.SK ? e.SK.split('#')[2] : null,
      name: e.name || '',
      description: e.description || '',
      url: e.url || '',
      datetime_start: e.datetime_start || '',
      datetime_end: e.datetime_end || '',
      location_summary: e.location_summary || '',
      is_free: Boolean(e.is_free),
      image_url: e.image_url || e.source_image_url || '',
      source_image_url: e.source_image_url || '',
      source: e.source || (e.seenInSources && e.seenInSources[0]) || 'eventfinda',
      mapped_region: e.mapped_region || 'Unknown',
    }));

    const validEvents = events.filter((e: any) => e.id);

    let nextToken: string | undefined = undefined;
    if (eventsData.LastEvaluatedKey) {
      nextToken = Buffer.from(JSON.stringify(eventsData.LastEvaluatedKey)).toString('base64');
    }

    return {
      statusCode: 200,
      headers: {
        'Content-Type': 'application/json',
        // 10-minute browser cache to reduce DynamoDB reads on rapid refreshes
        'Cache-Control': 'public, max-age=600',
      },
      body: JSON.stringify({
        success: true,
        events: validEvents,
        meta: {
          count: validEvents.length,
          startDate,
          endDate,
          hasMore: Boolean(eventsData.LastEvaluatedKey),
          nextToken,
        }
      })
    };

  } catch (error: any) {
    console.error('[eventsHandler] Error fetching events:', error);
    return {
      statusCode: 500,
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        success: false,
        error: 'Unable to fetch events',
      })
    };
  }
}
