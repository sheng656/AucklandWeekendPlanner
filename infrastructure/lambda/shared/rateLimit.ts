/**
 * Rate Limiting & Caching Utilities
 * Uses DynamoDB with TTL for zero-cost storage management
 */

import { DynamoDBDocumentClient, GetCommand, PutCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { SSMClient, GetParameterCommand } from "@aws-sdk/client-ssm";
import * as crypto from 'crypto';

// ============================================================================
// Rate Limiting
// ============================================================================

export interface RateLimitResult {
  allowed: boolean;
  currentCount: number;
  limit: number;
  resetAt: number; // Unix timestamp
}

export function getAucklandRateLimitWindow(reference = new Date()): { date: string; resetAt: number } {
  const getParts = (date: Date) => {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Pacific/Auckland',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(date);
    const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
    return { year: Number(values.year), month: Number(values.month), day: Number(values.day) };
  };

  const dateParts = getParts(reference);
  const date = `${dateParts.year}-${String(dateParts.month).padStart(2, '0')}-${String(dateParts.day).padStart(2, '0')}`;
  const nextDay = new Date(Date.UTC(dateParts.year, dateParts.month - 1, dateParts.day + 1));
  const nextDayParts = getParts(nextDay);
  const nextMidnight = new Date(`${nextDayParts.year}-${String(nextDayParts.month).padStart(2, '0')}-${String(nextDayParts.day).padStart(2, '0')}T00:00:00`);
  const nzMidnight = new Date(nextMidnight.toLocaleString('en-US', { timeZone: 'Pacific/Auckland' }));
  const resetAt = Math.floor((nextMidnight.getTime() - (nzMidnight.getTime() - nextMidnight.getTime())) / 1000);

  return { date, resetAt };
}

let cachedIpHashSalt: string | undefined = undefined;

/**
 * Fetch and cache IP_HASH_SALT from SSM Parameter Store, falling back to process.env
 */
export async function getIpHashSalt(): Promise<string> {
  if (cachedIpHashSalt) return cachedIpHashSalt;
  if (process.env.IP_HASH_SALT) {
    cachedIpHashSalt = process.env.IP_HASH_SALT;
    return cachedIpHashSalt;
  }

  try {
    const ssmClient = new SSMClient({ region: process.env.AWS_REGION || 'ap-southeast-2' });
    const response = await ssmClient.send(
      new GetParameterCommand({
        Name: '/AucklandPlanner/Config/IP_HASH_SALT',
        WithDecryption: true,
      })
    );
    cachedIpHashSalt = response.Parameter?.Value;
  } catch (error) {
    console.warn('[RateLimit] Unable to load IP_HASH_SALT from SSM:', error);
  }

  return cachedIpHashSalt || 'local-development-ip-salt';
}

export function setIpHashSalt(salt: string | undefined): void {
  cachedIpHashSalt = salt;
}

/**
 * Check and increment rate limit for an IP address
 * Limit: 40 requests per IP per day
 */
export async function checkRateLimit(
  docClient: DynamoDBDocumentClient,
  tableName: string,
  ipAddress: string,
  reference = new Date()
): Promise<RateLimitResult> {
  await getIpHashSalt();
  const { date, resetAt } = getAucklandRateLimitWindow(reference);
  const pk = `LIMIT#IP#${hashIP(ipAddress)}`;
  const sk = `DATE#${date}`;
  const DAILY_LIMIT = 40;

  try {
    const updateResult = await docClient.send(new UpdateCommand({
      TableName: tableName,
      Key: { PK: pk, SK: sk },
      UpdateExpression: 'SET #count = if_not_exists(#count, :zero) + :one, #ttl = if_not_exists(#ttl, :ttl), #createdAt = if_not_exists(#createdAt, :createdAt)',
      ConditionExpression: 'attribute_not_exists(#count) OR #count < :limit',
      ExpressionAttributeNames: {
        '#count': 'count',
        '#ttl': 'ttl',
        '#createdAt': 'createdAt',
      },
      ExpressionAttributeValues: {
        ':zero': 0,
        ':one': 1,
        ':limit': DAILY_LIMIT,
        ':ttl': resetAt,
        ':createdAt': reference.toISOString(),
      },
      ReturnValues: 'ALL_NEW',
    }));

    return {
      allowed: true,
      currentCount: updateResult.Attributes?.count || 1,
      limit: DAILY_LIMIT,
      resetAt,
    };
  } catch (error) {
    if (error instanceof Error && error.name === 'ConditionalCheckFailedException') {
      const current = await docClient.send(new GetCommand({
        TableName: tableName,
        Key: { PK: pk, SK: sk },
      }));
      return {
        allowed: false,
        currentCount: current.Item?.count || DAILY_LIMIT,
        limit: DAILY_LIMIT,
        resetAt,
      };
    }

    console.error('[RateLimit] Error checking rate limit:', error);
    // On error, allow the request (fail open)
    return {
      allowed: true,
      currentCount: 0,
      limit: DAILY_LIMIT,
      resetAt
    };
  }
}

// ============================================================================
// Request Caching
// ============================================================================

export interface CacheOptions {
  ttlSeconds?: number; // Default: 24 hours
}

export interface CachedData {
  data: any;
  cachedAt: string;
  expiresAt: number;
}

/**
 * Generate cache key from request parameters
 */
export function generateCacheKey(params: Record<string, any>): string {
  const sortedParams = Object.keys(params)
    .sort()
    .reduce((acc, key) => {
      acc[key] = params[key];
      return acc;
    }, {} as Record<string, any>);
  
  const hash = crypto
    .createHash('md5')
    .update(JSON.stringify(sortedParams))
    .digest('hex');
  
  return `CACHE#${hash}`;
}

/**
 * Get cached data if it exists and hasn't expired
 */
export async function getCachedData(
  docClient: DynamoDBDocumentClient,
  tableName: string,
  cacheKey: string
): Promise<any | null> {
  try {
    const result = await docClient.send(new GetCommand({
      TableName: tableName,
      Key: { PK: cacheKey, SK: 'AGENT_RESULT' }
    }));

    if (result.Item && result.Item.data) {
      console.log(`[Cache] Hit for key: ${cacheKey}`);
      return result.Item.data;
    }

    console.log(`[Cache] Miss for key: ${cacheKey}`);
    return null;
  } catch (error) {
    console.error('[Cache] Error reading cache:', error);
    return null;
  }
}

/**
 * Store data in cache with TTL
 */
export async function setCachedData(
  docClient: DynamoDBDocumentClient,
  tableName: string,
  cacheKey: string,
  data: any,
  options: CacheOptions = {}
): Promise<void> {
  const ttlSeconds = options.ttlSeconds || 86400; // 24 hours default
  const ttl = Math.floor(Date.now() / 1000) + ttlSeconds;
  const now = new Date().toISOString();

  try {
    await docClient.send(new PutCommand({
      TableName: tableName,
      Item: {
        PK: cacheKey,
        SK: 'AGENT_RESULT',
        data,
        cachedAt: now,
        ttl
      }
    }));

    console.log(`[Cache] Stored data for key: ${cacheKey} (expires in ${ttlSeconds}s)`);
  } catch (error) {
    console.error('[Cache] Error writing cache:', error);
    // Don't throw - caching is optional
  }
}

// ============================================================================
// Metrics Logging
// ============================================================================

export interface MetricData {
  provider: 'GoogleAIStudio' | 'AWSBedrock';
  model: string;
  inputTokens: number;
  outputTokens: number;
  fallbackCount: number;
  errorReason?: string;
  latencyMs: number;
  ipHash: string; // Hashed for GDPR compliance
  endpoint: string; // '/api/v2/agent' or '/api/v2/plan'
}

/**
 * Log LLM invocation metrics to DynamoDB
 */
export async function logMetric(
  docClient: DynamoDBDocumentClient,
  tableName: string,
  metric: MetricData
): Promise<void> {
  const timestamp = new Date().toISOString();
  const pk = 'METRIC#LOG';
  const sk = `TIMESTAMP#${timestamp}`;
  
  // TTL: 30 days from now
  const ttl = Math.floor(Date.now() / 1000) + (30 * 86400);

  try {
    await docClient.send(new PutCommand({
      TableName: tableName,
      Item: {
        PK: pk,
        SK: sk,
        ...metric,
        timestamp,
        ttl
      }
    }));

    console.log(`[Metrics] Logged: ${metric.provider}/${metric.model} - ${metric.latencyMs}ms`);
  } catch (error) {
    console.error('[Metrics] Error logging metric:', error);
    // Don't throw - metrics are optional
  }
}

/**
 * Hash IP address for GDPR-compliant logging
 */
export function hashIP(ipAddress: string, saltOverride?: string): string {
  const salt = saltOverride || cachedIpHashSalt || process.env.IP_HASH_SALT;
  if (!salt && process.env.NODE_ENV === 'production') {
    throw new Error('IP_HASH_SALT must be configured in production');
  }

  return crypto
    .createHash('sha256')
    .update(`${salt || 'local-development-ip-salt'}:${ipAddress}`)
    .digest('hex')
    .substring(0, 32);
}

// Made with Bob
