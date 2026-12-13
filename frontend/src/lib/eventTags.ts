import type { EventData, WeatherForecast } from "../types";

const KID_FRIENDLY_REGEX =
  /\b(kids?|child(?:ren)?|famil(?:y|ies)|toddler|baby|babies|junior|school\s+holidays?|playground|storytime|puppet|lego|craft\s+workshop|bouncy|face\s+painting)\b/i;

const OUTDOOR_KEYWORDS_REGEX =
  /\b(park|beach|outdoor|garden|botanic|walk|hike|trail|market|festival|reserve|domain|waterfront|harbour|wharf|zoo|farm|stadium|picnic|kayak|surf|cycling|bike\s+ride)\b/i;

const INDOOR_OVERRIDE_REGEX =
  /\b(indoor|museum|gallery|cinema|theatre|theater|library|aquarium|bowling)\b/i;

const EXPLICIT_OUTDOOR_REGEX = /\boutdoor\b/i;

const RAINY_DESCRIPTION_REGEX = /rain|shower|drizzle|storm|thunder/i;

/**
 * Returns true if the event comes from Auckland for Kids or matches kid/family keywords.
 */
export function isKidFriendly(
  event: Pick<EventData, "source" | "name" | "description">
): boolean {
  if (event.source === "aucklandforkids") return true;
  const text = `${event.name || ""} ${event.description || ""}`;
  return KID_FRIENDLY_REGEX.test(text);
}

/**
 * Heuristic check for outdoor events used to surface non-blocking rain warnings.
 * Strong indoor venue keywords suppress outdoor matches unless "outdoor" is also stated.
 */
export function isLikelyOutdoor(
  event: Pick<EventData, "name" | "description" | "location_summary">
): boolean {
  const text = `${event.name || ""} ${event.description || ""} ${event.location_summary || ""}`;
  if (!OUTDOOR_KEYWORDS_REGEX.test(text)) return false;
  if (INDOOR_OVERRIDE_REGEX.test(text) && !EXPLICIT_OUTDOOR_REGEX.test(text)) {
    return false;
  }
  return true;
}

/**
 * Checks OpenWeatherMap icon codes (09, 10, 11 prefixes) and text descriptions for rain.
 */
export function isRainyForecast(forecast?: WeatherForecast | null): boolean {
  if (!forecast) return false;
  const icon = forecast.icon || "";
  if (icon.startsWith("09") || icon.startsWith("10") || icon.startsWith("11")) {
    return true;
  }
  return RAINY_DESCRIPTION_REGEX.test(forecast.description || "");
}
