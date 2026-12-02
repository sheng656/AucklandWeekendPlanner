/**
 * Agent Handler - Conversational AI Assistant for Auckland Weekend Planner
 * Handles chat interactions with multi-LLM fallback, rate limiting, and input/command validation
 */

import { DynamoDBDocumentClient, QueryCommand } from "@aws-sdk/lib-dynamodb";
import { SSMClient, GetParameterCommand } from "@aws-sdk/client-ssm";
import { LLMFallbackChain, LLMInvokeOptions } from '../shared/llm';
import { 
  checkRateLimit, 
  generateCacheKey, 
  getCachedData, 
  setCachedData, 
  logMetric, 
  hashIP 
} from '../shared/rateLimit';

// In-memory cache for SSM parameters (survives across warm Lambda invocations)
let cachedGeminiApiKey: string | undefined = undefined;

const MAX_BODY_SIZE_BYTES = 100_000;
const MAX_USER_MESSAGE_LENGTH = 2000;
const MAX_CHAT_HISTORY_ITEMS = 20;

/**
 * Load Gemini API key from SSM Parameter Store with in-memory caching
 */
async function getGeminiApiKey(): Promise<string | undefined> {
  if (cachedGeminiApiKey) {
    return cachedGeminiApiKey;
  }

  try {
    const ssmClient = new SSMClient({ region: process.env.AWS_REGION || 'ap-southeast-2' });
    const command = new GetParameterCommand({
      Name: '/AucklandPlanner/Config/GEMINI_API_KEY',
      WithDecryption: true
    });

    const response = await ssmClient.send(command);
    cachedGeminiApiKey = response.Parameter?.Value;
    return cachedGeminiApiKey;
  } catch (error) {
    console.error('[SSM] Error loading Gemini API key:', error);
    return undefined;
  }
}

/**
 * Validate LLM commands against fetched events allowlist and itinerary bounds
 */
export function validateAgentCommands(
  rawCommands: any[],
  currentItinerary: any,
  availableEvents: any[]
): any[] {
  if (!Array.isArray(rawCommands)) return [];

  // Build a set of allowable event IDs from fetched database records
  const availableEventIds = new Set<string>();
  for (const e of availableEvents) {
    const id = e.SK ? e.SK.split('#')[2] : e.id;
    if (id) availableEventIds.add(String(id));
  }

  const validated: any[] = [];
  const days = Array.isArray(currentItinerary?.days)
    ? currentItinerary.days
    : Array.isArray(currentItinerary)
    ? currentItinerary
    : null;

  for (const cmd of rawCommands) {
    if (!cmd || typeof cmd !== 'object') continue;
    const { type, dayIdx, slotIdx, actIdx, eventId } = cmd;

    if (!['ADD', 'REMOVE', 'SWAP'].includes(type)) {
      console.warn(`[Agent] Dropping command with invalid type: ${type}`);
      continue;
    }

    // Verify day, slot, and activity indices when an itinerary is present
    if (days && days.length > 0) {
      if (typeof dayIdx !== 'number' || dayIdx < 0 || dayIdx >= days.length) {
        console.warn(`[Agent] Dropping command with out-of-bounds dayIdx: ${dayIdx}`);
        continue;
      }
      const day = days[dayIdx];
      if (day && Array.isArray(day.timeSlots)) {
        if (typeof slotIdx !== 'number' || slotIdx < 0 || slotIdx >= day.timeSlots.length) {
          console.warn(`[Agent] Dropping command with out-of-bounds slotIdx: ${slotIdx}`);
          continue;
        }
      }
    }

    if (typeof actIdx !== 'number' || actIdx < 0) {
      console.warn(`[Agent] Dropping command with invalid actIdx: ${actIdx}`);
      continue;
    }

    // For ADD and SWAP, the event ID MUST exist in the available events allowlist
    if (type === 'ADD' || type === 'SWAP') {
      if (!eventId || !availableEventIds.has(String(eventId))) {
        console.warn(`[Agent] Dropping command with unverified eventId: ${eventId}`);
        continue;
      }
    }

    validated.push({
      type,
      dayIdx,
      slotIdx,
      actIdx,
      ...(eventId ? { eventId: String(eventId) } : {})
    });
  }

  return validated;
}

/**
 * Handle agent chat requests
 */
export async function handleAgentRequest(
  event: any,
  docClient: DynamoDBDocumentClient,
  tableName: string
): Promise<any> {
  console.log('[Agent] Processing agent request');

  try {
    // 1. Request body size check
    const rawBody = event.body || '{}';
    if (rawBody.length > MAX_BODY_SIZE_BYTES) {
      return {
        statusCode: 413,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ success: false, error: 'Payload too large' })
      };
    }

    // 2. Extract IP address for rate limiting
    const ipAddress = event.requestContext?.http?.sourceIp || 'unknown';

    // 3. Check rate limit (40 requests/IP/day)
    const rateLimitResult = await checkRateLimit(docClient, tableName, ipAddress);
    
    if (!rateLimitResult.allowed) {
      console.warn(`[Agent] Rate limit exceeded for IP: ${ipAddress}`);
      const retryAfterSeconds = Math.max(1, rateLimitResult.resetAt - Math.floor(Date.now() / 1000));
      return {
        statusCode: 429,
        headers: {
          'Content-Type': 'application/json',
          'Retry-After': String(retryAfterSeconds),
          'X-RateLimit-Limit': String(rateLimitResult.limit),
          'X-RateLimit-Remaining': '0',
          'X-RateLimit-Reset': String(rateLimitResult.resetAt)
        },
        body: JSON.stringify({
          success: false,
          error: 'Rate limit exceeded',
          message: `You have exceeded the daily limit of ${rateLimitResult.limit} requests. Please try again tomorrow.`,
          resetAt: rateLimitResult.resetAt
        })
      };
    }

    // 4. Parse & validate request body
    let body: any;
    try {
      body = JSON.parse(rawBody);
    } catch {
      return {
        statusCode: 400,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ success: false, error: 'Invalid JSON body' })
      };
    }

    const { 
      userMessage, 
      currentItinerary, 
      selectedDates, 
      region, 
      audience, 
      budget,
      chatHistory
    } = body;

    if (!userMessage || typeof userMessage !== 'string' || userMessage.trim().length === 0) {
      return {
        statusCode: 400,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ success: false, error: 'userMessage is required' })
      };
    }

    if (userMessage.length > MAX_USER_MESSAGE_LENGTH) {
      return {
        statusCode: 400,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ success: false, error: `userMessage exceeds maximum length of ${MAX_USER_MESSAGE_LENGTH} characters` })
      };
    }

    if (chatHistory && (!Array.isArray(chatHistory) || chatHistory.length > MAX_CHAT_HISTORY_ITEMS)) {
      return {
        statusCode: 400,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ success: false, error: `chatHistory must be an array with at most ${MAX_CHAT_HISTORY_ITEMS} items` })
      };
    }

    const trimmedUserMessage = userMessage.trim();

    // 5. Generate cache key
    const cacheKey = generateCacheKey({
      userMessage: trimmedUserMessage,
      currentItinerary,
      selectedDates,
      region,
      audience,
      budget,
      chatHistory
    });

    // 6. Check cache
    const cachedResponse = await getCachedData(docClient, tableName, cacheKey);
    if (cachedResponse) {
      console.log('[Agent] Returning cached response');
      return {
        statusCode: 200,
        headers: { 
          'Content-Type': 'application/json', 
          'X-Cache': 'HIT'
        },
        body: cachedResponse
      };
    }

    // 7. Fetch available events from DynamoDB
    const events = await fetchAvailableEvents(docClient, tableName, selectedDates);

    // 8. Build context for LLM
    const systemInstruction = buildSystemInstruction(audience, budget, region);
    const prompt = buildAgentPrompt(trimmedUserMessage, currentItinerary, events, selectedDates, chatHistory);

    // 9. Initialize LLM with fallback chain
    const geminiApiKey = await getGeminiApiKey();
    const llm = new LLMFallbackChain(geminiApiKey);

    const llmOptions: LLMInvokeOptions = {
      prompt,
      systemInstruction,
      maxTokens: 2000,
      temperature: 0.7,
      responseFormat: 'json'
    };

    const llmResponse = await llm.invoke(llmOptions);

    // 10. Log metrics
    await logMetric(docClient, tableName, {
      provider: llmResponse.provider,
      model: llmResponse.model,
      inputTokens: llmResponse.inputTokens,
      outputTokens: llmResponse.outputTokens,
      fallbackCount: llmResponse.fallbackCount,
      errorReason: llmResponse.errorReason,
      latencyMs: llmResponse.latencyMs,
      ipHash: hashIP(ipAddress),
      endpoint: '/api/v2/agent'
    });

    if (!llmResponse.success) {
      return {
        statusCode: 500,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          success: false,
          error: 'Unable to process your request at this time. Please try again later.'
        })
      };
    }

    // 11. Parse and validate agent response
    const agentResponse = LLMFallbackChain.parseAgentResponse(llmResponse.content);
    const validatedCommands = validateAgentCommands(
      agentResponse.commands || [],
      currentItinerary,
      events
    );

    const responseBody = JSON.stringify({
      success: true,
      message: agentResponse.message,
      commands: validatedCommands,
      provider: llmResponse.provider,
      model: llmResponse.model,
      fallbackCount: llmResponse.fallbackCount
    });

    // 12. Cache the response
    await setCachedData(docClient, tableName, cacheKey, responseBody, { ttlSeconds: 3600 });

    return {
      statusCode: 200,
      headers: { 
        'Content-Type': 'application/json', 
        'X-Cache': 'MISS',
        'X-RateLimit-Remaining': String(rateLimitResult.limit - rateLimitResult.currentCount)
      },
      body: responseBody
    };

  } catch (error) {
    console.error('[Agent] Error processing request:', error);
    
    return {
      statusCode: 500,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        success: false,
        error: 'Internal server error'
      })
    };
  }
}

/**
 * Fetch available events from DynamoDB for the selected dates
 */
async function fetchAvailableEvents(
  docClient: DynamoDBDocumentClient,
  tableName: string,
  selectedDates: string[]
): Promise<any[]> {
  if (!selectedDates || selectedDates.length === 0) {
    return [];
  }

  const sorted = [...selectedDates].sort();
  const startDate = sorted[0];
  const endDate = sorted[sorted.length - 1];

  try {
    const query = new QueryCommand({
      TableName: tableName,
      KeyConditionExpression: "PK = :pk AND SK BETWEEN :start AND :end",
      ExpressionAttributeValues: {
        ":pk": "REGION#AUCKLAND",
        ":start": `EVENT#${startDate}`,
        ":end": `EVENT#${endDate}\uffff`
      },
      Limit: 100 // Limit to 100 events for context window
    });

    const result = await docClient.send(query);
    return result.Items || [];
  } catch (error) {
    console.error('[Agent] Error fetching events:', error);
    return [];
  }
}

/**
 * Build system instruction for the LLM
 */
function buildSystemInstruction(audience: string, budget: string, region: string[]): string {
  return `You are an AI assistant for the Auckland Weekend Planner. Your role is to help users modify their weekend itinerary through natural conversation.

RESPONSE FORMAT:
You MUST respond with valid JSON in this exact structure:
{
  "message": "Your conversational response to the user",
  "commands": [
    {
      "type": "REMOVE" | "ADD" | "SWAP",
      "dayIdx": 0,
      "slotIdx": 1,
      "actIdx": 0,
      "eventId": "12345"
    }
  ]
}

COMMAND TYPES:
- REMOVE: Remove an activity from the itinerary (requires dayIdx, slotIdx, actIdx)
- ADD: Add an event to a time slot (requires dayIdx, slotIdx, actIdx, eventId)
- SWAP: Replace an activity with another event (requires dayIdx, slotIdx, actIdx, eventId)

USER PREFERENCES:
- Audience: ${audience || 'All'}
- Budget: ${budget || 'Any'}
- Regions: ${Array.isArray(region) ? region.join(', ') : (region || 'All')}

GUIDELINES:
1. Be conversational and friendly
2. Explain why you're making changes
3. Only include commands when you're actually modifying the itinerary
4. If just answering a question, set commands to an empty array
5. Respect the user's preferences (audience, budget, region)
6. Prioritize family-friendly events for Family audience`;
}

/**
 * Build the agent prompt with context and multi-turn chat history
 */
function buildAgentPrompt(
  userMessage: string,
  currentItinerary: any,
  events: any[],
  selectedDates: string[],
  chatHistory?: Array<{ role: string; content: string }>
): string {
  const itineraryContext = currentItinerary 
    ? `\n\nCURRENT ITINERARY:\n${JSON.stringify(currentItinerary, null, 2)}`
    : '\n\nNo itinerary has been created yet.';

  const eventsContext = events.length > 0
    ? `\n\nAVAILABLE EVENTS:\n${events.slice(0, 50).map((e: any, idx: number) => 
        `${idx}. [ID: ${e.SK?.split('#')[2]}] ${e.name} - ${e.location_summary} (${e.is_free ? 'Free' : 'Paid'})`
      ).join('\n')}`
    : '\n\nNo specific events available for the selected dates.';

  const datesContext = selectedDates && selectedDates.length > 0
    ? `\n\nSELECTED DATES: ${selectedDates.join(', ')}`
    : '';

  let historyContext = '';
  if (chatHistory && chatHistory.length > 0) {
    historyContext = `\n\nCONVERSATION HISTORY:\n${chatHistory.map(m => {
      const speaker = m.role === 'user' ? 'User' : 'Assistant';
      return `${speaker}: ${m.content}`;
    }).join('\n')}`;
  }

  return `${itineraryContext}${eventsContext}${datesContext}${historyContext}

USER MESSAGE: ${userMessage}

Please respond with your suggestions and any itinerary modifications in the required JSON format.`;
}
