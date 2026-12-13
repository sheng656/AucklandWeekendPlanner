"use client";

import { useState, useRef } from "react";
import { motion, MotionConfig } from "framer-motion";
import { Compass, Calendar, CheckSquare, MessageCircle, ExternalLink } from "lucide-react";
import WeatherWidget from "./components/WeatherWidget";
import TimelinePanel from "./components/TimelinePanel";
import EventsPanel from "./components/EventsPanel";
import ChatAssistant from "./components/ChatAssistant";
import AddToTimelineDropdown from "./components/AddToTimelineDropdown";
import ConflictConfirmModal from "./components/ConflictConfirmModal";
import ConfirmModal from "./components/ConfirmModal";
import ScrollToTop from "./components/ScrollToTop";
import { SOURCE_SITES } from "../lib/sourceUtils";
import { usePlanner } from "../lib/usePlanner";
import { useEvents } from "../lib/useEvents";
import { executeAgentCommand } from "../lib/commandExecutor";
import type { AgentCommand, DayPlan, TimeSlot, Activity } from "../types";

export default function Home() {
  const planner = usePlanner();
  const {
    audience,
    budget,
    selectedDates,
    region,
    itinerary,
    recommendedEvents,
    otherEvents,
    activeAddEventSelector,
    setActiveAddEventSelector,
    pendingConflict,
    pendingRemoveDay,
  } = planner;

  const events = useEvents();
  const [activeTab, setActiveTab] = useState<"events" | "planner" | "chat">("events");

  // Mobile swipe gesture navigation across tabs
  const tabList: ("events" | "planner" | "chat")[] = ["events", "planner", "chat"];
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartRef.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
    };
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (!touchStartRef.current) return;
    const deltaX = e.changedTouches[0].clientX - touchStartRef.current.x;
    const deltaY = e.changedTouches[0].clientY - touchStartRef.current.y;
    touchStartRef.current = null;

    // Minimum threshold of 45px and predominantly horizontal swipe
    if (Math.abs(deltaX) > 45 && Math.abs(deltaX) > Math.abs(deltaY) * 1.3) {
      const currentIndex = tabList.indexOf(activeTab);
      if (deltaX < 0 && currentIndex < tabList.length - 1) {
        // Swiped Left -> Move to Next Tab
        setActiveTab(tabList[currentIndex + 1]);
      } else if (deltaX > 0 && currentIndex > 0) {
        // Swiped Right -> Move to Previous Tab
        setActiveTab(tabList[currentIndex - 1]);
      }
    }
  };

  // Switch to events tab on mobile if user clicks placeholder to swap/add
  const [prevSwappingSlot, setPrevSwappingSlot] = useState(planner.swappingSlot);
  if (planner.swappingSlot !== prevSwappingSlot) {
    setPrevSwappingSlot(planner.swappingSlot);
    if (planner.swappingSlot && activeTab !== "events") {
      setActiveTab("events");
    }
  }

  // Switch to planner tab on mobile when opening a shared plan link
  const [prevSharedView, setPrevSharedView] = useState(planner.isSharedView);
  if (planner.isSharedView !== prevSharedView) {
    setPrevSharedView(planner.isSharedView);
    if (planner.isSharedView && activeTab !== "planner") {
      setActiveTab("planner");
    }
  }

  // Handle agent commands
  const handleExecuteCommand = (command: AgentCommand) => {
    executeAgentCommand(
      command,
      itinerary,
      otherEvents,
      recommendedEvents,
      planner.setItinerary,
      planner.setOtherEvents,
      planner.setRecommendedEvents
    );
  };

  return (
    <MotionConfig reducedMotion="user">
    <main className="min-h-screen lg:h-screen lg:max-h-screen lg:overflow-hidden mesh-bg font-sans flex flex-col pb-24 lg:pb-0">
      {/* ===== HEADER ===== */}
      <motion.header
        initial={{ y: -40, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        className="flex justify-between items-center glass-panel m-2 md:mx-6 md:my-2 p-2.5 md:py-2 md:px-4 shrink-0 sticky top-2 z-30"
      >
        <div className="flex items-center gap-1.5 sm:gap-2.5">
          <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl bg-gradient-to-br from-blue-500 to-cyan-400 flex items-center justify-center shadow-md shrink-0">
            <Compass className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
          </div>
          <h1 className="text-base sm:text-lg md:text-xl font-extrabold bg-gradient-to-r from-blue-500 to-cyan-400 bg-clip-text text-transparent leading-tight tracking-tighter">
            Auckland Weekend Planner
          </h1>
        </div>

        <div className="flex items-center gap-2">
          <WeatherWidget weather={planner.weatherData} />
        </div>
      </motion.header>

      {/* ===== DESKTOP LAYOUT (3 columns with elastic width filling remaining viewport) ===== */}
      <div className="hidden lg:grid grid-cols-[minmax(320px,380px)_1fr_minmax(280px,340px)] xl:grid-cols-[400px_1fr_350px] gap-4 xl:gap-5 px-6 pb-2 flex-1 min-h-0">
        {/* Left Column: Itinerary / Config */}
        <div className="h-full min-h-0 flex flex-col">
          <TimelinePanel plannerState={planner} />
        </div>

        {/* Center Column: unified event cards grid */}
        <div className="h-full min-h-0 flex flex-col">
          <EventsPanel eventsState={events} plannerState={planner} />
        </div>

        {/* Right Column: AI assistant chat */}
        <div className="h-full min-h-0 flex flex-col">
          <ChatAssistant
            itinerary={itinerary}
            selectedDates={selectedDates.map((d) => d.date)}
            region={region}
            audience={audience}
            budget={budget}
            onExecuteCommand={handleExecuteCommand}
            embedded
          />
        </div>
      </div>

      {/* ===== MOBILE LAYOUT (Tab panels with touch swipe support) ===== */}
      <div
        className="lg:hidden flex-1 flex flex-col min-h-0 px-2.5 pb-2.5"
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        <div className="flex-1 min-h-0">
          {/* Panel 1: Events */}
          <div className={activeTab === "events" ? "block h-[calc(100vh-135px)]" : "hidden"}>
            <EventsPanel eventsState={events} plannerState={planner} />
          </div>

          {/* Panel 2: Planner */}
          <div className={activeTab === "planner" ? "block h-[calc(100vh-135px)]" : "hidden"}>
            <TimelinePanel plannerState={planner} />
          </div>

          {/* Panel 3: Chat */}
          <div className={activeTab === "chat" ? "block h-[calc(100vh-135px)]" : "hidden"}>
            <ChatAssistant
              itinerary={itinerary}
              selectedDates={selectedDates.map((d) => d.date)}
              region={region}
              audience={audience}
              budget={budget}
              onExecuteCommand={handleExecuteCommand}
              embedded
            />
          </div>
        </div>

        {/* Floating Mobile Tab Bar */}
        <nav
          role="tablist"
          aria-label="Mobile sections"
          className="fixed bottom-3 left-3 right-3 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl border border-gray-100 dark:border-white/10 p-1.5 flex justify-between items-center z-40 shadow-2xl rounded-2xl"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "events"}
            onClick={() => setActiveTab("events")}
            className={`relative flex-1 flex flex-col items-center justify-center gap-1 py-1.5 px-2 rounded-xl text-xs font-bold cursor-pointer transition-all duration-300 ${
              activeTab === "events"
                ? "bg-blue-50 text-blue-600 dark:bg-blue-500/20 dark:text-blue-400 shadow-sm"
                : "text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200 hover:bg-gray-50 dark:hover:bg-white/5"
            }`}
          >
            {planner.swappingSlot && (
              <span className="absolute top-1 right-3 w-2 h-2 rounded-full bg-blue-500 animate-ping" />
            )}
            <Calendar size={18} className={`transition-all duration-300 ${activeTab === "events" ? "scale-110" : ""}`} />
            <span>Events</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "planner"}
            onClick={() => setActiveTab("planner")}
            className={`relative flex-1 flex flex-col items-center justify-center gap-1 py-1.5 px-2 rounded-xl text-xs font-bold cursor-pointer transition-all duration-300 ${
              activeTab === "planner"
                ? "bg-blue-50 text-blue-600 dark:bg-blue-500/20 dark:text-blue-400 shadow-sm"
                : "text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200 hover:bg-gray-50 dark:hover:bg-white/5"
            }`}
          >
            {(planner.sharedItinerary ?? itinerary) && (
              <span className="absolute top-1 right-2.5 min-w-4 h-4 px-1 rounded-full bg-blue-600 text-white text-[9px] font-bold flex items-center justify-center">
                {(planner.sharedItinerary ?? itinerary)!.reduce((total: number, day: DayPlan) =>
                  total + day.timeSlots.reduce((sTot: number, s: TimeSlot) =>
                    sTot + s.activities.filter((a: Activity) => !a.isEmptyPlaceholder).length, 0), 0)}
              </span>
            )}
            <CheckSquare size={18} className={`transition-all duration-300 ${activeTab === "planner" ? "scale-110" : ""}`} />
            <span>Planner</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "chat"}
            onClick={() => setActiveTab("chat")}
            className={`flex-1 flex flex-col items-center justify-center gap-1 py-1.5 px-2 rounded-xl text-xs font-bold cursor-pointer transition-all duration-300 ${
              activeTab === "chat"
                ? "bg-blue-50 text-blue-600 dark:bg-blue-500/20 dark:text-blue-400 shadow-sm"
                : "text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200 hover:bg-gray-50 dark:hover:bg-white/5"
            }`}
          >
            <MessageCircle size={18} className={`transition-all duration-300 ${activeTab === "chat" ? "scale-110" : ""}`} />
            <span>Chat</span>
          </button>
        </nav>
      </div>

      {/* ===== OVERLAYS (Confirm Modals / Popups) ===== */}
      {/* 1. Add to Timeline Dropdown (manual slot picker) */}
      {activeAddEventSelector && (
        <AddToTimelineDropdown
          event={activeAddEventSelector}
          itinerary={itinerary || []}
          onSelect={(dayIdx, slotIdx) => {
            planner.handleManualAdd(activeAddEventSelector, dayIdx, slotIdx);
          }}
          onAddNewDay={() => {
            planner.handleAddNewDay(activeAddEventSelector);
          }}
          onClose={() => setActiveAddEventSelector(null)}
        />
      )}

      {/* 2. Conflict Override Confirmation Dialog */}
      {pendingConflict && (
        <ConflictConfirmModal
          isOpen={true}
          slotLabel={`${itinerary?.[pendingConflict.dayIdx]?.dayName || ""} ${itinerary?.[pendingConflict.dayIdx]?.timeSlots?.[pendingConflict.slotIdx]?.period || ""}`}
          existingTitle={pendingConflict.existingTitle}
          newEventTitle={pendingConflict.event.name}
          onReplace={planner.confirmReplace}
          onKeepBoth={planner.confirmKeepBoth}
          onCancel={planner.cancelConflict}
        />
      )}

      {/* 3. Day Deletion Confirmation Dialog */}
      {pendingRemoveDay !== null && itinerary && (
        <ConfirmModal
          isOpen={true}
          variant="danger"
          title={`Remove ${itinerary[pendingRemoveDay]?.dayName}?`}
          message={`This will remove ${itinerary[pendingRemoveDay]?.dayName} (${itinerary[pendingRemoveDay]?.date}) and all its activities from your plan. This action cannot be undone.`}
          confirmText="Remove Day"
          cancelText="Keep It"
          onConfirm={planner.confirmRemoveDay}
          onCancel={planner.cancelRemoveDay}
        />
      )}

      {/* 4. Overwrite Local Plan Confirmation Dialog (Shared Plan) */}
      {planner.pendingOverwriteConfirm && (
        <ConfirmModal
          isOpen={true}
          variant="warning"
          title="Replace your saved plan?"
          message="You already have a weekend plan saved on this device. Saving this shared plan will overwrite it."
          confirmText="Replace My Plan"
          cancelText="Keep Viewing Shared"
          onConfirm={planner.confirmOverwriteLocalPlan}
          onCancel={planner.cancelOverwriteLocalPlan}
        />
      )}

      {/* ===== GLOBAL SOURCING ATTRIBUTION FOOTER (Compact Single-line on Desktop) ===== */}
      <footer className="hidden lg:flex items-center justify-between py-1.5 px-6 border-t border-white/10 shrink-0 text-[11px] text-gray-500 dark:text-gray-400 bg-white/10 dark:bg-slate-900/10 backdrop-blur-sm">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-gray-400 dark:text-gray-500 uppercase tracking-wider text-[9px]">
            Events sourced from:
          </span>
          <div className="flex items-center gap-1.5">
            {SOURCE_SITES.map((site) => (
              <a
                key={site.name}
                href={site.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/40 dark:bg-slate-800/40 hover:bg-white/80 dark:hover:bg-slate-800 text-[10px] font-medium text-gray-600 dark:text-gray-300 transition-colors border border-white/40 dark:border-white/5"
              >
                <span>{site.name}</span>
                <ExternalLink className="w-2.5 h-2.5 opacity-50" />
              </a>
            ))}
          </div>
        </div>
        <p className="text-[10px] text-gray-400 dark:text-gray-500">
          Event data is aggregated for informational purposes.
        </p>
      </footer>

      <ScrollToTop />
    </main>
    </MotionConfig>
  );
}
