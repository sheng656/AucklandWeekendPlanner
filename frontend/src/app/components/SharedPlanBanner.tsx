"use client";

import { Share2, BookmarkPlus, ArrowLeft } from "lucide-react";

interface SharedPlanBannerProps {
  hasLocalItinerary: boolean;
  onSaveAsMine: () => void;
  onExit: () => void;
}

export default function SharedPlanBanner({
  hasLocalItinerary,
  onSaveAsMine,
  onExit,
}: SharedPlanBannerProps) {
  return (
    <div className="rounded-xl border border-blue-200/80 dark:border-blue-800/60 bg-blue-50/80 dark:bg-blue-950/30 p-3 flex flex-col gap-2">
      <div className="flex items-start gap-2">
        <div className="w-7 h-7 rounded-lg bg-blue-500/15 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
          <Share2 className="w-3.5 h-3.5" />
        </div>
        <div className="min-w-0">
          <p className="text-xs font-bold text-gray-800 dark:text-white">
            Viewing a shared Auckland plan
          </p>
          <p className="text-[11px] text-gray-600 dark:text-gray-300">
            Save an editable copy to customize activities, or export it straight to your calendar.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onSaveAsMine}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-500 hover:bg-blue-600 text-white text-[11px] font-bold transition-colors cursor-pointer shadow-sm"
        >
          <BookmarkPlus className="w-3.5 h-3.5" />
          Save as my plan
        </button>
        <button
          type="button"
          onClick={onExit}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-white/10 bg-white/70 dark:bg-slate-800/70 hover:bg-white dark:hover:bg-slate-800 text-gray-700 dark:text-gray-200 text-[11px] font-semibold transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          {hasLocalItinerary ? "Back to my plan" : "Plan my own"}
        </button>
      </div>
    </div>
  );
}
