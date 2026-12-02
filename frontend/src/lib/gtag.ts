/**
 * Google Analytics 4 (GA4) Utility
 */

export const GA_MEASUREMENT_ID = process.env.NEXT_PUBLIC_GA_ID || "";

const PROJECT_ID = "weekend_planner";

declare global {
  interface Window {
    gtag?: (...args: unknown[]) => void;
  }
}

/**
 * Log a custom event to GA4
 * @param action - Event name
 * @param params - Additional event parameters
 */
export const trackEvent = (action: string, params: Record<string, unknown> = {}) => {
  if (typeof window !== "undefined" && typeof window.gtag === "function") {
    window.gtag("event", action, {
      project_id: PROJECT_ID,
      ...params,
    });
  }
};

/**
 * Log itinerary generation
 */
export const trackGenerateItinerary = (region: string) => {
  trackEvent("generate_itinerary", {
    region,
  });
};

/**
 * Log event interaction (e.g. swap event)
 */
export const trackEventSwap = (eventName: string) => {
  trackEvent("event_swap", {
    item_name: eventName,
  });
};
