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

function resolveSwipeStep(deltaX: number, deltaY: number): -1 | 0 | 1 {
  if (Math.abs(deltaX) < SWIPE_MIN_DISTANCE_PX) {
    return 0;
  }

  if (Math.abs(deltaX) <= Math.abs(deltaY) * SWIPE_HORIZONTAL_RATIO) {
    return 0;
  }

  // Left swipe advances forward (+1); right swipe goes back (-1).
  return deltaX < 0 ? 1 : -1;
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
  const step = resolveSwipeStep(deltaX, deltaY);
  if (step === 0) {
    return null;
  }

  const currentIndex = tabs.indexOf(activeTab);
  if (currentIndex === -1) {
    return null;
  }

  const nextIndex = currentIndex + step;
  return nextIndex >= 0 && nextIndex < tabs.length ? tabs[nextIndex] : null;
}

/**
 * Resolve horizontal swipe gestures into an adjacent page number (1-indexed),
 * returning null when already at the first/last page or when only one page exists.
 */
export function resolvePageSwipe(
  currentPage: number,
  totalPages: number,
  deltaX: number,
  deltaY: number
): number | null {
  if (totalPages <= 1) {
    return null;
  }

  const step = resolveSwipeStep(deltaX, deltaY);
  if (step === 0) {
    return null;
  }

  const nextPage = currentPage + step;
  return nextPage >= 1 && nextPage <= totalPages ? nextPage : null;
}
