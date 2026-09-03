import { NextResponse } from "next/server";

export async function GET() {
  const apiUrl = process.env.API_URL;
  const metricsApiKey = process.env.METRICS_API_KEY;

  if (!apiUrl || !metricsApiKey) {
    return NextResponse.json({ error: "Metrics proxy is not configured." }, { status: 503 });
  }

  try {
    const response = await fetch(`${apiUrl.replace(/\/+$/, "")}/api/v2/metrics`, {
      headers: { Authorization: `Bearer ${metricsApiKey}` },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });

    const data = await response.json();
    return NextResponse.json(data, { status: response.status });
  } catch (error) {
    console.error("Metrics proxy error:", error);
    return NextResponse.json({ error: "Unable to load metrics." }, { status: 502 });
  }
}