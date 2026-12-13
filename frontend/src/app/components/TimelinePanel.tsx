"use client";

import React, { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Loader2, Settings, RotateCcw, Calendar, AlertTriangle, Clock, ShieldAlert } from "lucide-react";
import PreferencePanel from "./PreferencePanel";
import DayTimeline from "./DayTimeline";
import ExportActions from "./ExportActions";
import SharedPlanBanner from "./SharedPlanBanner";
import type { usePlanner } from "../../lib/usePlanner";
import type { DayPlan, WeatherForecast } from "../../types";
import { isRainyForecast } from "../../lib/eventTags";

interface TimelinePanelProps {
  plannerState: ReturnType<typeof usePlanner>;
}

export default function TimelinePanel({ plannerState }: TimelinePanelProps) {
  const {
    audience, setAudience,
    budget, setBudget,
    selectedDates, toggleDate, availableDates,
    region, toggleRegion,
    isLoading,
    planError,
    clearPlanError,
    retryPlan,
    itinerary,
    sharedItinerary,
    isSharedView,
    hasLocalItinerary,
    saveSharedPlanAsMine,
    exitSharedView,
    recommendedEvents,
    swappingSlot,
    weatherForecast,
    handlePlanWeekend,
    handleReset,
    handleRemoveActivity,
    handleSwapClick,
    handleRemoveDayClick,
    createEmptyTimeline
  } = plannerState;

  const activePlan = isSharedView ? sharedItinerary : itinerary;

  const [showPrefs, setShowPrefs] = useState(!activePlan);

  const [prevActivePlan, setPrevActivePlan] = useState(activePlan);
  if (activePlan !== prevActivePlan) {
    setPrevActivePlan(activePlan);
    if (activePlan) {
      setShowPrefs(false);
    }
  }

  const [loadingStep, setLoadingStep] = useState(0);

  const loadingSteps = [
    "Analyzing your preferences...",
    "Searching for matching events...",
    "Evaluating locations and travel times...",
    "Optimizing schedule for your budget...",
    "Finalizing your weekend itinerary..."
  ];

  // Advance loading steps
  useEffect(() => {
    if (!isLoading) return;
    const interval = setInterval(() => {
      setLoadingStep((prev) => Math.min(prev + 1, loadingSteps.length - 1));
    }, 2500);
    return () => {
      clearInterval(interval);
      setLoadingStep(0);
    };
  }, [isLoading, loadingSteps.length]);

  // Weather extraction helper: prefer exact ISO YYYY-MM-DD match, fall back to weekday name
  const getTimelineWeather = (day: DayPlan) => {
    const isIsoDate = /^\d{4}-\d{2}-\d{2}$/.test(day.date || "");
    const target = weatherForecast.find((f: WeatherForecast) => {
      if (isIsoDate && f.date === day.date) return true;
      if (!isIsoDate) {
        const dow = new Date(`${f.date}T00:00:00`).getDay();
        const dayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
        return dayNames[dow] === day.dayName;
      }
      return false;
    });
    if (!target) return { isRainy: false };
    return {
      icon: target.icon,
      temp: `${target.temp_min}–${target.temp_max}°C`,
      isRainy: isRainyForecast(target),
    };
  };

  return (
    <div className="flex flex-col h-full bg-white/40 dark:bg-slate-900/40 backdrop-blur-xl border border-white/20 dark:border-white/10 rounded-2xl overflow-hidden shadow-xl">
      {/* Header (only visible when in timeline/loading/error state) */}
      {(activePlan || isLoading || planError) && (
        <div className="p-4 border-b border-gray-100 dark:border-white/5 bg-white/20 dark:bg-slate-900/20 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-gray-800 dark:text-white flex items-center gap-2">
              <Calendar className="text-blue-500" size={18} />
              Weekend Schedule
            </h2>
            <p className="text-[10px] text-gray-500 dark:text-gray-400 mt-0.5">
              {isSharedView
                ? "Shared weekend itinerary (read-only preview)."
                : "Review, edit, and export your personal weekend plans."}
            </p>
          </div>

          {!isLoading && !isSharedView && activePlan && (
            <button
              onClick={() => setShowPrefs(prev => !prev)}
              className={`p-2 rounded-xl border transition-all cursor-pointer ${
                showPrefs
                  ? "bg-blue-50 border-blue-200 text-blue-500 dark:bg-blue-950/20 dark:border-blue-900"
                  : "bg-white/50 border-gray-200 text-gray-500 hover:text-gray-700 dark:bg-slate-900/50 dark:border-white/10 dark:text-gray-400 dark:hover:text-gray-200"
              }`}
              title="Toggle Preferences"
              aria-label="Toggle preferences"
              aria-expanded={showPrefs}
            >
              <Settings size={16} className={showPrefs ? "animate-spin-once" : ""} />
            </button>
          )}
        </div>
      )}

      {/* Main Panel Content Area */}
      <div className="flex-1 overflow-y-auto p-2.5 md:p-3 space-y-3 custom-scrollbar min-h-0">
        {/* Loading State */}
        {isLoading && (
          <div className="flex flex-col gap-4">
            <div className="skeleton-card">
              <div className="flex items-center gap-3 mb-4">
                <Loader2 className="w-5 h-5 text-blue-500 animate-spin" />
                <motion.span 
                  key={loadingStep}
                  initial={{ opacity: 0, y: 5 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="text-xs font-semibold text-blue-600"
                >
                  {loadingSteps[loadingStep]}
                </motion.span>
              </div>
              <div className="space-y-3">
                <div className="skeleton-bar w-2/3" />
                <div className="skeleton-bar w-4/5" />
                <div className="skeleton-bar w-1/2" />
                <div className="skeleton-bar w-3/4" />
              </div>
            </div>
            <div className="skeleton-card">
              <div className="space-y-3">
                <div className="skeleton-bar w-1/3" />
                <div className="skeleton-bar w-3/5" />
                <div className="skeleton-bar w-2/5" />
              </div>
            </div>
          </div>
        )}

        {/* Error State */}
        {!isLoading && !activePlan && planError && (
          <div
            role="alert"
            className="rounded-2xl border border-amber-200/80 dark:border-amber-800/50 bg-amber-50/70 dark:bg-amber-950/20 p-4 space-y-3"
          >
            <div className="flex items-start gap-2.5">
              <div className="w-8 h-8 rounded-full bg-amber-100 dark:bg-amber-900/40 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                {planError.kind === "timeout" ? (
                  <Clock className="w-4 h-4" />
                ) : planError.kind === "rateLimit" ? (
                  <ShieldAlert className="w-4 h-4" />
                ) : (
                  <AlertTriangle className="w-4 h-4" />
                )}
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-gray-800 dark:text-white">
                  {planError.kind === "timeout"
                    ? "Planning Timed Out"
                    : planError.kind === "rateLimit"
                      ? "Daily Limit Reached"
                      : "Unable to Generate Plan"}
                </h3>
                <p className="text-xs text-gray-600 dark:text-gray-300 leading-relaxed">
                  {planError.message}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              {planError.kind !== "rateLimit" && (
                <button
                  type="button"
                  onClick={retryPlan}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-500 hover:bg-blue-600 text-white text-xs font-bold transition-colors cursor-pointer shadow-sm"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Try again
                </button>
              )}
              <button
                type="button"
                onClick={clearPlanError}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-gray-200 dark:border-white/10 bg-white/70 dark:bg-slate-800/70 hover:bg-white dark:hover:bg-slate-800 text-gray-700 dark:text-gray-200 text-xs font-bold transition-colors cursor-pointer"
              >
                Change preferences
              </button>
              <button
                type="button"
                onClick={() => createEmptyTimeline(selectedDates)}
                className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline px-1.5 py-1 cursor-pointer"
              >
                Build manually →
              </button>
            </div>
          </div>
        )}

        {/* Config Mode (Default State, no timeline, not loading, and no error) */}
        {!isLoading && !activePlan && !planError && (
          <PreferencePanel
            audience={audience}
            setAudience={setAudience}
            budget={budget}
            setBudget={setBudget}
            selectedDates={selectedDates}
            toggleDate={toggleDate}
            availableDates={availableDates}
            region={region}
            toggleRegion={toggleRegion}
            weatherForecast={weatherForecast}
            onGenerate={handlePlanWeekend}
            onBuildManually={() => createEmptyTimeline(selectedDates)}
          />
        )}

        {/* Itinerary Mode (with collapsible preferences panel or shared banner) */}
        {!isLoading && activePlan && (
          <div className="space-y-4">
            {isSharedView && (
              <SharedPlanBanner
                hasLocalItinerary={hasLocalItinerary}
                onSaveAsMine={saveSharedPlanAsMine}
                onExit={exitSharedView}
              />
            )}

            {!isSharedView && (
              <AnimatePresence>
                {showPrefs && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    exit={{ opacity: 0, height: 0 }}
                    className="overflow-hidden"
                  >
                    <div className="pb-3 border-b border-gray-100 dark:border-white/5">
                      <PreferencePanel
                        audience={audience}
                        setAudience={setAudience}
                        budget={budget}
                        setBudget={setBudget}
                        selectedDates={selectedDates}
                        toggleDate={toggleDate}
                        availableDates={availableDates}
                        region={region}
                        toggleRegion={toggleRegion}
                        weatherForecast={weatherForecast}
                        onGenerate={() => {
                          handlePlanWeekend();
                          setShowPrefs(false);
                        }}
                      />
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            )}

            <div className="space-y-4">
              {[...activePlan]
                .sort((a: DayPlan, b: DayPlan) => {
                  const da = a.date ? new Date(a.date).getTime() : 0;
                  const db = b.date ? new Date(b.date).getTime() : 0;
                  return da - db;
                })
                .map((day: DayPlan, idx: number) => {
                  const w = getTimelineWeather(day);
                  return (
                    <DayTimeline
                      key={day.date || idx}
                      day={day}
                      dayIndex={activePlan.indexOf(day)}
                      weatherIcon={w.icon}
                      weatherTemp={w.temp}
                      isRainyDay={w.isRainy}
                      readOnly={isSharedView}
                      recommendedEvents={recommendedEvents}
                      swappingSlot={swappingSlot}
                      onSwapClick={handleSwapClick}
                      onRemoveClick={handleRemoveActivity}
                      onRemoveDayClick={handleRemoveDayClick}
                    />
                  );
                })}
            </div>
          </div>
        )}
      </div>

      {/* Footer (Reset / Export actions, only when itinerary is active and not loading) */}
      {!isLoading && activePlan && (
        <div className="p-2.5 sm:p-4 border-t border-gray-100 dark:border-white/5 bg-white/20 dark:bg-slate-900/20 flex flex-wrap items-center justify-between gap-2">
          {!isSharedView ? (
            <button
              onClick={handleReset}
              className="flex items-center gap-1.5 min-h-9 py-2 px-3 rounded-xl border border-gray-200 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5 text-gray-600 dark:text-gray-300 text-xs sm:text-[11px] font-bold transition-all cursor-pointer"
            >
              <RotateCcw size={13} className="text-blue-500" />
              Start Over
            </button>
          ) : (
            <div />
          )}
          <ExportActions plan={activePlan} />
        </div>
      )}
    </div>
  );
}
