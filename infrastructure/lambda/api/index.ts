import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
import { handleAgentRequest } from './agentHandler';
import { handlePlanRequest } from './planHandler';
import { handleMetricsRequest } from './metricsHandler';
import { handleEventsRequest } from './eventsHandler';

// Reuse DynamoDB clients at module scope across warm Lambda invocations.
const ddbClient = new DynamoDBClient({});
const docClient = DynamoDBDocumentClient.from(ddbClient);

export const handler = async (event: any) => {
  console.log("Handler invoked with event:", JSON.stringify(event));

  const tableName = process.env.TABLE_NAME!;
  const path = event.rawPath || event.requestContext?.http?.path || '';
  console.log(`Request path: ${path}`);

  // Route: GET /api/v2/events - Lightweight event list for the homepage browser (no LLM, no rate limit)
  if (path === '/api/v2/events') {
    return handleEventsRequest(event, docClient, tableName);
  }

  // Route: /api/v2/agent - Conversational AI Assistant
  if (path === '/api/v2/agent') {
    return handleAgentRequest(event, docClient, tableName);
  }

  // Route: /api/v2/metrics - Protected Analytics Dashboard
  if (path === '/api/v2/metrics') {
    return handleMetricsRequest(event, docClient, tableName);
  }

  // Route: /api/v2/plan - Weekend Planning
  return handlePlanRequest(event, docClient, tableName);
};
