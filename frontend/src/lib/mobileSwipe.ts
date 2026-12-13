export const SWIPE_EDGE_GUARD_PX = 24;
export const SWIPE_MIN_DISTANCE_PX = 60;
export const SWIPE_HORIZONTAL_RATIO = 1.6;

/**
 * Ignore tab swipes near screen edges (preserves iOS Safari back/forward gestures)
 * or inside horizontally scrollable strips and interactive form controls.
 */
export function shouldIgnoreSwipeStart(
  clientX: number,
  viewportWidth: number,
  target: EventTarget | null
): boolean {
  if (clientX < SWIPE_EDGE_GUARD_PX || clientX > viewportWidth - SWIPE_EDGE_GUARD_PX) {
    return true;
  }

  if (typeof Element !== "undefined" && target instanceof Element) {
    if (target.closest('[data-no-tab-swipe="true"], input, textarea, select')) {
      return true;
    }
  }

  return false;
}

/**
 * Resolve horizontal swipe gestures into an adjacent tab target when the gesture
 * exceeds the distance and horizontal-dominance thresholds.
 */
export function resolveTabSwipe<T extends string>(
  tabs: readonly T[],
  activeTab: T,
  deltaX: number,
  deltaY: number
): T | null {
  if (Math.abs(deltaX) < SWIPE_MIN_DISTANCE_PX) {
    return null;
  }

  if (Math.abs(deltaX) <= Math.abs(deltaY) * SWIPE_HORIZONTAL_RATIO) {
    return null;
  }

  const currentIndex = tabs.indexOf(activeTab);
  if (currentIndex === -1) {
    return null;
  }

  if (deltaX < 0 && currentIndex < tabs.length - 1) {
    return tabs[currentIndex + 1];
  }

  if (deltaX > 0 && currentIndex > 0) {
    return tabs[currentIndex - 1];
  }

  return null;
}
