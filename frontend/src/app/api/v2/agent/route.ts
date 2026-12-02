import { NextResponse } from 'next/server';

export async function POST(request: Request) {
  try {
    const apiUrl = process.env.API_URL || process.env.NEXT_PUBLIC_API_URL;

    if (!apiUrl) {
      return NextResponse.json({ error: 'API_URL is not configured.' }, { status: 503 });
    }

    const contentLength = request.headers.get('content-length');
    if (contentLength && parseInt(contentLength, 10) > 100_000) {
      return NextResponse.json({ error: 'Payload too large' }, { status: 413 });
    }

    const body = await request.json();
    const endpoint = `${apiUrl.replace(/\/+$/, '')}/api/v2/agent`;

    const clientIp = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 
                     request.headers.get('x-real-ip');

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (clientIp) {
      headers['X-Forwarded-For'] = clientIp;
    }

    const response = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(35_000),
    });

    const data = await response.json();
    return NextResponse.json(data, { status: response.status });
  } catch (error: unknown) {
    console.error('Agent proxy error:', error);
    const err = error as { name?: string };
    if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
      return NextResponse.json({ error: 'Backend request timed out' }, { status: 504 });
    }
    return NextResponse.json({ error: 'Failed to connect to agent API' }, { status: 502 });
  }
}
