"use client";

import React, { useState, useEffect, useRef, useCallback, useSyncExternalStore } from "react";
import {
  Search,
  MapPin,
  Clock,
  Tag,
  ChevronDown,
  Check,
  Plus,
  ArrowRightLeft,
  ExternalLink,
  SlidersHorizontal,
  X,
  RotateCcw,
  SearchX,
  Baby,
  CloudRain,
  LayoutList,
  LayoutGrid
} from "lucide-react";
import type { EventData, Region, SelectedDate, DayPlan, WeatherForecast } from "../../types";
import { regionOptions } from "../../lib/constants";
import { getSourceShortLabel, getSourceColor, getSourceHoverColor } from "../../lib/sourceUtils";
import { formatEventDateTime } from "../../lib/dateUtils";
import { isKidFriendly, isLikelyOutdoor, isRainyForecast } from "../../lib/eventTags";
import { shouldIgnoreSwipeStart, resolvePageSwipe } from "../../lib/mobileSwipe";
import type { useEvents, CostFilter } from "../../lib/useEvents";
import type { usePlanner } from "../../lib/usePlanner";
import { useDialogA11y } from "../../lib/useDialogA11y";

const MOBILE_VIEW_STORAGE_KEY = "akl_events_mobile_view";
const MOBILE_VIEW_EVENT = "akl-events-mobile-view-change";
let fallbackMobileView: "list" | "grid" = "list";

function subscribeMobileView(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => callback();
  window.addEventListener("storage", handler);
  window.addEventListener(MOBILE_VIEW_EVENT, handler);
  return () => {
    window.removeEventListener("storage", handler);
    window.removeEventListener(MOBILE_VIEW_EVENT, handler);
  };
}

function getMobileViewSnapshot(): "list" | "grid" {
  try {
    const saved = window.localStorage.getItem(MOBILE_VIEW_STORAGE_KEY);
    return saved === "grid" || saved === "list" ? saved : fallbackMobileView;
  } catch {
    return fallbackMobileView;
  }
}

function getMobileViewServerSnapshot(): "list" | "grid" {
  return "list";
}

interface EventsPanelProps {
  eventsState: ReturnType<typeof useEvents>;
  plannerState: ReturnType<typeof usePlanner>;
}

export default function EventsPanel({ eventsState, plannerState }: EventsPanelProps) {
  const {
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
    setKeyword,
    clearFilters,
    currentPage,
    totalPages,
    setCurrentPage,
    syncFiltersFromPreferences,
    activeFilterCount
  } = eventsState;

  const {
    itinerary,
    swappingSlot,
    setSwappingSlot,
    handleSelectEvent,
    handleManualAdd,
    selectedDates,
    availableDates,
    region: preferenceRegions,
    audience,
    weatherForecast,
  } = plannerState;

  const allAvailableDates = [
    ...(availableDates?.thisWeekend || []),
    ...(availableDates?.nextWeekend || [])
  ];

  // Auto-sync initial filters when preference changes
  useEffect(() => {
    const datesStr = selectedDates.map((d: SelectedDate) => d.date);
    syncFiltersFromPreferences(datesStr, preferenceRegions, audience);
  }, [selectedDates, preferenceRegions, audience, syncFiltersFromPreferences]);

  // Auto-filter events when a timeline slot is selected for swapping
  useEffect(() => {
    if (swappingSlot && itinerary) {
      const targetDay = itinerary[swappingSlot.dayIdx];
      if (targetDay && targetDay.date) {
        setDates([targetDay.date]);
      }
    }
  }, [swappingSlot, itinerary, setDates]);

  // Dropdown open states for Desktop
  const [openDropdown, setOpenDropdown] = useState<string | null>(null);

  // Mobile Filter Drawer State & accessibility dialog lifecycle
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);
  const mobileFilterSheetRef = useRef<HTMLDivElement>(null);
  const closeMobileFilter = useCallback(() => setMobileFilterOpen(false), []);
  useDialogA11y(mobileFilterOpen, closeMobileFilter, mobileFilterSheetRef);

  // Pagination edit states
  const [isEditingPage, setIsEditingPage] = useState(false);
  const [pageInputStr, setPageInputStr] = useState<string>("");

  // Mobile (< sm) 1-column list vs 2-column grid view preference, synced without SSR mismatch
  const mobileViewMode = useSyncExternalStore(
    subscribeMobileView,
    getMobileViewSnapshot,
    getMobileViewServerSnapshot
  );

  const toggleMobileViewMode = () => {
    const next = mobileViewMode === "list" ? "grid" : "list";
    fallbackMobileView = next;
    try {
      window.localStorage.setItem(MOBILE_VIEW_STORAGE_KEY, next);
    } catch {
      // Ignore storage write errors in restricted mobile webviews
    }
    window.dispatchEvent(new Event(MOBILE_VIEW_EVENT));
  };

  const toggleDropdown = (name: string) => {
    setOpenDropdown(prev => (prev === name ? null : name));
  };

  // Scrollable events list ref for resetting scroll on page navigation and swipe pagination
  const listContainerRef = useRef<HTMLDivElement>(null);
  const listTouchStartRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    listContainerRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  }, [currentPage]);

  const handleListTouchStart = (e: React.TouchEvent) => {
    if (totalPages <= 1) {
      listTouchStartRef.current = null;
      return;
    }
    const touch = e.touches[0];
    if (shouldIgnoreSwipeStart(touch.clientX, window.innerWidth, e.target)) {
      listTouchStartRef.current = null;
      return;
    }
    listTouchStartRef.current = { x: touch.clientX, y: touch.clientY };
  };

  const handleListTouchEnd = (e: React.TouchEvent) => {
    if (!listTouchStartRef.current) return;
    const deltaX = e.changedTouches[0].clientX - listTouchStartRef.current.x;
    const deltaY = e.changedTouches[0].clientY - listTouchStartRef.current.y;
    listTouchStartRef.current = null;

    const nextPage = resolvePageSwipe(currentPage, totalPages, deltaX, deltaY);
    if (nextPage !== null) {
      setCurrentPage(nextPage);
    }
  };

  const isCompactGrid = mobileViewMode === "grid";

  // Close dropdowns on click outside (Desktop)
  const filtersRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (filtersRef.current && !filtersRef.current.contains(event.target as Node)) {
        setOpenDropdown(null);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const sourcesList = [
    { value: "eventfinda", label: "Eventfinda" },
    { value: "ourauckland-surface", label: "OurAuckland" },
    { value: "aucklandforkids", label: "Auckland for Kids" },
  ];

  const timesList = ["Morning", "Afternoon", "Evening"];
  const costList: ("All" | "Free" | "Paid")[] = ["All", "Free", "Paid"];

  const isEventInItinerary = (eventId: string) => {
    if (!itinerary) return false;
    return (itinerary as DayPlan[]).some((day: DayPlan) =>
      day.timeSlots.some(slot =>
        slot.activities.some(act => String(act.eventId) === String(eventId))
      )
    );
  };

  return (
    <div className="flex flex-col h-full bg-white/40 dark:bg-slate-900/40 backdrop-blur-xl border border-white/20 dark:border-white/10 rounded-2xl overflow-hidden shadow-xl">
      {/* Swap Guidance Banner */}
      {swappingSlot && (
        <div className="bg-gradient-to-r from-blue-600 via-indigo-600 to-blue-500 text-white px-3 py-2 text-xs flex items-center justify-between shadow-md shrink-0 animate-fadeIn">
          <div className="flex items-center gap-2 font-medium min-w-0">
            <ArrowRightLeft size={14} className="shrink-0" />
            <span className="truncate">Select an event to replace in your timeline</span>
          </div>
          {setSwappingSlot && (
            <button
              onClick={() => setSwappingSlot(null)}
              className="ml-2 px-2 py-0.5 rounded bg-white/20 hover:bg-white/30 text-white text-[11px] font-bold transition-colors cursor-pointer shrink-0"
            >
              Cancel
            </button>
          )}
        </div>
      )}

      {/* Header - Desktop Only (Hidden on Mobile to maximize event viewport) */}
      <div className="hidden md:block p-4 border-b border-gray-100 dark:border-white/5 bg-white/20 dark:bg-slate-900/20 shrink-0">
        <h2 className="text-base font-bold text-gray-800 dark:text-white flex items-center gap-2">
          <Tag className="text-blue-500" size={18} />
          Explore Events in Auckland
        </h2>
        <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5">
          Browse and add curated weekend events directly to your timeline.
        </p>
      </div>

      {/* Filter Section */}
      <div ref={filtersRef} className="p-2.5 md:p-3 bg-white/10 dark:bg-slate-900/10 border-b border-gray-100 dark:border-white/5 shrink-0">
        {/* ===== Mobile Filter Bar (< md): Single Row (Search + Filter Drawer Button) ===== */}
        <div className="md:hidden flex flex-col gap-1.5">
          <div className="flex items-center gap-2">
            {/* Search Input */}
            <div className="relative flex-1">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400 dark:text-gray-500" size={14} />
              <input
                type="text"
                placeholder="Search events..."
                value={filters.keyword}
                onChange={(e) => setKeyword(e.target.value)}
                className="w-full pl-8 pr-8 py-2 rounded-xl border border-gray-200 dark:border-white/10 bg-white/60 dark:bg-slate-900/60 text-base md:text-xs text-gray-700 dark:text-gray-200 placeholder-gray-400 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
              {filters.keyword && (
                <button
                  type="button"
                  onClick={() => setKeyword("")}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
                >
                  <X size={12} />
                </button>
              )}
            </div>

            {/* Mobile Layout Toggle Button (< sm only) */}
            <button
              type="button"
              onClick={toggleMobileViewMode}
              aria-pressed={isCompactGrid}
              aria-label={isCompactGrid ? "Switch to 1-column list view" : "Switch to 2-column grid view"}
              title={isCompactGrid ? "1-column list" : "2-column grid"}
              className={`sm:hidden min-w-9 min-h-9 flex items-center justify-center rounded-xl border transition-all cursor-pointer shrink-0 ${
                isCompactGrid
                  ? "bg-blue-50 dark:bg-blue-500/20 border-blue-200 dark:border-blue-500/30 text-blue-600 dark:text-blue-300"
                  : "bg-white/60 dark:bg-slate-900/60 border-gray-200 dark:border-white/10 text-gray-600 dark:text-gray-300 hover:bg-white dark:hover:bg-slate-800"
              }`}
            >
              {isCompactGrid ? <LayoutList size={15} /> : <LayoutGrid size={15} />}
            </button>

            {/* Filter Drawer Trigger Button */}
            <button
              onClick={() => setMobileFilterOpen(true)}
              className={`min-h-9 flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition-all cursor-pointer shrink-0 ${
                activeFilterCount > 0
                  ? "bg-blue-500 text-white border-blue-500 shadow-sm"
                  : "bg-white/60 dark:bg-slate-900/60 border-gray-200 dark:border-white/10 text-gray-700 dark:text-gray-300 hover:bg-white dark:hover:bg-slate-800"
              }`}
            >
              <SlidersHorizontal size={13} />
              <span>Filters</span>
              {activeFilterCount > 0 && (
                <span className="w-4 h-4 rounded-full bg-white text-blue-600 text-[10px] font-bold flex items-center justify-center">
                  {activeFilterCount}
                </span>
              )}
            </button>
          </div>

          {/* Active Filter Chips scrollable row on mobile */}
          {activeFilterCount > 0 && (
            <div
              data-no-tab-swipe="true"
              className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 text-[10px]"
            >
              <span className="text-gray-400 dark:text-gray-500 shrink-0 font-medium">Active:</span>
              {filters.regions.map((r: Region) => (
                <button
                  key={r}
                  onClick={() => toggleRegion(r)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-300 border border-blue-200 dark:border-blue-800/40 shrink-0"
                >
                  <span>{r}</span>
                  <X size={10} />
                </button>
              ))}
              {filters.dates.map((d: string) => (
                <button
                  key={d}
                  onClick={() => toggleDate(d)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-300 border border-blue-200 dark:border-blue-800/40 shrink-0"
                >
                  <span>{d.slice(5).replace("-", "/")}</span>
                  <X size={10} />
                </button>
              ))}
              {filters.sources.map((s: string) => (
                <button
                  key={s}
                  onClick={() => toggleSource(s)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-300 border border-blue-200 dark:border-blue-800/40 shrink-0"
                >
                  <span>{getSourceShortLabel(s)}</span>
                  <X size={10} />
                </button>
              ))}
              {filters.cost !== "All" && (
                <button
                  onClick={() => setCost("All")}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-300 border border-blue-200 dark:border-blue-800/40 shrink-0"
                >
                  <span>{filters.cost}</span>
                  <X size={10} />
                </button>
              )}
              {filters.kidFriendly && (
                <button
                  type="button"
                  onClick={toggleKidFriendly}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800/40 shrink-0"
                >
                  <Baby size={10} />
                  <span>Kid-friendly</span>
                  <X size={10} />
                </button>
              )}
              {filters.times.map((t: string) => (
                <button
                  key={t}
                  onClick={() => toggleTime(t)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-300 border border-blue-200 dark:border-blue-800/40 shrink-0"
                >
                  <span>{t}</span>
                  <X size={10} />
                </button>
              ))}
              <button
                onClick={clearFilters}
                className="text-red-500 hover:text-red-600 underline font-semibold shrink-0 ml-1"
              >
                Clear all
              </button>
            </div>
          )}
        </div>

        {/* ===== Desktop Filter Row (md+): Grid Layout ===== */}
        <div className="hidden md:block space-y-2">
          <div className="grid grid-cols-12 gap-1.5 lg:gap-2">
            {/* Keyword Search */}
            <div className="relative col-span-12 lg:col-span-3">
              <Search className="absolute left-3 top-2.5 text-gray-400 dark:text-gray-500" size={14} />
              <input
                type="text"
                placeholder="Search events..."
                value={filters.keyword}
                onChange={(e) => setKeyword(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 rounded-xl border border-gray-200 dark:border-white/10 bg-white/50 dark:bg-slate-900/50 text-xs text-gray-700 dark:text-gray-200 placeholder-gray-400 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>

            {/* Region Dropdown */}
            <div className="relative col-span-6 sm:col-span-3 lg:col-span-2">
              <button
                onClick={() => toggleDropdown("region")}
                className="w-full flex items-center justify-between px-3 py-1.5 rounded-xl border border-gray-200 dark:border-white/10 bg-white/50 dark:bg-slate-900/50 text-xs text-gray-600 dark:text-gray-300 hover:bg-white/80 dark:hover:bg-slate-900/80 transition-colors cursor-pointer"
              >
                <span className="truncate">
                  {filters.regions.length === 0 ? "All Regions" : `${filters.regions.length} Regions`}
                </span>
                <ChevronDown size={12} className="text-gray-400" />
              </button>
              {openDropdown === "region" && (
                <div className="absolute left-0 mt-1 w-52 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl border border-gray-100 dark:border-white/10 rounded-xl shadow-xl p-2 space-y-1">
                  {regionOptions.map((r: Region) => (
                    <label key={r} className="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-gray-50 dark:hover:bg-white/5 text-xs text-gray-600 dark:text-gray-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={filters.regions.includes(r)}
                        onChange={() => toggleRegion(r)}
                        className="rounded text-blue-500 focus:ring-blue-400 w-3.5 h-3.5"
                      />
                      {r}
                    </label>
                  ))}
                </div>
              )}
            </div>

            {/* Date Dropdown */}
            <div className="relative col-span-6 sm:col-span-3 lg:col-span-2">
              <button
                onClick={() => toggleDropdown("date")}
                className="w-full flex items-center justify-between px-3 py-1.5 rounded-xl border border-gray-200 dark:border-white/10 bg-white/50 dark:bg-slate-900/50 text-xs text-gray-600 dark:text-gray-300 hover:bg-white/80 dark:hover:bg-slate-900/80 transition-colors cursor-pointer"
              >
                <span className="truncate">
                  {filters.dates.length === 0 ? "All Dates" : `${filters.dates.length} Dates`}
                </span>
                <ChevronDown size={12} className="text-gray-400" />
              </button>
              {openDropdown === "date" && (
                <div className="absolute right-0 lg:left-0 mt-1 w-52 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl border border-gray-100 dark:border-white/10 rounded-xl shadow-xl p-2 space-y-1">
                  {allAvailableDates.map((d: SelectedDate) => (
                    <label key={d.date} className="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-gray-50 dark:hover:bg-white/5 text-xs text-gray-600 dark:text-gray-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={filters.dates.includes(d.date)}
                        onChange={() => toggleDate(d.date)}
                        className="rounded text-blue-500 focus:ring-blue-400 w-3.5 h-3.5"
                      />
                      <span className="flex flex-col leading-tight">
                        <span>{d.dayName} ({d.label})</span>
                        {d.holidayName && (
                          <span className="text-[9px] font-semibold text-rose-600 dark:text-rose-400">
                            🎉 {d.holidayName}
                          </span>
                        )}
                      </span>
                    </label>
                  ))}
                  {allAvailableDates.length === 0 && (
                    <div className="text-[10px] text-gray-400 p-2 text-center">No dates available</div>
                  )}
                </div>
              )}
            </div>

            {/* Source Dropdown */}
            <div className="relative col-span-4 lg:col-span-2">
              <button
                onClick={() => toggleDropdown("source")}
                className="w-full flex items-center justify-between px-3 py-1.5 rounded-xl border border-gray-200 dark:border-white/10 bg-white/50 dark:bg-slate-900/50 text-xs text-gray-600 dark:text-gray-300 hover:bg-white/80 dark:hover:bg-slate-900/80 transition-colors cursor-pointer"
              >
                <span className="truncate">
                  {filters.sources.length === 0 ? "All Sources" : `${filters.sources.length} Sources`}
                </span>
                <ChevronDown size={12} className="text-gray-400" />
              </button>
              {openDropdown === "source" && (
                <div className="absolute left-0 mt-1 w-52 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl border border-gray-100 dark:border-white/10 rounded-xl shadow-xl p-2 space-y-1">
                  {sourcesList.map((src) => (
                    <label key={src.value} className="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-gray-50 dark:hover:bg-white/5 text-xs text-gray-600 dark:text-gray-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={filters.sources.includes(src.value)}
                        onChange={() => toggleSource(src.value)}
                        className="rounded text-blue-500 focus:ring-blue-400 w-3.5 h-3.5"
                      />
                      {src.label}
                    </label>
                  ))}
                </div>
              )}
            </div>

            {/* Cost Select */}
            <div className="relative col-span-4 lg:col-span-1.5">
              <select
                value={filters.cost}
                onChange={(e) => setCost(e.target.value as CostFilter)}
                className="w-full px-2 py-1.5 rounded-xl border border-gray-200 dark:border-white/10 bg-white/50 dark:bg-slate-900/50 text-xs text-gray-600 dark:text-gray-300 focus:outline-none appearance-none cursor-pointer"
              >
                {costList.map((c) => (
                  <option key={c} value={c}>{c === "All" ? "Price" : c}</option>
                ))}
              </select>
              <ChevronDown size={12} className="absolute right-2.5 top-2.5 text-gray-400 pointer-events-none" />
            </div>

            {/* Time Dropdown */}
            <div className="relative col-span-4 lg:col-span-1.5">
              <button
                onClick={() => toggleDropdown("time")}
                className="w-full flex items-center justify-between px-2 py-1.5 rounded-xl border border-gray-200 dark:border-white/10 bg-white/50 dark:bg-slate-900/50 text-xs text-gray-600 dark:text-gray-300 hover:bg-white/80 dark:hover:bg-slate-900/80 transition-colors cursor-pointer"
              >
                <span className="truncate">
                  {filters.times.length === 0 ? "Time" : `${filters.times.length} Time`}
                </span>
                <ChevronDown size={12} className="text-gray-400" />
              </button>
              {openDropdown === "time" && (
                <div className="absolute right-0 mt-1 w-40 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl border border-gray-100 dark:border-white/10 rounded-xl shadow-xl p-2 space-y-1">
                  {timesList.map((t) => (
                    <label key={t} className="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-gray-50 dark:hover:bg-white/5 text-xs text-gray-600 dark:text-gray-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={filters.times.includes(t)}
                        onChange={() => toggleTime(t)}
                        className="rounded text-blue-500 focus:ring-blue-400 w-3.5 h-3.5"
                      />
                      {t}
                    </label>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Desktop Summary Bar (Count + Kid-friendly Quick Toggle + Clear Filters) */}
          <div className="flex items-center justify-between pt-1 text-[11px] text-gray-500 dark:text-gray-400">
            <div className="flex items-center gap-2.5">
              <span>
                Showing <strong className="text-gray-700 dark:text-gray-200">{filteredEvents.length}</strong> events
              </span>
              <button
                type="button"
                onClick={toggleKidFriendly}
                aria-pressed={filters.kidFriendly}
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-[11px] font-semibold transition-all cursor-pointer ${
                  filters.kidFriendly
                    ? "bg-amber-500 text-white border-amber-500 shadow-sm"
                    : "bg-white/60 dark:bg-slate-900/60 border-gray-200 dark:border-white/10 text-gray-600 dark:text-gray-300 hover:bg-amber-50 dark:hover:bg-amber-950/30 hover:border-amber-300"
                }`}
              >
                <Baby size={12} />
                <span>Kid-friendly</span>
              </button>
            </div>
            {activeFilterCount > 0 && (
              <button
                onClick={clearFilters}
                className="flex items-center gap-1 text-[11px] font-semibold text-red-500 hover:text-red-600 hover:underline transition-all cursor-pointer"
              >
                <RotateCcw size={11} />
                <span>Reset all filters ({activeFilterCount})</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* ===== Mobile Filter Bottom Sheet / Modal ===== */}
      {mobileFilterOpen && (
        <div className="md:hidden fixed inset-0 z-50 flex flex-col justify-end">
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-sm transition-opacity"
            onClick={() => setMobileFilterOpen(false)}
          />

          {/* Bottom Sheet Card */}
          <div
            ref={mobileFilterSheetRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-labelledby="mobile-filter-title"
            className="relative bg-white dark:bg-slate-900 border-t border-gray-100 dark:border-white/10 rounded-t-3xl shadow-2xl p-4 pb-0 max-h-[85dvh] flex flex-col z-10 animate-slide-up focus:outline-none"
          >
            {/* Drag Handle */}
            <div className="w-10 h-1 rounded-full bg-gray-300 dark:bg-white/20 mx-auto mb-3 shrink-0" />

            {/* Header */}
            <div className="flex items-center justify-between pb-3 border-b border-gray-100 dark:border-white/10">
              <div id="mobile-filter-title" className="flex items-center gap-2 font-bold text-gray-800 dark:text-white text-sm">
                <SlidersHorizontal size={16} className="text-blue-500" />
                <span>Filter Events</span>
              </div>
              <div className="flex items-center gap-3">
                {activeFilterCount > 0 && (
                  <button
                    onClick={clearFilters}
                    className="text-xs text-red-500 font-semibold hover:underline"
                  >
                    Reset
                  </button>
                )}
                <button
                  type="button"
                  onClick={closeMobileFilter}
                  aria-label="Close filters"
                  className="min-w-9 min-h-9 flex items-center justify-center rounded-full text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* Scrollable Filters Content */}
            <div className="flex-1 overflow-y-auto py-3 space-y-4 text-xs">
              {/* Kid-friendly Quick Filter */}
              <div>
                <label className="font-bold text-gray-700 dark:text-gray-300 mb-1.5 block">
                  Audience
                </label>
                <button
                  type="button"
                  onClick={toggleKidFriendly}
                  aria-pressed={filters.kidFriendly}
                  className={`w-full flex items-center justify-center gap-1.5 py-2 rounded-xl border text-xs font-medium transition-all ${
                    filters.kidFriendly
                      ? "bg-amber-500 text-white border-amber-500 shadow-sm"
                      : "bg-gray-50 dark:bg-slate-800/60 border-gray-200 dark:border-white/5 text-gray-700 dark:text-gray-300"
                  }`}
                >
                  <Baby size={14} />
                  <span>Kid-friendly events only</span>
                </button>
              </div>

              {/* Regions */}
              <div>
                <label className="font-bold text-gray-700 dark:text-gray-300 mb-1.5 block">
                  Region
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  {regionOptions.map((r: Region) => {
                    const isSelected = filters.regions.includes(r);
                    return (
                      <button
                        key={r}
                        onClick={() => toggleRegion(r)}
                        className={`px-2.5 py-2 rounded-xl text-left border text-xs font-medium transition-all ${
                          isSelected
                            ? "bg-blue-500 text-white border-blue-500 shadow-sm"
                            : "bg-gray-50 dark:bg-slate-800/60 border-gray-200 dark:border-white/5 text-gray-700 dark:text-gray-300"
                        }`}
                      >
                        {r}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Dates */}
              <div>
                <label className="font-bold text-gray-700 dark:text-gray-300 mb-1.5 block">
                  Date
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  {allAvailableDates.map((d: SelectedDate) => {
                    const isSelected = filters.dates.includes(d.date);
                    return (
                      <button
                        key={d.date}
                        onClick={() => toggleDate(d.date)}
                        className={`px-2.5 py-2 rounded-xl text-left border text-xs font-medium transition-all ${
                          isSelected
                            ? "bg-blue-500 text-white border-blue-500 shadow-sm"
                            : "bg-gray-50 dark:bg-slate-800/60 border-gray-200 dark:border-white/5 text-gray-700 dark:text-gray-300"
                        }`}
                      >
                        <div>{d.dayName} ({d.label})</div>
                        {d.holidayName && (
                          <div className={`text-[10px] font-semibold mt-0.5 ${isSelected ? "text-amber-100" : "text-rose-600 dark:text-rose-400"}`}>
                            🎉 {d.holidayName}
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Cost / Price */}
              <div>
                <label className="font-bold text-gray-700 dark:text-gray-300 mb-1.5 block">
                  Price
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {costList.map((c) => {
                    const isSelected = filters.cost === c;
                    return (
                      <button
                        key={c}
                        onClick={() => setCost(c)}
                        className={`py-2 rounded-xl text-center border text-xs font-medium transition-all ${
                          isSelected
                            ? "bg-blue-500 text-white border-blue-500 shadow-sm"
                            : "bg-gray-50 dark:bg-slate-800/60 border-gray-200 dark:border-white/5 text-gray-700 dark:text-gray-300"
                        }`}
                      >
                        {c === "All" ? "Any Price" : c}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Time of Day */}
              <div>
                <label className="font-bold text-gray-700 dark:text-gray-300 mb-1.5 block">
                  Time of Day
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {timesList.map((t) => {
                    const isSelected = filters.times.includes(t);
                    return (
                      <button
                        key={t}
                        onClick={() => toggleTime(t)}
                        className={`py-2 rounded-xl text-center border text-xs font-medium transition-all ${
                          isSelected
                            ? "bg-blue-500 text-white border-blue-500 shadow-sm"
                            : "bg-gray-50 dark:bg-slate-800/60 border-gray-200 dark:border-white/5 text-gray-700 dark:text-gray-300"
                        }`}
                      >
                        {t}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Sources */}
              <div>
                <label className="font-bold text-gray-700 dark:text-gray-300 mb-1.5 block">
                  Source Platforms
                </label>
                <div className="grid grid-cols-1 gap-1.5">
                  {sourcesList.map((src) => {
                    const isSelected = filters.sources.includes(src.value);
                    return (
                      <button
                        key={src.value}
                        onClick={() => toggleSource(src.value)}
                        className={`px-3 py-2 rounded-xl text-left border text-xs font-medium transition-all ${
                          isSelected
                            ? "bg-blue-500 text-white border-blue-500 shadow-sm"
                            : "bg-gray-50 dark:bg-slate-800/60 border-gray-200 dark:border-white/5 text-gray-700 dark:text-gray-300"
                        }`}
                      >
                        {src.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Bottom Sheet Footer */}
            <div className="pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] border-t border-gray-100 dark:border-white/10">
              <button
                onClick={closeMobileFilter}
                className="w-full min-h-11 py-2.5 rounded-xl bg-gradient-to-r from-blue-500 to-indigo-600 text-white font-bold text-xs shadow-md active:scale-[0.99] transition-transform"
              >
                Show {filteredEvents.length} Events
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Events Grid Area */}
      <div
        ref={listContainerRef}
        onTouchStart={handleListTouchStart}
        onTouchEnd={handleListTouchEnd}
        className="flex-1 overflow-y-auto p-2.5 md:p-4 min-h-0 custom-scrollbar"
      >
        {isLoading ? (
          // Skeleton loader
          <div className={`grid ${isCompactGrid ? "grid-cols-2 gap-2" : "grid-cols-1 sm:grid-cols-2 gap-2.5"} lg:grid-cols-3 md:gap-3`}>
            {[...Array(6)].map((_, i) => (
              <div
                key={i}
                className={`sm:h-60 rounded-xl bg-gray-50 dark:bg-white/5 border border-gray-100 dark:border-white/5 justify-between animate-pulse ${
                  isCompactGrid
                    ? "p-2 sm:p-3 flex flex-col gap-0"
                    : "p-2.5 sm:p-3 flex flex-row sm:flex-col gap-2.5 sm:gap-0"
                }`}
              >
                <div
                  className={
                    isCompactGrid
                      ? "w-full h-24 md:h-28 shrink-0 rounded-lg bg-gray-200 dark:bg-slate-800"
                      : "w-28 sm:w-full h-24 md:h-28 shrink-0 rounded-lg bg-gray-200 dark:bg-slate-800"
                  }
                ></div>
                <div className="space-y-2 py-1 sm:py-2 flex-1 flex flex-col justify-between">
                  <div className="space-y-2">
                    <div className="h-3 w-1/3 bg-gray-200 dark:bg-slate-800 rounded"></div>
                    <div className="h-4 w-5/6 bg-gray-200 dark:bg-slate-800 rounded"></div>
                    <div className="h-3 w-2/3 bg-gray-200 dark:bg-slate-800 rounded"></div>
                  </div>
                  <div className="h-7 w-full bg-gray-200 dark:bg-slate-800 rounded"></div>
                </div>
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="h-full flex flex-col items-center justify-center p-6 text-center text-gray-500">
            <p className="text-sm font-semibold text-red-500 mb-1">Failed to load events</p>
            <p className="text-xs">{error}</p>
          </div>
        ) : paginatedEvents.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center p-6 text-center text-gray-500">
            <SearchX className="w-10 h-10 text-gray-300 dark:text-gray-600 mb-3" />
            <p className="text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">No matching events found</p>
            <p className="text-xs text-gray-400 mb-3">Try adjusting your filters or search keywords.</p>
            {activeFilterCount > 0 && (
              <button
                onClick={clearFilters}
                className="px-3 py-1.5 rounded-xl bg-blue-500 text-white text-xs font-semibold hover:bg-blue-600 transition-colors shadow-sm"
              >
                Clear all filters
              </button>
            )}
          </div>
        ) : (
          <div className={`grid ${isCompactGrid ? "grid-cols-2 gap-2" : "grid-cols-1 sm:grid-cols-2 gap-2.5"} lg:grid-cols-3 md:gap-3`}>
            {paginatedEvents.map((event: EventData) => {
              const inTimeline = isEventInItinerary(event.id);
              const kidFriendly = isKidFriendly(event);
              const eventParsed = formatEventDateTime(event.datetime_start);
              const dayForecast = eventParsed.dateStr
                ? weatherForecast.find((f: WeatherForecast) => f.date === eventParsed.dateStr)
                : undefined;
              const outdoorRainHint = isRainyForecast(dayForecast) && isLikelyOutdoor(event);
              return (
                <div
                  key={event.id}
                  className={`group flex justify-between rounded-xl bg-white/70 dark:bg-slate-900/60 border transition-all duration-200 hover:shadow-md sm:hover:scale-[1.01] ${
                    isCompactGrid ? "flex-col" : "flex-row sm:flex-col"
                  } ${
                    inTimeline
                      ? "border-emerald-500/40 bg-emerald-50/15 dark:bg-emerald-950/10 shadow-sm"
                      : "border-gray-100 dark:border-white/5 shadow-sm"
                  }`}
                >
                  {/* Event Media */}
                  <div
                    className={`shrink-0 relative overflow-hidden bg-gradient-to-br from-blue-500/10 to-purple-500/10 flex items-center justify-center ${
                      isCompactGrid
                        ? "w-full h-24 sm:h-28 rounded-t-xl"
                        : "w-28 sm:w-full min-h-[112px] sm:h-28 rounded-l-xl sm:rounded-l-none sm:rounded-t-xl"
                    }`}
                  >
                    {(event.image_url || event.source_image_url) ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={event.image_url || event.source_image_url}
                        alt={event.name}
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                        onError={(e) => {
                          if (event.source_image_url && e.currentTarget.src !== event.source_image_url) {
                            e.currentTarget.src = event.source_image_url;
                          } else {
                            e.currentTarget.style.display = 'none';
                          }
                        }}
                      />
                    ) : (
                      <Tag className="text-blue-500/30" size={24} />
                    )}

                    {/* Source pill (desktop/sm card overlay; footer shows source link on mobile) */}
                    <div className="hidden sm:block absolute top-2 left-2 px-1.5 py-0.5 rounded-md bg-black/40 backdrop-blur-md text-[9px] font-bold text-white uppercase tracking-wider">
                      {getSourceShortLabel(event.source || "")}
                    </div>

                    {/* Free/Paid Badge */}
                    <div className={`absolute top-1.5 left-1.5 sm:left-auto sm:top-2 sm:right-2 px-1.5 py-0.5 rounded-md text-[9px] font-bold ${
                      event.is_free ? "bg-emerald-500 text-white" : "bg-blue-500 text-white"
                    }`}>
                      {event.is_free ? "Free" : "Paid"}
                    </div>
                  </div>

                  {/* Body Content */}
                  <div className={`${isCompactGrid ? "p-2 sm:p-3" : "p-2.5 sm:p-3"} flex-1 min-w-0 flex flex-col justify-between`}>
                    <div>
                      {/* Name with full title attribute for tooltip on hover */}
                      <h3
                        className="text-xs font-bold text-gray-800 dark:text-white line-clamp-2 leading-snug hover:text-blue-500 transition-colors"
                        title={event.name}
                      >
                        <a href={event.url} target="_blank" rel="noopener noreferrer">
                          {event.name}
                        </a>
                      </h3>

                      {(kidFriendly || outdoorRainHint) && (
                        <div className="mt-1.5 flex flex-wrap items-center gap-1">
                          {kidFriendly && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200/70 dark:border-amber-800/40 text-[9px] font-semibold">
                              <Baby size={10} />
                              {isCompactGrid ? (
                                <>
                                  <span className="sm:hidden">Kids</span>
                                  <span className="hidden sm:inline">Kid-friendly</span>
                                </>
                              ) : (
                                "Kid-friendly"
                              )}
                            </span>
                          )}
                          {outdoorRainHint && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 border border-sky-200/70 dark:border-sky-800/40 text-[9px] font-semibold">
                              <CloudRain size={10} />
                              {isCompactGrid ? (
                                <>
                                  <span className="sm:hidden">Outdoor</span>
                                  <span className="hidden sm:inline">Outdoor — check weather</span>
                                </>
                              ) : (
                                "Outdoor — check weather"
                              )}
                            </span>
                          )}
                        </div>
                      )}

                      {/* Info lines */}
                      <div className="mt-1.5 space-y-1">
                        {event.datetime_start && (
                          <div className="flex items-center gap-1 text-[10px] text-gray-500 dark:text-gray-400">
                            <Clock size={11} className="text-blue-500 flex-shrink-0" />
                            <span className="truncate">
                              {formatEventDateTime(event.datetime_start).formatted}
                            </span>
                          </div>
                        )}
                        {event.location_summary && (
                          <div className="flex items-center gap-1 text-[10px] text-gray-500 dark:text-gray-400">
                            <MapPin size={11} className="text-red-500 flex-shrink-0" />
                            <a
                              href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                                event.location_summary.replace(/\b(show|view)\s+map\b/gi, '').trim() + ", Auckland, NZ"
                              )}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="truncate hover:text-blue-500 hover:underline transition-colors cursor-pointer"
                              title="Search on Google Maps"
                            >
                              {event.location_summary.replace(/\b(show|view)\s+map\b/gi, '').trim()}
                            </a>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Footer / Add Action */}
                    <div className={`${isCompactGrid ? "mt-2 pt-1.5" : "mt-2.5 pt-2"} border-t border-gray-100 dark:border-white/5 flex items-center justify-between gap-1`}>
                      {/* Left: Source link or label */}
                      {event.url ? (
                        <a
                          href={event.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={`min-w-0 truncate text-[10px] font-semibold flex items-center gap-1 transition-colors hover:underline ${getSourceColor(event.source)} ${getSourceHoverColor(event.source)}`}
                          title={`View on ${getSourceShortLabel(event.source)}`}
                        >
                          <ExternalLink size={10} className="shrink-0" />
                          <span className="truncate">{getSourceShortLabel(event.source)}</span>
                        </a>
                      ) : (
                        <span className="min-w-0 truncate text-[10px] text-gray-400 font-semibold">
                          {getSourceShortLabel(event.source)}
                        </span>
                      )}

                      {/* Right: Add / Swap button */}
                      {swappingSlot ? (
                        <button
                          type="button"
                          onClick={() => handleSelectEvent(event)}
                          className={`${isCompactGrid ? "min-h-8 px-2" : "min-h-9 px-3"} sm:min-h-0 sm:px-0 sm:w-7 sm:h-7 rounded-full flex items-center justify-center gap-1 bg-blue-500 hover:bg-blue-600 text-white transition-all cursor-pointer shadow-sm sm:hover:scale-105 shrink-0`}
                          title="Swap this event into your timeline"
                          aria-label={`Swap ${event.name} into timeline`}
                        >
                          <ArrowRightLeft size={13} />
                          <span className="sm:hidden text-[10px] font-bold">Swap</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleManualAdd(event)}
                          className={`${isCompactGrid ? "min-h-8 px-2 text-[10px]" : "min-h-9 px-3 text-[11px]"} sm:min-h-0 sm:h-7 sm:px-2 sm:text-[10px] rounded-full flex items-center gap-1 font-semibold transition-all cursor-pointer sm:hover:scale-105 shrink-0 ${
                            inTimeline
                              ? "bg-emerald-500 text-white shadow-sm"
                              : "bg-gray-100 hover:bg-blue-500 hover:text-white dark:bg-white/10 dark:hover:bg-blue-600 text-gray-700 dark:text-gray-300"
                          }`}
                          title={inTimeline ? "Already in your timeline" : "Add to timeline"}
                          aria-label={inTimeline ? `${event.name} already in timeline` : `Add ${event.name} to timeline`}
                        >
                          {inTimeline ? (
                            <>
                              <Check size={12} />
                              <span>Added</span>
                            </>
                          ) : (
                            <>
                              <Plus size={12} />
                              <span>Add</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Pagination Row */}
      {totalPages > 1 && (
        <div className="p-2 md:p-3 border-t border-gray-100 dark:border-white/5 bg-white/20 dark:bg-slate-900/20 flex justify-between items-center text-xs shrink-0">
          <button
            disabled={currentPage === 1}
            onClick={() => setCurrentPage(currentPage - 1)}
            className="px-4 py-2 rounded-lg border border-gray-200 dark:border-white/10 text-[11px] font-bold text-gray-600 dark:text-gray-300 disabled:opacity-40 hover:bg-white dark:hover:bg-slate-800 disabled:hover:bg-transparent cursor-pointer transition-colors"
          >
            Prev
          </button>
          <span className="flex items-center gap-1.5 text-[11px] font-medium text-gray-500 dark:text-gray-400">
            Page
            {isEditingPage ? (
              <input
                type="number"
                min={1}
                max={totalPages}
                value={pageInputStr}
                onChange={(e) => setPageInputStr(e.target.value)}
                onBlur={() => {
                  const p = parseInt(pageInputStr);
                  if (!isNaN(p) && p >= 1 && p <= totalPages) {
                    setCurrentPage(p);
                  }
                  setIsEditingPage(false);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.currentTarget.blur();
                  }
                  if (e.key === "Escape") {
                    setIsEditingPage(false);
                  }
                }}
                autoFocus
                className="w-10 text-center bg-white dark:bg-slate-800 border border-blue-500 rounded px-1 py-0.5 text-gray-800 dark:text-gray-200 outline-none"
              />
            ) : (
              <button
                onClick={() => {
                  setPageInputStr(currentPage.toString());
                  setIsEditingPage(true);
                }}
                className="px-2 py-0.5 rounded bg-gray-100 dark:bg-slate-800 hover:bg-gray-200 dark:hover:bg-slate-700 text-gray-700 dark:text-gray-300 font-bold transition-colors cursor-pointer"
                title="Edit page number"
              >
                {currentPage}
              </button>
            )}
            of {totalPages}
            <span className="sm:hidden text-[9px] text-gray-400 dark:text-gray-500">
              · Swipe
            </span>
          </span>
          <button
            disabled={currentPage === totalPages}
            onClick={() => setCurrentPage(currentPage + 1)}
            className="px-4 py-2 rounded-lg border border-gray-200 dark:border-white/10 text-[11px] font-bold text-gray-600 dark:text-gray-300 disabled:opacity-40 hover:bg-white dark:hover:bg-slate-800 disabled:hover:bg-transparent cursor-pointer transition-colors"
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}
