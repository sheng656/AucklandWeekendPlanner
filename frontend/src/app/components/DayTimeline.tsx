"use client";

import { motion } from "framer-motion";
import TimelineCard, { Activity } from "./TimelineCard";
import { Sun, Coffee, Moon, CloudSun, Trash2 } from "lucide-react";
import { weatherEmoji } from "./WeatherWidget";

interface TimeSlot {
  period: string;
  activities: Activity[];
}

interface DayPlan {
  dayName: string;
  date: string;
  timeSlots: TimeSlot[];
  estimatedTotal: string;
}

interface EventData {
  id: string;
  name: string;
  description: string;
  image_url: string;
  datetime_start: string;
  datetime_end: string;
  location_summary: string;
  is_free: boolean;
  url: string;
}

interface DayTimelineProps {
  day: DayPlan;
  dayIndex: number;
  weatherIcon?: string;
  weatherTemp?: string;
  isRainyDay?: boolean;
  readOnly?: boolean;
  recommendedEvents: EventData[];
  swappingSlot: { dayIdx: number; slotIdx: number; actIdx: number } | null;
  onSwapClick: (dayIdx: number, slotIdx: number, actIdx: number) => void;
  onRemoveClick: (dayIdx: number, slotIdx: number, actIdx: number) => void;
  onRemoveDayClick: (dayIdx: number) => void;
}

const periodIcons: Record<string, React.ReactNode> = {
  "Morning": <Sun className="w-4 h-4 text-amber-400" />,
  "Lunch": <Coffee className="w-4 h-4 text-orange-400" />,
  "Afternoon": <CloudSun className="w-4 h-4 text-sky-400" />,
  "Evening": <Moon className="w-4 h-4 text-indigo-400" />,
};

const periodColors: Record<string, string> = {
  "Morning": "from-amber-400/20 to-orange-400/10",
  "Lunch": "from-orange-400/20 to-red-400/10",
  "Afternoon": "from-sky-400/20 to-blue-400/10",
  "Evening": "from-indigo-400/20 to-purple-400/10",
};

export default function DayTimeline({
  day,
  dayIndex,
  weatherIcon,
  weatherTemp,
  isRainyDay,
  readOnly = false,
  recommendedEvents,
  swappingSlot,
  onSwapClick,
  onRemoveClick,
  onRemoveDayClick,
}: DayTimelineProps) {
  function findEventData(eventId: string | null): EventData | undefined {
    if (!eventId || eventId === "null") return undefined;
    return recommendedEvents.find(e => String(e.id) === String(eventId));
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: dayIndex * 0.15 }}
      className="day-timeline"
    >
      {/* Day header */}
      <div className="day-timeline-header group gap-2">
        <div className="flex items-center gap-3 min-w-0">
          <h3 className="text-base sm:text-lg font-bold text-zinc-800 truncate">
            {day.dayName}
            <span className="text-zinc-400 font-normal ml-2 text-xs sm:text-sm">{day.date}</span>
          </h3>
        </div>
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          {weatherIcon && (
            <div className="flex items-center gap-1.5 sm:gap-2">
              <span className="text-lg sm:text-xl leading-none">
                {weatherEmoji(weatherIcon)}
              </span>
              <span className="text-xs sm:text-sm font-semibold text-zinc-600">{weatherTemp}</span>
            </div>
          )}
          {!readOnly && (
            <button
              type="button"
              onClick={() => onRemoveDayClick(dayIndex)}
              className="opacity-100 lg:opacity-0 lg:group-hover:opacity-100 lg:focus-visible:opacity-100 transition-all duration-200 min-w-9 min-h-9 flex items-center justify-center rounded-lg hover:bg-red-50 dark:hover:bg-red-950/20 text-gray-400 hover:text-red-500 cursor-pointer"
              title="Remove this day"
              aria-label={`Remove ${day.dayName}`}
            >
              <Trash2 size={15} />
            </button>
          )}
        </div>
      </div>

      {/* Time slots */}
      <div className="day-timeline-body">
        {day.timeSlots.map((slot, slotIdx) => (
          <div key={slotIdx} className="timeline-slot">
            {/* Period label with vertical line */}
            <div className="timeline-period">
              <div className={`timeline-period-badge bg-gradient-to-r ${periodColors[slot.period] || "from-zinc-200/50 to-zinc-100/50"}`}>
                {periodIcons[slot.period] || <Sun className="w-4 h-4 text-zinc-400" />}
                <span className="text-xs font-semibold text-zinc-600">{slot.period}</span>
              </div>
              {slotIdx < day.timeSlots.length - 1 && (
                <div className="timeline-connector" />
              )}
            </div>

            {/* Activity cards */}
            <div className="timeline-activities">
              {slot.activities.length === 0 ? (
                readOnly ? (
                  <p className="text-xs text-zinc-400 italic py-2">Open time</p>
                ) : (
                  <TimelineCard
                    activity={{
                      title: `Add ${slot.period} Activity`,
                      time: slot.period,
                      cost: "",
                      description: "Click to choose an event for this time slot.",
                      location: "",
                      eventId: null,
                      isEmptyPlaceholder: true,
                    }}
                    isSwapping={swappingSlot?.dayIdx === dayIndex && swappingSlot?.slotIdx === slotIdx}
                    onSwapClick={() => onSwapClick(dayIndex, slotIdx, 0)}
                    onRemoveClick={() => {}}
                  />
                )
              ) : (
                slot.activities.map((activity, actIdx) => {
                  const eventData = findEventData(activity.eventId);
                  const isSwapping = !readOnly
                    && swappingSlot?.dayIdx === dayIndex
                    && swappingSlot?.slotIdx === slotIdx
                    && swappingSlot?.actIdx === actIdx;

                  return (
                    <TimelineCard
                      key={actIdx}
                      activity={activity}
                      eventData={eventData}
                      isSwapping={isSwapping}
                      isRainyDay={isRainyDay}
                      readOnly={readOnly}
                      onSwapClick={() => onSwapClick(dayIndex, slotIdx, actIdx)}
                      onRemoveClick={() => onRemoveClick(dayIndex, slotIdx, actIdx)}
                    />
                  );
                })
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Daily total */}
      {day.estimatedTotal && (
        <div className="day-timeline-footer">
          <span className="text-sm font-semibold text-zinc-500">Estimated Total</span>
          <span className="text-sm font-bold text-blue-600">{day.estimatedTotal}</span>
        </div>
      )}
    </motion.div>
  );
}
