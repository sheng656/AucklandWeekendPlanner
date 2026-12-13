import type { Activity, DayPlan, TimeSlot } from "../types";

const MAX_ENCODED_LENGTH = 16000;
const MAX_DAYS = 7;
const MAX_SLOTS_PER_DAY = 8;
const MAX_ACTIVITIES_PER_SLOT = 10;

interface CompactActivity {
  t: string;
  tm: string;
  c: string;
  l: string;
  id?: string | null;
}

interface CompactSlot {
  p: string;
  a: CompactActivity[];
}

interface CompactDay {
  n: string;
  dt: string;
  tot?: string;
  s: CompactSlot[];
}

interface SharePayloadV1 {
  v: 1;
  d: CompactDay[];
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlToBytes(input: string): Uint8Array {
  const padded = input.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (input.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function readStreamBytes(stream: ReadableStream<Uint8Array>): Promise<Uint8Array> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let totalLength = 0;

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      totalLength += value.length;
    }
  }

  const out = new Uint8Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

async function deflateRawBytes(raw: Uint8Array): Promise<Uint8Array> {
  const cs = new CompressionStream("deflate-raw");
  const writer = cs.writable.getWriter();
  const copy = new Uint8Array(raw.length);
  copy.set(raw);
  void writer.write(copy);
  void writer.close();
  return readStreamBytes(cs.readable);
}

async function inflateRawBytes(compressed: Uint8Array): Promise<Uint8Array> {
  const ds = new DecompressionStream("deflate-raw");
  const writer = ds.writable.getWriter();
  const copy = new Uint8Array(compressed.length);
  copy.set(compressed);
  void writer.write(copy);
  void writer.close();
  return readStreamBytes(ds.readable);
}

function toCompactPayload(days: DayPlan[]): SharePayloadV1 {
  return {
    v: 1,
    d: days.slice(0, MAX_DAYS).map((day) => ({
      n: String(day.dayName || "").slice(0, 40),
      dt: String(day.date || "").slice(0, 40),
      ...(day.estimatedTotal ? { tot: String(day.estimatedTotal).slice(0, 40) } : {}),
      s: (day.timeSlots || []).slice(0, MAX_SLOTS_PER_DAY).map((slot) => ({
        p: String(slot.period || "").slice(0, 30),
        a: (slot.activities || [])
          .filter((act) => !act.isEmptyPlaceholder)
          .slice(0, MAX_ACTIVITIES_PER_SLOT)
          .map((act) => ({
            t: String(act.title || "").slice(0, 140),
            tm: String(act.time || "").slice(0, 60),
            c: String(act.cost || "").slice(0, 40),
            l: String(act.location || "").slice(0, 140),
            ...(act.eventId ? { id: String(act.eventId).slice(0, 64) } : {}),
          })),
      })),
    })),
  };
}

function validateAndExpandPayload(raw: unknown): DayPlan[] | null {
  if (!raw || typeof raw !== "object") return null;
  const payload = raw as Partial<SharePayloadV1>;
  if (payload.v !== 1 || !Array.isArray(payload.d) || payload.d.length === 0 || payload.d.length > MAX_DAYS) {
    return null;
  }

  const result: DayPlan[] = [];
  for (const day of payload.d) {
    if (!day || typeof day !== "object" || typeof day.n !== "string" || typeof day.dt !== "string" || !Array.isArray(day.s)) {
      return null;
    }
    if (day.s.length > MAX_SLOTS_PER_DAY) return null;

    const timeSlots: TimeSlot[] = [];
    for (const slot of day.s) {
      if (!slot || typeof slot !== "object" || typeof slot.p !== "string" || !Array.isArray(slot.a)) {
        return null;
      }
      if (slot.a.length > MAX_ACTIVITIES_PER_SLOT) return null;

      const activities: Activity[] = [];
      for (const act of slot.a) {
        if (!act || typeof act !== "object" || typeof act.t !== "string") {
          return null;
        }
        activities.push({
          title: act.t,
          time: typeof act.tm === "string" ? act.tm : "",
          cost: typeof act.c === "string" ? act.c : "",
          description: "",
          location: typeof act.l === "string" ? act.l : "",
          eventId: typeof act.id === "string" ? act.id : null,
        });
      }

      timeSlots.push({
        period: slot.p,
        activities,
      });
    }

    result.push({
      dayName: day.n,
      date: day.dt,
      estimatedTotal: typeof day.tot === "string" ? day.tot : "",
      timeSlots,
    });
  }

  return result;
}

/**
 * Encodes an itinerary into a compact URL-safe token (`z.` compressed or `u.` UTF-8 fallback).
 * Descriptions and empty placeholders are stripped to keep share URLs under ~2 KB.
 */
export async function encodePlan(days: DayPlan[]): Promise<string> {
  const json = JSON.stringify(toCompactPayload(days));
  const rawBytes = new TextEncoder().encode(json);

  if (typeof CompressionStream !== "undefined") {
    try {
      const compressed = await deflateRawBytes(rawBytes);
      return `z.${bytesToBase64Url(compressed)}`;
    } catch {
      // Fall back to uncompressed base64url when stream compression is unavailable
    }
  }

  return `u.${bytesToBase64Url(rawBytes)}`;
}

/**
 * Decodes a URL-safe plan token back into DayPlan[], returning null on invalid/corrupted tokens.
 */
export async function decodePlan(encoded: string): Promise<DayPlan[] | null> {
  if (!encoded || typeof encoded !== "string" || encoded.length > MAX_ENCODED_LENGTH) {
    return null;
  }

  try {
    let jsonBytes: Uint8Array;
    if (encoded.startsWith("z.")) {
      if (typeof DecompressionStream === "undefined") return null;
      const compressed = base64UrlToBytes(encoded.slice(2));
      jsonBytes = await inflateRawBytes(compressed);
    } else if (encoded.startsWith("u.")) {
      jsonBytes = base64UrlToBytes(encoded.slice(2));
    } else {
      return null;
    }

    const json = new TextDecoder().decode(jsonBytes);
    const parsed: unknown = JSON.parse(json);
    return validateAndExpandPayload(parsed);
  } catch {
    return null;
  }
}

export function buildShareUrl(encoded: string, origin?: string): string {
  const resolvedOrigin =
    origin ?? (typeof window !== "undefined" ? window.location.origin : "https://weekend.sheng.nz");
  return `${resolvedOrigin.replace(/\/+$/, "")}/?plan=${encoded}`;
}
