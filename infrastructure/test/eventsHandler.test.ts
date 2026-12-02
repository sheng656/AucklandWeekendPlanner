import { handleEventsRequest } from '../lambda/api/eventsHandler';

describe('eventsHandler', () => {
  test('rejects malformed date formats with 400', async () => {
    const mockDocClient = { send: jest.fn() } as any;
    const event = {
      queryStringParameters: {
        startDate: '2026-9-3',
        endDate: '2026-09-04',
      },
    };

    const response = await handleEventsRequest(event, mockDocClient, 'PlannerData');
    expect(response.statusCode).toBe(400);
    const body = JSON.parse(response.body);
    expect(body.error).toContain('Invalid date format');
  });

  test('rejects date ranges exceeding 31 days with 400', async () => {
    const mockDocClient = { send: jest.fn() } as any;
    const event = {
      queryStringParameters: {
        startDate: '2026-09-01',
        endDate: '2026-10-15',
      },
    };

    const response = await handleEventsRequest(event, mockDocClient, 'PlannerData');
    expect(response.statusCode).toBe(400);
    const body = JSON.parse(response.body);
    expect(body.error).toContain('Date range must be between 0 and 31 days');
  });

  test('queries DynamoDB with limit and returns nextToken when LastEvaluatedKey is present', async () => {
    const mockDocClient = {
      send: jest.fn().mockResolvedValue({
        Items: [
          {
            PK: 'REGION#AUCKLAND',
            SK: 'EVENT#2026-09-05#12345',
            name: 'Auckland Live Concert',
            location_summary: 'Aotea Square',
            is_free: true,
          },
        ],
        LastEvaluatedKey: { PK: 'REGION#AUCKLAND', SK: 'EVENT#2026-09-05#12345' },
      }),
    } as any;

    const event = {
      queryStringParameters: {
        startDate: '2026-09-05',
        endDate: '2026-09-06',
        limit: '10',
      },
    };

    const response = await handleEventsRequest(event, mockDocClient, 'PlannerData');
    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    expect(body.success).toBe(true);
    expect(body.events).toHaveLength(1);
    expect(body.events[0].id).toBe('12345');
    expect(body.meta.hasMore).toBe(true);
    expect(typeof body.meta.nextToken).toBe('string');
  });

  test('returns safe error envelope without internal message on database failure', async () => {
    const mockDocClient = {
      send: jest.fn().mockRejectedValue(new Error('Internal DynamoDB Connection Timeout')),
    } as any;

    const event = { queryStringParameters: {} };
    const response = await handleEventsRequest(event, mockDocClient, 'PlannerData');
    expect(response.statusCode).toBe(500);
    const body = JSON.parse(response.body);
    expect(body.success).toBe(false);
    expect(body.error).toBe('Unable to fetch events');
    expect(body.message).toBeUndefined();
  });
});
