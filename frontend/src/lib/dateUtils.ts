import { SelectedDate } from "../types";

export interface WeekendOptions {
  thisWeekend: SelectedDate[];
  nextWeekend: SelectedDate[];
}

/**
 * Computes the concrete dates and labels for this weekend and next weekend.
 * On Monday-Friday, shows both Saturday and Sunday for this and next weekend.
 * On Saturday, shows "Today (Sat)" and "Tomorrow (Sun)" for this weekend, and Sat/Sun for next weekend.
 * On Sunday, shows "Today (Sun)" for this weekend, and Sat/Sun for next weekend.
 */
export function computeTwoWeekendOptions(reference = new Date()): WeekendOptions {
  // Use Auckland timezone if possible, or fall back to system local
  let localDate: Date;
  try {
    const tzString = reference.toLocaleString("en-US", { timeZone: "Pacific/Auckland" });
    localDate = new Date(tzString);
  } catch {
    localDate = new Date(reference);
  }

  const day = localDate.getDay(); // 0 = Sunday, 1 = Monday, ..., 6 = Saturday

  const getLocalDateOffset = (offset: number): Date => {
    const d = new Date(localDate);
    d.setDate(localDate.getDate() + offset);
    return d;
  };

  const formatIso = (d: Date): string => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${dd}`;
  };

  const formatLabel = (d: Date): string => {
    const weekday = d.toLocaleDateString("en-US", { weekday: "short" }); // "Sat", "Sun"
    const month = d.toLocaleDateString("en-US", { month: "short" }); // "May"
    const dateNum = d.getDate();
    return `${weekday} ${month} ${dateNum}`;
  };

  const thisWeekend: SelectedDate[] = [];
  const nextWeekend: SelectedDate[] = [];

  if (day === 0) {
    // Sunday: Only Sunday today is available for this weekend.
    const sun = getLocalDateOffset(0);
    thisWeekend.push({
      date: formatIso(sun),
      dayName: "Sunday",
      label: `Today (${formatLabel(sun)})`,
    });
  } else if (day === 6) {
    // Saturday: Today (Sat) and Tomorrow (Sun)
    const sat = getLocalDateOffset(0);
    const sun = getLocalDateOffset(1);
    thisWeekend.push({
      date: formatIso(sat),
      dayName: "Saturday",
      label: `Today (${formatLabel(sat)})`,
    });
    thisWeekend.push({
      date: formatIso(sun),
      dayName: "Sunday",
      label: `Tomorrow (${formatLabel(sun)})`,
    });
  } else {
    // Monday to Friday: Coming Sat and Coming Sun
    const daysUntilSat = 6 - day;
    const sat = getLocalDateOffset(daysUntilSat);
    const sun = getLocalDateOffset(daysUntilSat + 1);
    thisWeekend.push({
      date: formatIso(sat),
      dayName: "Saturday",
      label: formatLabel(sat),
    });
    thisWeekend.push({
      date: formatIso(sun),
      dayName: "Sunday",
      label: formatLabel(sun),
    });
  }

  // Next weekend is always Saturday and Sunday after "this Saturday"
  const baseSatOffset = day === 0 ? 6 : (6 - day) + 7;
  const nextSat = getLocalDateOffset(baseSatOffset);
  const nextSun = getLocalDateOffset(baseSatOffset + 1);

  nextWeekend.push({
    date: formatIso(nextSat),
    dayName: "Saturday",
    label: formatLabel(nextSat),
  });
  nextWeekend.push({
    date: formatIso(nextSun),
    dayName: "Sunday",
    label: formatLabel(nextSun),
  });

  return { thisWeekend, nextWeekend };
}

export interface ParsedEventDateTime {
  dateStr: string; // YYYY-MM-DD
  hasTime: boolean;
  timeStr?: string; // e.g. "11:00 am" or "10:00"
  hour?: number;
  formatted: string; // e.g. "Sat, 29 Aug, 11:00 am" or "Sat, 29 Aug"
}

/**
 * Parses event datetime string safely across ISO, space-separated, and UTC strings in Pacific/Auckland timezone.
 */
export function formatEventDateTime(datetimeStr?: string): ParsedEventDateTime {
  if (!datetimeStr) {
    return { dateStr: "", hasTime: false, formatted: "" };
  }

  const raw = datetimeStr.trim();
  // Check if string is space-separated "YYYY-MM-DD HH:mm:ss" -> convert to ISO "YYYY-MM-DDTHH:mm:ss"
  const spaceMatch = raw.match(/^(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2}(?::\d{2})?)/);
  let isoInput = raw;
  if (spaceMatch) {
    isoInput = `${spaceMatch[1]}T${spaceMatch[2]}`;
  }

  // Check if it has explicit time != 00:00:00
  const timePartMatch = isoInput.match(/T(\d{2}):(\d{2})(?::(\d{2}))?/);
  const isZeroTime = !timePartMatch || (timePartMatch[1] === "00" && timePartMatch[2] === "00");

  let parsedDate: Date | null = null;
  // If it's a date with timezone or clean ISO
  const d = new Date(isoInput);
  if (!isNaN(d.getTime())) {
    parsedDate = d;
  }

  if (!parsedDate) {
    // Fallback: extract YYYY-MM-DD
    const ymd = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (ymd) {
      return {
        dateStr: `${ymd[1]}-${ymd[2]}-${ymd[3]}`,
        hasTime: false,
        formatted: `${ymd[1]}-${ymd[2]}-${ymd[3]}`,
      };
    }
    return { dateStr: "", hasTime: false, formatted: raw };
  }

  // Format using Pacific/Auckland timezone to ensure true local event time
  try {
    const formatter = new Intl.DateTimeFormat("en-NZ", {
      timeZone: "Pacific/Auckland",
      weekday: "short",
      day: "numeric",
      month: "short",
      ...(!isZeroTime ? { hour: "numeric", minute: "2-digit", hour12: true } : {}),
    });

    const dateOnlyFormatter = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Pacific/Auckland",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });

    const dateStr = dateOnlyFormatter.format(parsedDate); // "YYYY-MM-DD"
    const formatted = formatter.format(parsedDate);

    let timeStr: string | undefined = undefined;
    let hour: number | undefined = undefined;
    if (!isZeroTime) {
      const timeFormatter = new Intl.DateTimeFormat("en-NZ", {
        timeZone: "Pacific/Auckland",
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
      });
      timeStr = timeFormatter.format(parsedDate);

      const hourFormatter = new Intl.DateTimeFormat("en-US", {
        timeZone: "Pacific/Auckland",
        hour: "numeric",
        hour12: false,
      });
      hour = parseInt(hourFormatter.format(parsedDate), 10);
    }

    return {
      dateStr,
      hasTime: !isZeroTime,
      timeStr,
      hour,
      formatted,
    };
  } catch {
    const dateStr = raw.slice(0, 10);
    return { dateStr, hasTime: false, formatted: raw };
  }
}

/**
 * Returns YYYY-MM-DD in Auckland timezone.
 */
export function getAucklandDateStr(datetimeStr?: string): string {
  if (!datetimeStr) return "";
  return formatEventDateTime(datetimeStr).dateStr;
}
