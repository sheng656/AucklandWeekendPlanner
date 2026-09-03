import { NextRequest, NextResponse } from "next/server";

export function middleware(request: NextRequest) {
  const username = process.env.METRICS_DASHBOARD_USERNAME;
  const password = process.env.METRICS_DASHBOARD_PASSWORD;

  if (!username || !password) {
    return new NextResponse("Metrics dashboard is not configured.", { status: 503 });
  }

  const authorization = request.headers.get("authorization");
  const expectedAuthorization = `Basic ${btoa(`${username}:${password}`)}`;

  if (authorization === expectedAuthorization) {
    return NextResponse.next();
  }

  return new NextResponse("Authentication required.", {
    status: 401,
    headers: { "WWW-Authenticate": 'Basic realm="Auckland Weekend Planner Metrics"' },
  });
}

export const config = {
  matcher: ["/metrics-dashboard", "/api/v2/metrics"],
};