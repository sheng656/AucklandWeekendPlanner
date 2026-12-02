import { handleMetricsRequest } from '../lambda/api/metricsHandler';

jest.mock('@aws-sdk/client-ssm', () => {
  return {
    SSMClient: jest.fn().mockImplementation(() => ({
      send: jest.fn().mockResolvedValue({
        Parameter: { Value: 'secret-test-key-123' },
      }),
    })),
    GetParameterCommand: jest.fn(),
  };
});

describe('metricsHandler', () => {
  const mockDocClient = {
    send: jest.fn().mockResolvedValue({
      Items: [
        {
          PK: 'METRIC#LOG',
          SK: 'TIMESTAMP#2026-09-03T10:00:00Z',
          provider: 'GoogleAIStudio',
          model: 'gemini-2.5-flash',
          latencyMs: 1200,
          inputTokens: 500,
          outputTokens: 200,
          fallbackCount: 0,
        },
      ],
    }),
  } as any;

  test('rejects unauthorized requests with 401', async () => {
    const event = {
      headers: {},
    };

    const response = await handleMetricsRequest(event, mockDocClient, 'PlannerData');
    expect(response.statusCode).toBe(401);
    const body = JSON.parse(response.body);
    expect(body.success).toBe(false);
  });

  test('rejects requests with invalid token with 401', async () => {
    const event = {
      headers: {
        authorization: 'Bearer wrong-token',
      },
    };

    const response = await handleMetricsRequest(event, mockDocClient, 'PlannerData');
    expect(response.statusCode).toBe(401);
  });

  test('returns aggregated metrics without raw logs for authorized requests', async () => {
    const event = {
      headers: {
        authorization: 'Bearer secret-test-key-123',
      },
    };

    const response = await handleMetricsRequest(event, mockDocClient, 'PlannerData');
    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    expect(body.success).toBe(true);
    expect(body.summary.totalInvocations).toBe(1);
    expect(body.summary.avgLatencyMs).toBe(1200);
    // Crucially: no raw logs array or IP addresses leaked
    expect(body.logs).toBeUndefined();
    expect(body.rawLogs).toBeUndefined();
  });
});
