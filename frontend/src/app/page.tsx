"use client";

import { useState } from "react";
import { motion, MotionConfig } from "framer-motion";
import { Compass, Calendar, CheckSquare, MessageCircle, ExternalLink } from "lucide-react";
import WeatherWidget from "./components/WeatherWidget";
import TimelinePanel from "./components/TimelinePanel";
import EventsPanel from "./components/EventsPanel";
import ChatAssistant from "./components/ChatAssistant";
import AddToTimelineDropdown from "./components/AddToTimelineDropdown";
import ConflictConfirmModal from "./components/ConflictConfirmModal";
import ConfirmModal from "./components/ConfirmModal";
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

  const activePlan = planner.sharedItinerary ?? itinerary;
  const plannerActivityCount = activePlan
    ? activePlan.reduce(
        (total: number, day: DayPlan) =>
          total +
          day.timeSlots.reduce(
            (sTot: number, s: TimeSlot) =>
              sTot + s.activities.filter((a: Activity) => !a.isEmptyPlaceholder).length,
            0
          ),
        0
      )
    : 0;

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
    <main className="h-dvh max-h-dvh overflow-hidden mesh-bg font-sans flex flex-col">
      {/* ===== HEADER ===== */}
      <motion.header
        initial={{ y: -40, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        className="flex justify-between items-center gap-1.5 sm:gap-2 glass-panel m-2 md:mx-6 md:my-2 p-2 md:py-2 md:px-4 shrink-0 sticky top-2 z-30"
      >
        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl bg-gradient-to-br from-blue-500 to-cyan-400 flex items-center justify-center shadow-md shrink-0">
            <Compass className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
          </div>
          {/* Collapse long title into logo on mobile so top segmented nav fits in one compact row */}
          <h1 className="sr-only lg:not-sr-only text-base sm:text-lg md:text-xl font-extrabold bg-gradient-to-r from-blue-500 to-cyan-400 bg-clip-text text-transparent leading-tight tracking-tighter">
            Auckland Weekend Planner
          </h1>
        </div>

        {/* Compact Mobile Top Segmented Nav (< lg) */}
        <nav
          role="tablist"
          aria-label="Mobile sections"
          className="lg:hidden flex-1 min-w-0 max-w-xs mx-auto flex items-center gap-0.5 p-0.5 rounded-xl bg-white/60 dark:bg-slate-800/70 border border-white/60 dark:border-white/10 shadow-inner"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "events"}
            onClick={() => setActiveTab("events")}
            className={`relative flex-1 min-w-0 min-h-8 py-1 px-1.5 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer transition-all duration-200 ${
              activeTab === "events"
                ? "bg-blue-500 text-white shadow-sm"
                : "text-gray-600 dark:text-gray-300 hover:bg-white/60 dark:hover:bg-white/5"
            }`}
          >
            <Calendar size={13} className="shrink-0" />
            <span className="truncate">Events</span>
            {planner.swappingSlot && (
              <span className="w-1.5 h-1.5 rounded-full bg-amber-300 animate-ping shrink-0" />
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "planner"}
            onClick={() => setActiveTab("planner")}
            className={`relative flex-1 min-w-0 min-h-8 py-1 px-1.5 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer transition-all duration-200 ${
              activeTab === "planner"
                ? "bg-blue-500 text-white shadow-sm"
                : "text-gray-600 dark:text-gray-300 hover:bg-white/60 dark:hover:bg-white/5"
            }`}
          >
            <CheckSquare size={13} className="shrink-0" />
            <span className="truncate">Planner</span>
            {activePlan && (
              <span
                className={`min-w-3.5 h-3.5 px-1 rounded-full text-[9px] font-bold flex items-center justify-center leading-none shrink-0 ${
                  activeTab === "planner"
                    ? "bg-white/25 text-white"
                    : "bg-blue-600 text-white"
                }`}
              >
                {plannerActivityCount}
              </span>
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "chat"}
            onClick={() => setActiveTab("chat")}
            className={`flex-1 min-w-0 min-h-8 py-1 px-1.5 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer transition-all duration-200 ${
              activeTab === "chat"
                ? "bg-blue-500 text-white shadow-sm"
                : "text-gray-600 dark:text-gray-300 hover:bg-white/60 dark:hover:bg-white/5"
            }`}
          >
            <MessageCircle size={13} className="shrink-0" />
            <span className="truncate">Chat</span>
          </button>
        </nav>

        <div className="flex items-center gap-2 shrink-0">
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

      {/* ===== MOBILE LAYOUT (Top-tab controlled panels; horizontal swipe freed for Events pagination) ===== */}
      <div className="lg:hidden flex-1 flex flex-col min-h-0 px-2.5 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        <div className="flex-1 min-h-0">
          {/* Panel 1: Events */}
          <div className={activeTab === "events" ? "flex flex-col h-full min-h-0" : "hidden"}>
            <EventsPanel eventsState={events} plannerState={planner} />
          </div>

          {/* Panel 2: Planner */}
          <div className={activeTab === "planner" ? "flex flex-col h-full min-h-0" : "hidden"}>
            <TimelinePanel plannerState={planner} />
          </div>

          {/* Panel 3: Chat */}
          <div className={activeTab === "chat" ? "flex flex-col h-full min-h-0" : "hidden"}>
            <ChatAssistant
              itinerary={itinerary}
              selectedDates={selectedDates.map((d) => d.date)}
              region={region}
              audience={audience}
              budget={budget}
              onExecuteCommand={handleExecuteCommand}
              onViewPlan={() => setActiveTab("planner")}
              embedded
            />
          </div>
        </div>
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
    </main>
    </MotionConfig>
  );
}
