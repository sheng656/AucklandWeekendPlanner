import { NextResponse } from 'next/server';

const ALLOWED_QUERY_PARAMS = ['startDate', 'endDate', 'limit', 'nextToken'];

export async function GET(request: Request) {
  try {
    const apiUrl = process.env.API_URL || process.env.NEXT_PUBLIC_API_URL;

    if (!apiUrl) {
      return NextResponse.json({ error: 'API_URL is not configured.' }, { status: 503 });
    }

    const { searchParams } = new URL(request.url);
    const forwardedParams = new URLSearchParams();

    for (const key of ALLOWED_QUERY_PARAMS) {
      const val = searchParams.get(key);
      if (val) forwardedParams.set(key, val);
    }

    const queryString = forwardedParams.toString();
    const fullUrl = `${apiUrl.replace(/\/+$/, '')}/api/v2/events${queryString ? `?${queryString}` : ''}`;

    const response = await fetch(fullUrl, {
      method: 'GET',
      headers: { 'Content-Type': 'application/json' },
      next: { revalidate: 600 },
      signal: AbortSignal.timeout(10_000),
    });

    const data = await response.json();
    return NextResponse.json(data, { status: response.status });
  } catch (error: unknown) {
    console.error('Events proxy error:', error);
    const err = error as { name?: string };
    if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
      return NextResponse.json({ error: 'Events request timed out' }, { status: 504 });
    }
    return NextResponse.json({ error: 'Failed to connect to backend API' }, { status: 502 });
  }
}
