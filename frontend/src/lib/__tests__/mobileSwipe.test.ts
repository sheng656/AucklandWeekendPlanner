import {
  SWIPE_EDGE_GUARD_PX,
  SWIPE_MIN_DISTANCE_PX,
  shouldIgnoreSwipeStart,
  resolveTabSwipe,
  resolvePageSwipe,
} from "../mobileSwipe";

describe("mobileSwipe helpers", () => {
  const tabs = ["events", "planner", "chat"] as const;

  describe("shouldIgnoreSwipeStart", () => {
    it("ignores touches starting near the left or right viewport edge", () => {
      expect(shouldIgnoreSwipeStart(0, 375, null)).toBe(true);
      expect(shouldIgnoreSwipeStart(SWIPE_EDGE_GUARD_PX - 1, 375, null)).toBe(true);
      expect(shouldIgnoreSwipeStart(375 - SWIPE_EDGE_GUARD_PX + 1, 375, null)).toBe(true);
      expect(shouldIgnoreSwipeStart(375, 375, null)).toBe(true);
    });

    it("allows touches safely inside the viewport", () => {
      expect(shouldIgnoreSwipeStart(SWIPE_EDGE_GUARD_PX, 375, null)).toBe(false);
      expect(shouldIgnoreSwipeStart(180, 375, null)).toBe(false);
      expect(shouldIgnoreSwipeStart(375 - SWIPE_EDGE_GUARD_PX, 375, null)).toBe(false);
    });

    it("ignores touches inside data-no-tab-swipe containers or form inputs", () => {
      const strip = document.createElement("div");
      strip.setAttribute("data-no-tab-swipe", "true");
      const chip = document.createElement("button");
      strip.appendChild(chip);

      const input = document.createElement("input");
      const textarea = document.createElement("textarea");
      const select = document.createElement("select");
      const card = document.createElement("div");

      expect(shouldIgnoreSwipeStart(150, 375, chip)).toBe(true);
      expect(shouldIgnoreSwipeStart(150, 375, input)).toBe(true);
      expect(shouldIgnoreSwipeStart(150, 375, textarea)).toBe(true);
      expect(shouldIgnoreSwipeStart(150, 375, select)).toBe(true);
      expect(shouldIgnoreSwipeStart(150, 375, card)).toBe(false);
    });
  });

  describe("resolveTabSwipe", () => {
    it("moves to next tab on strong left swipe and previous tab on strong right swipe", () => {
      expect(resolveTabSwipe(tabs, "events", -SWIPE_MIN_DISTANCE_PX, 10)).toBe("planner");
      expect(resolveTabSwipe(tabs, "planner", -80, -20)).toBe("chat");
      expect(resolveTabSwipe(tabs, "chat", SWIPE_MIN_DISTANCE_PX, 5)).toBe("planner");
      expect(resolveTabSwipe(tabs, "planner", 90, 15)).toBe("events");
    });

    it("returns null at boundary tabs", () => {
      expect(resolveTabSwipe(tabs, "events", 100, 0)).toBeNull();
      expect(resolveTabSwipe(tabs, "chat", -100, 0)).toBeNull();
    });

    it("rejects short swipes below minimum threshold", () => {
      expect(resolveTabSwipe(tabs, "events", -(SWIPE_MIN_DISTANCE_PX - 1), 0)).toBeNull();
      expect(resolveTabSwipe(tabs, "planner", SWIPE_MIN_DISTANCE_PX - 1, 0)).toBeNull();
    });

    it("rejects vertical or diagonal swipes that fail horizontal dominance ratio", () => {
      expect(resolveTabSwipe(tabs, "events", -70, 50)).toBeNull();
      expect(resolveTabSwipe(tabs, "planner", 64, 40)).toBeNull();
    });
  });

  describe("resolvePageSwipe", () => {
    it("advances to next page on left swipe and previous page on right swipe", () => {
      expect(resolvePageSwipe(1, 5, -SWIPE_MIN_DISTANCE_PX, 10)).toBe(2);
      expect(resolvePageSwipe(3, 5, -90, -15)).toBe(4);
      expect(resolvePageSwipe(5, 5, SWIPE_MIN_DISTANCE_PX, 5)).toBe(4);
      expect(resolvePageSwipe(2, 5, 85, 20)).toBe(1);
    });

    it("clamps at page boundaries and ignores single-page lists", () => {
      expect(resolvePageSwipe(1, 5, 100, 0)).toBeNull();
      expect(resolvePageSwipe(5, 5, -100, 0)).toBeNull();
      expect(resolvePageSwipe(1, 1, -100, 0)).toBeNull();
      expect(resolvePageSwipe(1, 0, -100, 0)).toBeNull();
    });

    it("rejects short or diagonal swipes", () => {
      expect(resolvePageSwipe(2, 5, -(SWIPE_MIN_DISTANCE_PX - 1), 0)).toBeNull();
      expect(resolvePageSwipe(2, 5, SWIPE_MIN_DISTANCE_PX - 1, 0)).toBeNull();
      expect(resolvePageSwipe(2, 5, -70, 50)).toBeNull();
      expect(resolvePageSwipe(2, 5, 64, 40)).toBeNull();
    });
  });
});
