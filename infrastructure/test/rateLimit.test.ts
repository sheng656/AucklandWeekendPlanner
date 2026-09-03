import { GetCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { checkRateLimit, getAucklandRateLimitWindow, hashIP } from '../lambda/shared/rateLimit';

describe('rate limiting', () => {
  const originalSalt = process.env.IP_HASH_SALT;

  beforeEach(() => {
    process.env.IP_HASH_SALT = 'test-salt';
  });

  afterAll(() => {
    process.env.IP_HASH_SALT = originalSalt;
  });

  test('uses Auckland calendar dates and next local midnight', () => {
    const window = getAucklandRateLimitWindow(new Date('2026-09-02T12:30:00.000Z'));

    expect(window.date).toBe('2026-09-03');
    expect(new Date(window.resetAt * 1000).toISOString()).toBe('2026-09-03T12:00:00.000Z');
  });

  test('increments through one conditional update without storing a raw IP address', async () => {
    const send = jest.fn().mockResolvedValue({ Attributes: { count: 1 } });
    const docClient = { send } as any;

    const result = await checkRateLimit(docClient, 'PlannerData', '203.0.113.5', new Date('2026-09-02T12:30:00.000Z'));

    expect(result).toMatchObject({ allowed: true, currentCount: 1, limit: 40 });
    expect(send).toHaveBeenCalledTimes(1);
    const command = send.mock.calls[0][0] as UpdateCommand;
    expect(command).toBeInstanceOf(UpdateCommand);
    expect(command.input.ConditionExpression).toContain('#count < :limit');
    expect(command.input.Key?.PK).toBe(`LIMIT#IP#${hashIP('203.0.113.5')}`);
    expect(command.input.Key?.PK).not.toContain('203.0.113.5');
  });

  test('rejects requests when DynamoDB atomically reports the limit is exhausted', async () => {
    const conditionalFailure = Object.assign(new Error('limit reached'), { name: 'ConditionalCheckFailedException' });
    const send = jest
      .fn()
      .mockRejectedValueOnce(conditionalFailure)
      .mockResolvedValueOnce({ Item: { count: 40 } });
    const docClient = { send } as any;

    const result = await checkRateLimit(docClient, 'PlannerData', '203.0.113.5', new Date('2026-09-02T12:30:00.000Z'));

    expect(result.allowed).toBe(false);
    expect(result.currentCount).toBe(40);
    expect(send.mock.calls[1][0]).toBeInstanceOf(GetCommand);
  });
});