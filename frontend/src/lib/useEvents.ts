"use client";

import { useState, useEffect, useMemo, useCallback, useSyncExternalStore, useRef } from "react";
import type { Audience, EventData, Region } from "../types";
import { formatEventDateTime } from "./dateUtils";
import { isKidFriendly } from "./eventTags";

const ITEMS_PER_PAGE_MOBILE = 6;
const ITEMS_PER_PAGE_DESKTOP = 12;

export type CostFilter = "All" | "Free" | "Paid";

export interface EventFilters {
  sources: string[];
  regions: Region[];
  dates: string[];
  times: string[];
  cost: CostFilter;
  kidFriendly: boolean;
  keyword: string;
}

export interface UseEventsReturn {
  allEvents: EventData[];
  filteredEvents: EventData[];
  paginatedEvents: EventData[];
  isLoading: boolean;
  error: string | null;
  filters: EventFilters;
  toggleSource: (source: string) => void;
  toggleRegion: (region: Region) => void;
  toggleDate: (date: string) => void;
  setDates: (dates: string[]) => void;
  toggleTime: (time: string) => void;
  setCost: (cost: CostFilter) => void;
  toggleKidFriendly: () => void;
  setKidFriendly: (kidFriendly: boolean) => void;
  setKeyword: (keyword: string) => void;
  clearFilters: () => void;
  syncFiltersFromPreferences: (dates: string[], regions: Region[], audience?: Audience) => void;
  activeFilterCount: number;
  currentPage: number;
  totalPages: number;
  setCurrentPage: (p: number) => void;
  itemsPerPage: number;
  refetch: () => void;
}

function useIsMobile(): boolean {
  return useSyncExternalStore(
    (onStoreChange) => {
      if (typeof window === "undefined") return () => {};
      const mq = window.matchMedia("(max-width: 1023px)");
      mq.addEventListener("change", onStoreChange);
      return () => mq.removeEventListener("change", onStoreChange);
    },
    () => (typeof window !== "undefined" ? window.matchMedia("(max-width: 1023px)").matches : false),
    () => false
  );
}

const DEFAULT_FILTERS: EventFilters = {
  sources: [],
  regions: [],
  dates: [],
  times: [],
  cost: "All",
  kidFriendly: false,
  keyword: "",
};

export function useEvents(): UseEventsReturn {
  const [allEvents, setAllEvents] = useState<EventData[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [fetchTick, setFetchTick] = useState(0);

  const [filters, setFilters] = useState<EventFilters>(DEFAULT_FILTERS);
  const [currentPage, setCurrentPage] = useState(1);
  const lastSyncedAudienceRef = useRef<Audience | undefined>(undefined);

  const isMobile = useIsMobile();
  const itemsPerPage = isMobile ? ITEMS_PER_PAGE_MOBILE : ITEMS_PER_PAGE_DESKTOP;

  // Fetch all paginated pages for the two upcoming weekends on mount and fetchTick changes
  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();

    const baseUrl = process.env.NEXT_PUBLIC_API_URL
      ? `${process.env.NEXT_PUBLIC_API_URL.replace(/\/+$/, "")}/api/v2/events`
      : "/api/v2/events";

    const loadAllPages = async () => {
      const MAX_PAGES = 5;
      const PAGE_LIMIT = 200;
      const accumulated: EventData[] = [];
      const seenKeys = new Set<string>();
      let nextToken: string | undefined;

      try {
        for (let page = 0; page < MAX_PAGES; page++) {
          const params = new URLSearchParams({ limit: String(PAGE_LIMIT) });
          if (nextToken) {
            params.set("nextToken", nextToken);
          }

          const separator = baseUrl.includes("?") ? "&" : "?";
          const response = await fetch(`${baseUrl}${separator}${params.toString()}`, {
            signal: controller.signal,
          });
          if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
          }

          const data: {
            success?: boolean;
            events?: EventData[];
            hasMore?: boolean;
            nextToken?: string;
          } = await response.json();

          if (!data.success || !Array.isArray(data.events)) {
            throw new Error("Unexpected response format");
          }

          for (const ev of data.events) {
            const key = `${ev.id ?? ev.url ?? ev.name}::${ev.datetime_start ?? ""}`;
            if (seenKeys.has(key)) continue;
            seenKeys.add(key);
            accumulated.push(ev);
          }

          if (!data.hasMore || !data.nextToken) {
            break;
          }
          nextToken = data.nextToken;
        }

        if (!cancelled) {
          setAllEvents(accumulated);
          setError(null);
        }
      } catch (err: unknown) {
        if (cancelled) return;
        const errorObj = err as { name?: string; message?: string };
        if (errorObj?.name === "AbortError") return;
        setError(errorObj?.message ?? "Failed to load events");
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    };

    void loadAllPages();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [fetchTick]);

  // Apply filters
  const filteredEvents = useMemo(() => {
    return allEvents.filter((e) => {
      // Source filter (empty means match all)
      if (filters.sources.length > 0 && e.source && !filters.sources.includes(e.source)) {
        return false;
      }

      // Region filter (empty means match all)
      if (filters.regions.length > 0 && e.mapped_region && !filters.regions.includes(e.mapped_region as Region)) {
        return false;
      }

      // Date filter (empty means match all)
      if (filters.dates.length > 0 && e.datetime_start) {
        const eventDateStr = formatEventDateTime(e.datetime_start).dateStr;
        if (!filters.dates.includes(eventDateStr)) {
          return false;
        }
      }

      // Cost filter
      if (filters.cost === "Free" && !e.is_free) return false;
      if (filters.cost === "Paid" && e.is_free) return false;

      // Kid-friendly filter
      if (filters.kidFriendly && !isKidFriendly(e)) return false;

      // Time of day filter (based on datetime_start hour)
      if (filters.times.length > 0 && e.datetime_start) {
        const parsed = formatEventDateTime(e.datetime_start);
        const hour = parsed.hour ?? 10;
        let matchesTime = false;
        for (const t of filters.times) {
          if (t === "Morning" && hour >= 5 && hour < 12) matchesTime = true;
          if (t === "Afternoon" && hour >= 12 && hour < 17) matchesTime = true;
          if (t === "Evening" && (hour >= 17 || hour < 5)) matchesTime = true;
        }
        if (!matchesTime) return false;
      }

      // Keyword search
      if (filters.keyword.trim()) {
        const kw = filters.keyword.toLowerCase();
        const haystack = `${e.name} ${e.description} ${e.location_summary}`.toLowerCase();
        if (!haystack.includes(kw)) return false;
      }

      return true;
    });
  }, [allEvents, filters]);

  const totalPages = Math.max(1, Math.ceil(filteredEvents.length / itemsPerPage));

  const paginatedEvents = useMemo(() => {
    const start = (currentPage - 1) * itemsPerPage;
    return filteredEvents.slice(start, start + itemsPerPage);
  }, [filteredEvents, currentPage, itemsPerPage]);

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (filters.sources.length > 0) count++;
    if (filters.regions.length > 0) count++;
    if (filters.dates.length > 0) count++;
    if (filters.times.length > 0) count++;
    if (filters.cost !== "All") count++;
    if (filters.kidFriendly) count++;
    if (filters.keyword.trim()) count++;
    return count;
  }, [filters]);

  const toggleSource = useCallback((source: string) => {
    setCurrentPage(1);
    setFilters((f) => ({
      ...f,
      sources: f.sources.includes(source)
        ? f.sources.filter((s) => s !== source)
        : [...f.sources, source],
    }));
  }, []);

  const toggleRegion = useCallback((region: Region) => {
    setCurrentPage(1);
    setFilters((f) => ({
      ...f,
      regions: f.regions.includes(region)
        ? f.regions.filter((r) => r !== region)
        : [...f.regions, region],
    }));
  }, []);

  const toggleDate = useCallback((date: string) => {
    setCurrentPage(1);
    setFilters((f) => ({
      ...f,
      dates: f.dates.includes(date)
        ? f.dates.filter((d) => d !== date)
        : [...f.dates, date],
    }));
  }, []);

  const setDates = useCallback((dates: string[]) => {
    setCurrentPage(1);
    setFilters((prev) => ({
      ...prev,
      dates,
    }));
  }, []);

  const toggleTime = useCallback((time: string) => {
    setCurrentPage(1);
    setFilters((f) => ({
      ...f,
      times: f.times.includes(time)
        ? f.times.filter((t) => t !== time)
        : [...f.times, time],
    }));
  }, []);

  const setCost = useCallback((cost: CostFilter) => {
    setCurrentPage(1);
    setFilters((f) => ({ ...f, cost }));
  }, []);

  const toggleKidFriendly = useCallback(() => {
    setCurrentPage(1);
    setFilters((f) => ({ ...f, kidFriendly: !f.kidFriendly }));
  }, []);

  const setKidFriendly = useCallback((kidFriendly: boolean) => {
    setCurrentPage(1);
    setFilters((f) => ({ ...f, kidFriendly }));
  }, []);

  const setKeyword = useCallback((keyword: string) => {
    setCurrentPage(1);
    setFilters((f) => ({ ...f, keyword }));
  }, []);

  const clearFilters = useCallback(() => {
    setCurrentPage(1);
    setFilters(DEFAULT_FILTERS);
  }, []);

  const refetch = useCallback(() => {
    setIsLoading(true);
    setError(null);
    setFetchTick((t) => t + 1);
  }, []);

  const syncFiltersFromPreferences = useCallback((dates: string[], regions: Region[], audience?: Audience) => {
    setCurrentPage(1);
    const audienceChanged = audience !== undefined && audience !== lastSyncedAudienceRef.current;
    if (audience !== undefined) {
      lastSyncedAudienceRef.current = audience;
    }
    setFilters((f) => ({
      ...f,
      dates,
      regions,
      // Only overwrite manual kid-friendly choice when the user changes audience preference
      kidFriendly: audienceChanged ? audience === "Family" : f.kidFriendly,
    }));
  }, []);

  return {
    allEvents,
    filteredEvents,
    paginatedEvents,
    isLoading,
    error,
    filters,
    toggleSource,
    toggleRegion,
    toggleDate,
    setDates,
    toggleTime,
    setCost,
    toggleKidFriendly,
    setKidFriendly,
    setKeyword,
    clearFilters,
    syncFiltersFromPreferences,
    activeFilterCount,
    currentPage,
    totalPages,
    setCurrentPage,
    itemsPerPage,
    refetch,
  };
}
