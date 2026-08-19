import { computeTwoWeekendOptions, formatEventDateTime, getAucklandDateStr } from "./dateUtils";

describe("dateUtils - computeTwoWeekendOptions", () => {
  test("computes correct weekend options on Monday (e.g. 2026-05-25)", () => {
    const ref = new Date("2026-05-24T20:00:00Z"); // Monday morning 8am NZST
    const options = computeTwoWeekendOptions(ref);
    expect(options.thisWeekend).toHaveLength(2);
    expect(options.thisWeekend[0].date).toBe("2026-05-30");
    expect(options.thisWeekend[0].dayName).toBe("Saturday");
    expect(options.thisWeekend[1].date).toBe("2026-05-31");
    expect(options.thisWeekend[1].dayName).toBe("Sunday");

    expect(options.nextWeekend).toHaveLength(2);
    expect(options.nextWeekend[0].date).toBe("2026-06-06");
    expect(options.nextWeekend[0].dayName).toBe("Saturday");
  });

  test("computes correct weekend options on Saturday (e.g. 2026-05-30)", () => {
    const ref = new Date("2026-05-29T20:00:00Z"); // Saturday morning 8am NZST
    const options = computeTwoWeekendOptions(ref);
    expect(options.thisWeekend).toHaveLength(2);
    expect(options.thisWeekend[0].label).toContain("Today");
    expect(options.thisWeekend[0].date).toBe("2026-05-30");
    expect(options.thisWeekend[1].label).toContain("Tomorrow");
    expect(options.thisWeekend[1].date).toBe("2026-05-31");

    expect(options.nextWeekend[0].date).toBe("2026-06-06");
  });

  test("computes correct weekend options on Sunday (e.g. 2026-05-31)", () => {
    const ref = new Date("2026-05-30T20:00:00Z"); // Sunday morning 8am NZST
    const options = computeTwoWeekendOptions(ref);
    expect(options.thisWeekend).toHaveLength(1);
    expect(options.thisWeekend[0].label).toContain("Today");
    expect(options.thisWeekend[0].date).toBe("2026-05-31");
    expect(options.thisWeekend[0].dayName).toBe("Sunday");

    expect(options.nextWeekend[0].date).toBe("2026-06-06");
    expect(options.nextWeekend[1].date).toBe("2026-06-07");
  });
});

describe("dateUtils - formatEventDateTime", () => {
  test("formats space-separated date time string correctly", () => {
    const result = formatEventDateTime("2026-08-29 11:00:00");
    expect(result.dateStr).toBe("2026-08-29");
    expect(result.hasTime).toBe(true);
    expect(result.formatted).toContain("29 Aug");
    expect(result.formatted).toMatch(/11:00\s*am/i);
  });

  test("formats ISO date time with timezone correctly", () => {
    const result = formatEventDateTime("2026-08-29T14:30:00+12:00");
    expect(result.dateStr).toBe("2026-08-29");
    expect(result.hasTime).toBe(true);
    expect(result.formatted).toMatch(/2:30\s*pm/i);
  });

  test("formats zero time / all-day date without time", () => {
    const result = formatEventDateTime("2026-08-29T00:00:00+12:00");
    expect(result.dateStr).toBe("2026-08-29");
    expect(result.hasTime).toBe(false);
    expect(result.formatted).toBe("Sat, 29 Aug");
  });

  test("getAucklandDateStr returns clean YYYY-MM-DD", () => {
    expect(getAucklandDateStr("2026-08-29 10:00:00")).toBe("2026-08-29");
    expect(getAucklandDateStr("2026-08-29T10:00:00+12:00")).toBe("2026-08-29");
  });
});
