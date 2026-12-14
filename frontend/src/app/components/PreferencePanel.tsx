"use client";

import { motion } from "framer-motion";
import { Sparkles, Users, Wallet, CalendarDays, Map } from "lucide-react";
import { getWeatherHint, weatherEmoji } from "./WeatherWidget";
import { audienceOptions, budgetOptions, regionOptions, choicePill, choicePillActive } from "../../lib/constants";
import type { Audience, Budget, SelectedDate, Region, WeatherForecast } from "../../types";

interface PreferencePanelProps {
  audience: Audience;
  setAudience: (v: Audience) => void;
  budget: Budget;
  setBudget: (v: Budget) => void;
  selectedDates: SelectedDate[];
  toggleDate: (v: SelectedDate) => void;
  availableDates: { thisWeekend: SelectedDate[]; nextWeekend: SelectedDate[] };
  region: Region[];
  toggleRegion: (v: Region) => void;
  weatherForecast: WeatherForecast[];
  onGenerate: () => void;
  onBuildManually?: () => void;
}

const MOBILE_REGION_LABELS: Record<Region, string> = {
  "Central Auckland": "Central",
  "East Auckland": "East",
  "West Auckland": "West",
  "South Auckland": "South",
  "North Shore": "North Shore",
  "Waiheke Island": "Waiheke",
};

const PREF_CARD_CLASS =
  "bg-white/40 dark:bg-zinc-800/40 border border-white/60 dark:border-zinc-700/60 rounded-xl p-1.5 sm:p-2 md:p-2.5 shadow-sm hover:shadow-md transition-shadow";
const PREF_LABEL_CLASS =
  "flex items-center gap-1.5 sm:gap-2 text-[11px] sm:text-xs font-semibold text-zinc-600 dark:text-zinc-300 mb-1 md:mb-1.5";

export default function PreferencePanel({
  audience, setAudience,
  budget, setBudget,
  selectedDates, toggleDate,
  availableDates,
  region, toggleRegion,
  weatherForecast,
  onGenerate,
  onBuildManually
}: PreferencePanelProps) {
  const spring = { type: "spring" as const, stiffness: 300, damping: 20 };

  return (
    <motion.section
      key="preferences"
      initial={{ opacity: 0, scale: 0.97 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.97, y: -15 }}
      transition={spring}
      className="p-2 sm:p-2.5 md:p-3 flex flex-col relative overflow-hidden"
    >
      <div className="absolute top-0 left-0 w-full h-0.5 bg-gradient-to-r from-blue-400 via-cyan-400 to-blue-600" />

      <div className="mb-1.5 sm:mb-2 mt-0.5">
        <h2 className="text-sm sm:text-base font-bold flex items-center gap-1.5 sm:gap-2 text-zinc-800 dark:text-white">
          <Sparkles className="w-4 h-4 text-blue-500" />
          Design Your Perfect Weekend
        </h2>
        <p className="hidden sm:block text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
          Set your preferences and let AI craft a personalized itinerary
          with real events.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-1.5 sm:gap-2 mb-2 sm:mb-2.5 preference-grid">
        {/* Who */}
        <div className={PREF_CARD_CLASS}>
          <div className={PREF_LABEL_CLASS}>
            <Users className="w-3.5 h-3.5 text-blue-500" /> Who&apos;s going?
          </div>
          <div className="grid grid-cols-4 gap-1 sm:gap-1.5">
            {audienceOptions.map((o) => (
              <button
                key={o}
                onClick={() => setAudience(o)}
                className={audience === o ? choicePillActive : choicePill}
              >
                {o}
              </button>
            ))}
          </div>
        </div>

        {/* Budget */}
        <div className={PREF_CARD_CLASS}>
          <div className={PREF_LABEL_CLASS}>
            <Wallet className="w-3.5 h-3.5 text-blue-500" /> Budget Level
          </div>
          <div className="grid grid-cols-4 gap-1 sm:gap-1.5">
            {budgetOptions.map((o) => (
              <button
                key={o}
                onClick={() => setBudget(o)}
                className={budget === o ? choicePillActive : choicePill}
              >
                {o}
              </button>
            ))}
          </div>
        </div>

        {/* When — with weather hints */}
        <div className={PREF_CARD_CLASS}>
          <div className={PREF_LABEL_CLASS}>
            <CalendarDays className="w-3.5 h-3.5 text-blue-500" /> When?
          </div>
          <div className="grid grid-cols-2 gap-1 sm:gap-1.5">
            {[...availableDates.thisWeekend, ...availableDates.nextWeekend].map((o) => {
              const isSelected = selectedDates.some((d) => d.date === o.date);
              const hint = getWeatherHint(weatherForecast, o.date);
              const isThisWeekend = availableDates.thisWeekend.some((d) => d.date === o.date);
              return (
                <button
                  key={o.date}
                  onClick={() => toggleDate(o)}
                  className={isSelected ? choicePillActive : choicePill}
                >
                  <div className="flex items-center gap-1 justify-center">
                    <span className="text-[11px] font-semibold">{o.label}</span>
                    <span className={`text-[8px] uppercase tracking-wider px-1 py-0.5 rounded font-bold ${
                      isSelected ? "bg-white/20 text-white" : "bg-black/5 dark:bg-white/10 text-zinc-400 dark:text-zinc-500"
                    }`}>
                      <span className="sm:hidden">{isThisWeekend ? "This" : "Next"}</span>
                      <span className="hidden sm:inline">{isThisWeekend ? "This Wknd" : "Next Wknd"}</span>
                    </span>
                  </div>
                  {o.holidayName && (
                    <span className={`block text-[9px] font-semibold truncate max-w-full mt-0.5 ${
                      isSelected ? "text-amber-100" : "text-rose-600 dark:text-rose-400"
                    }`}>
                      🎉 {o.holidayName}
                    </span>
                  )}
                  {hint && (
                    <span className="weather-hint mt-0.5">
                      <span className="text-[11px] sm:text-xs">{weatherEmoji(hint.icon)}</span>
                      <span className="text-[9px] ml-0.5">{hint.temp}</span>
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Where */}
        <div className={PREF_CARD_CLASS}>
          <div className={PREF_LABEL_CLASS}>
            <Map className="w-3.5 h-3.5 text-blue-500" /> Where?
          </div>
          <div className="grid grid-cols-3 gap-1 sm:gap-1.5">
            {regionOptions.map((o) => (
              <button
                key={o}
                onClick={() => toggleRegion(o)}
                className={region.includes(o) ? choicePillActive : choicePill}
              >
                <span className="sm:hidden truncate max-w-full">{MOBILE_REGION_LABELS[o]}</span>
                <span className="hidden sm:inline">{o}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      <motion.button
        onClick={onGenerate}
        whileHover={{ scale: 1.02 }}
        whileTap={{ scale: 0.98 }}
        className="w-full rounded-full bg-gradient-to-r from-blue-500 to-cyan-500 px-4 py-2 text-white font-bold text-xs md:text-sm shadow-md shadow-blue-500/30 hover:shadow-blue-500/50 transition-shadow cursor-pointer relative overflow-hidden group"
      >
        <div className="absolute inset-0 bg-white/20 w-full h-full -translate-x-full group-hover:animate-[shimmer_1.5s_infinite] skew-x-12" />
        <span className="flex items-center justify-center gap-2 relative z-10">
          <Sparkles className="w-4 h-4 text-white" /> Generate Itinerary
        </span>
      </motion.button>

      {onBuildManually && (
        <button
          onClick={onBuildManually}
          className="mt-1 w-full text-center text-[10.5px] font-semibold text-blue-500 hover:text-blue-600 hover:underline transition-all cursor-pointer"
        >
          Or build your own itinerary manually →
        </button>
      )}
    </motion.section>
  );
}
