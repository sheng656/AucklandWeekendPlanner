"use client";

import { motion } from "framer-motion";
import { MapPin, Clock, DollarSign, ExternalLink, ArrowLeftRight, Trash2, Plus, CloudRain } from "lucide-react";
import { getSourceLabel, getSourceColor, getSourceHoverColor } from "../../lib/sourceUtils";
import { isLikelyOutdoor } from "../../lib/eventTags";

export interface Activity {
  title: string;
  time: string;
  cost: string;
  description: string;
  location: string;
  eventId: string | null;
  isEmptyPlaceholder?: boolean;
}

interface TimelineCardProps {
  activity: Activity;
  eventData?: {
    image_url?: string;
    source_image_url?: string;
    url?: string;
    is_free?: boolean;
    source?: string;
  };
  isSwapping: boolean;
  isRainyDay?: boolean;
  readOnly?: boolean;
  onSwapClick: () => void;
  onRemoveClick: () => void;
}

export default function TimelineCard({ activity, eventData, isSwapping, isRainyDay, readOnly = false, onSwapClick, onRemoveClick }: TimelineCardProps) {
  // 1. Empty Placeholder State
  if (activity.isEmptyPlaceholder) {
    return (
      <motion.button
        type="button"
        layout
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        onClick={onSwapClick}
        aria-label={`Add an event to ${activity.time || "this slot"}`}
        className={`w-full border-2 border-dashed rounded-xl py-3 px-4 flex flex-col items-center justify-center cursor-pointer group transition-all duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${isSwapping ? "border-blue-400 bg-blue-50" : "border-zinc-300 bg-zinc-50/50 hover:bg-blue-50/50 hover:border-blue-300"}`}
      >
        <div className={`p-1.5 rounded-full transition-colors ${isSwapping ? "bg-blue-100 text-blue-600" : "bg-zinc-100 text-zinc-400 group-hover:bg-blue-100 group-hover:text-blue-500"}`}>
          <Plus className="w-5 h-5" />
        </div>
        <div className={`grid transition-all duration-300 ease-in-out ${isSwapping ? "grid-rows-[1fr] opacity-100 mt-1" : "grid-rows-[1fr] opacity-100 mt-1 lg:grid-rows-[0fr] lg:opacity-0 lg:mt-0 lg:group-hover:grid-rows-[1fr] lg:group-hover:opacity-100 lg:group-hover:mt-1 lg:group-focus-visible:grid-rows-[1fr] lg:group-focus-visible:opacity-100 lg:group-focus-visible:mt-1"}`}>
          <span className={`overflow-hidden text-xs font-bold ${isSwapping ? "text-blue-600" : "text-zinc-500 group-hover:text-blue-600"}`}>
            Add an event here
          </span>
        </div>
      </motion.button>
    );
  }

  // 2. Normal Card State (with faded background image)
  const imageUrl = eventData?.image_url || eventData?.source_image_url;

  const sourceLabel = getSourceLabel(eventData?.source);
  const sourceColor = getSourceColor(eventData?.source);
  const sourceHover = getSourceHoverColor(eventData?.source);
  const showRainWarning = Boolean(
    isRainyDay &&
      isLikelyOutdoor({
        name: activity.title,
        description: activity.description,
        location_summary: activity.location,
      })
  );

  return (
    <motion.div
      layout
      initial={{ opacity: 0, x: -10 }}
      animate={{ opacity: 1, x: 0 }}
      className={`relative timeline-card flex flex-col overflow-hidden group ${isSwapping ? "timeline-card-swapping" : ""}`}
    >
      {/* Cover Image Layer */}
      {imageUrl && (
        <div className="h-28 w-full shrink-0 relative overflow-hidden bg-zinc-100">
          <img 
            src={imageUrl}
            alt=""
            loading="lazy"
            decoding="async"
            className="absolute inset-0 w-full h-full object-cover transition-transform duration-700 group-hover:scale-110"
            referrerPolicy="no-referrer"
            onError={(e) => {
              const srcFallback = eventData?.source_image_url;
              if (srcFallback && e.currentTarget.src !== srcFallback) {
                e.currentTarget.src = srcFallback;
              } else {
                e.currentTarget.style.display = 'none';
              }
            }}
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/40 to-transparent" />
          
          {eventData?.is_free && (
            <span className="absolute top-2 left-2 bg-emerald-400 text-zinc-900 text-[10px] font-bold px-1.5 py-0.5 rounded-sm shadow-sm z-10">
              FREE
            </span>
          )}
        </div>
      )}

      {/* Content Layer */}
      <div className="p-3 flex flex-col gap-1.5 relative z-10 bg-white/90 flex-1">
        <div className="flex items-start justify-between gap-2">
          <h4 className="font-bold text-zinc-800 text-sm leading-snug flex-1">
            {activity.title}
          </h4>
          
          {!readOnly && (
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={onSwapClick}
                className="swap-button bg-blue-50 border-blue-100 text-blue-500 hover:bg-blue-100 hover:text-blue-600"
                title="Swap this activity"
                aria-label={`Swap ${activity.title}`}
              >
                <ArrowLeftRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={onRemoveClick}
                className="swap-button bg-red-50 border-red-100 text-red-400 hover:bg-red-100 hover:text-red-600"
                title="Remove activity"
                aria-label={`Remove ${activity.title}`}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        <p className="text-xs text-zinc-600 leading-relaxed mt-1 line-clamp-2">
          {activity.description}
        </p>

        {showRainWarning && (
          <div className="mt-1.5 flex items-center justify-between gap-2 px-2 py-1 rounded-lg bg-amber-50 border border-amber-200/80 text-amber-800 text-[11px]">
            <span className="inline-flex items-center gap-1 font-medium">
              <CloudRain className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              Rain forecast — outdoor activity
            </span>
            {!readOnly && (
              <button
                type="button"
                onClick={onSwapClick}
                className="font-bold text-amber-700 hover:underline px-2 py-1 rounded-md hover:bg-amber-100/70 shrink-0 cursor-pointer"
              >
                Swap
              </button>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3 text-xs text-zinc-500 mt-2">
          {activity.time && (
            <span className="flex items-center gap-1 font-medium">
              <Clock className="w-3 h-3 text-blue-400" />
              {activity.time}
            </span>
          )}
          {activity.location && (
            <a
              href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(activity.location + ", Auckland, NZ")}`}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1 hover:text-blue-500 transition-colors"
            >
              <MapPin className="w-3 h-3 text-blue-400" />
              <span className="line-clamp-1">{activity.location}</span>
            </a>
          )}
          {activity.cost && activity.cost !== "Free" && activity.cost !== "$0" && (
            <span className="flex items-center gap-1">
              <DollarSign className="w-3 h-3 text-blue-400" />
              {activity.cost}
            </span>
          )}
        </div>

        {eventData?.url && (
          <a
            href={eventData.url}
            target="_blank"
            rel="noopener noreferrer"
            className={`inline-flex items-center gap-1 text-[11px] font-semibold ${sourceColor} ${sourceHover} transition-colors mt-1 w-fit`}
          >
            {sourceLabel} <ExternalLink className="w-3 h-3" />
          </a>
        )}
      </div>
    </motion.div>
  );
}
