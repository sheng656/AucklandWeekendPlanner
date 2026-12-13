import { isKidFriendly, isLikelyOutdoor, isRainyForecast } from "./eventTags";
import type { WeatherForecast } from "../types";

describe("eventTags", () => {
  describe("isKidFriendly", () => {
    it("marks aucklandforkids source as kid-friendly regardless of text", () => {
      expect(
        isKidFriendly({
          source: "aucklandforkids",
          name: "Saturday Morning Skate",
          description: "Drop in session",
        })
      ).toBe(true);
    });

    it("detects kid and family keywords", () => {
      expect(
        isKidFriendly({
          source: "eventfinda",
          name: "Family Picnic at the Domain",
          description: "Bring a blanket",
        })
      ).toBe(true);

      expect(
        isKidFriendly({
          source: "ourauckland-surface",
          name: "Weekend Craft",
          description: "Free storytime and lego fun for toddlers.",
        })
      ).toBe(true);
    });

    it("returns false for unrelated adult/general events", () => {
      expect(
        isKidFriendly({
          source: "eventfinda",
          name: "Late Night Jazz Quartet",
          description: "Live saxophone and cocktails in CBD.",
        })
      ).toBe(false);
    });
  });

  describe("isLikelyOutdoor", () => {
    it("detects parks, beaches, markets and trails", () => {
      expect(
        isLikelyOutdoor({
          name: "Takapuna Sunday Market",
          description: "Fresh produce stall",
          location_summary: "Takapuna",
        })
      ).toBe(true);

      expect(
        isLikelyOutdoor({
          name: "Guided Bush Walk",
          description: "Explore the scenic trail",
          location_summary: "Waitakere Ranges Regional Park",
        })
      ).toBe(true);
    });

    it("suppresses indoor venues unless outdoor is explicitly mentioned", () => {
      expect(
        isLikelyOutdoor({
          name: "Auckland Art Gallery Exhibition Walk",
          description: "Curator tour inside the main gallery",
          location_summary: "Auckland Art Gallery",
        })
      ).toBe(false);

      expect(
        isLikelyOutdoor({
          name: "Outdoor Sculpture Garden Festival",
          description: "Adjacent to the museum grounds",
          location_summary: "Auckland Domain",
        })
      ).toBe(true);
    });
  });

  describe("isRainyForecast", () => {
    const baseForecast: WeatherForecast = {
      date: "2026-12-19",
      dayName: "Saturday",
      temp_min: 14,
      temp_max: 21,
      icon: "01d",
      description: "clear sky",
      humidity: 60,
      windSpeed: 12,
      isWeekend: true,
    };

    it("returns true for rainy icon codes", () => {
      expect(isRainyForecast({ ...baseForecast, icon: "10d", description: "light clouds" })).toBe(true);
      expect(isRainyForecast({ ...baseForecast, icon: "09n", description: "overcast" })).toBe(true);
      expect(isRainyForecast({ ...baseForecast, icon: "11d", description: "cloudy" })).toBe(true);
    });

    it("returns true for rainy text descriptions", () => {
      expect(isRainyForecast({ ...baseForecast, icon: "04d", description: "scattered showers" })).toBe(true);
      expect(isRainyForecast({ ...baseForecast, icon: "04d", description: "heavy rain" })).toBe(true);
    });

    it("returns false for sunny/cloudy or missing forecast", () => {
      expect(isRainyForecast(baseForecast)).toBe(false);
      expect(isRainyForecast(null)).toBe(false);
    });
  });
});
