import { TextEncoder, TextDecoder } from "util";
import { encodePlan, decodePlan, buildShareUrl } from "./shareCodec";
import type { DayPlan } from "../types";

describe("shareCodec", () => {
  beforeAll(() => {
    if (typeof global.TextEncoder === "undefined") {
      global.TextEncoder = TextEncoder;
      global.TextDecoder = TextDecoder as unknown as typeof global.TextDecoder;
    }
  });

  const sampleTwoDayPlan: DayPlan[] = [
    {
      dayName: "Saturday",
      date: "2026-12-19",
      estimatedTotal: "$65-85",
      timeSlots: [
        {
          period: "Morning",
          activities: [
            {
              title: "Auckland Domain Wintergardens Walk",
              time: "10:00 AM – 12:00 PM",
              cost: "Free",
              description: "Long description that should be stripped to keep share links compact.",
              location: "Auckland Domain, Parnell",
              eventId: "883357",
            },
          ],
        },
        {
          period: "Lunch",
          activities: [
            {
              title: "Available Slot",
              time: "Lunch",
              cost: "",
              description: "Placeholder should be dropped",
              location: "",
              eventId: null,
              isEmptyPlaceholder: true,
            },
          ],
        },
        {
          period: "Afternoon",
          activities: [
            {
              title: "Auckland Art Gallery",
              time: "2:00 PM – 4:00 PM",
              cost: "Free",
              description: "Explore current exhibitions.",
              location: "Kitchener Street, CBD",
              eventId: "883399",
            },
          ],
        },
      ],
    },
    {
      dayName: "Sunday",
      date: "2026-12-20",
      estimatedTotal: "$40-60",
      timeSlots: [
        {
          period: "Morning",
          activities: [
            {
              title: "Takapuna Sunday Market",
              time: "9:30 AM – 11:30 AM",
              cost: "$20",
              description: "Local produce and crafts.",
              location: "Takapuna",
              eventId: "884001",
            },
          ],
        },
      ],
    },
  ];

  it("round-trips a 2-day plan and keeps URL under 2 KB", async () => {
    const encoded = await encodePlan(sampleTwoDayPlan);
    const url = buildShareUrl(encoded, "https://weekend.sheng.nz");

    expect(url.length).toBeLessThan(2048);

    const decoded = await decodePlan(encoded);
    expect(decoded).not.toBeNull();
    expect(decoded).toHaveLength(2);
    expect(decoded![0].dayName).toBe("Saturday");
    expect(decoded![0].date).toBe("2026-12-19");
    expect(decoded![0].timeSlots[0].activities[0].title).toBe("Auckland Domain Wintergardens Walk");
    expect(decoded![0].timeSlots[0].activities[0].eventId).toBe("883357");
    // Descriptions and empty placeholders are stripped
    expect(decoded![0].timeSlots[0].activities[0].description).toBe("");
    expect(decoded![0].timeSlots[1].activities).toHaveLength(0);
  });

  it("returns null for malformed, unsupported, or oversized tokens", async () => {
    expect(await decodePlan("")).toBeNull();
    expect(await decodePlan("invalid-prefix.abc")).toBeNull();
    expect(await decodePlan("u.not_valid_base64!!!")).toBeNull();

    const wrongVersion = "u." + Buffer.from(JSON.stringify({ v: 99, d: [] })).toString("base64url");
    expect(await decodePlan(wrongVersion)).toBeNull();

    const tooLong = "u." + "A".repeat(17000);
    expect(await decodePlan(tooLong)).toBeNull();
  });
});
