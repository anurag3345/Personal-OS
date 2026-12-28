import { dayKey } from './dates.ts';
import type { FocusSession } from './entities.ts';
import { dayStreak } from './goals.ts';
import { addDays } from './money.ts';

export interface FocusStats {
  /** Seconds */
  today: number;
  week: number;
  month: number;
  sessionsToday: number;
  /** Seconds per category this week, most first. */
  categories: { category: FocusSession['category']; seconds: number }[];
  /** Days in a row with a session, counting back from today, or from yesterday if today has none yet. */
  streak: number;
}

export function focusStats(sessions: FocusSession[], today: string, timezone: string, weekStart: number): FocusStats {
  const list = sessions.map((s) => ({ ...s, day: dayKey(new Date(s.started_at), timezone) }));
  const sum = (items: FocusSession[]) => items.reduce((total, s) => total + s.seconds, 0);
  const firstOfWeek = addDays(today, -((new Date(today).getUTCDay() - weekStart + 7) % 7));
  const week = list.filter((s) => s.day >= firstOfWeek && s.day <= today);
  const now = list.filter((s) => s.day === today);
  return {
    today: sum(now),
    week: sum(week),
    month: sum(list.filter((s) => s.day.slice(0, 7) === today.slice(0, 7))),
    sessionsToday: now.length,
    categories: [...Map.groupBy(week, (s) => s.category)].map(([category, items]) => ({ category, seconds: sum(items) })).sort((a, b) => b.seconds - a.seconds),
    streak: dayStreak(new Set(list.map((s) => s.day)), today),
  };
}

/** "45m", "1h" or "1h 20m". Under a minute counts as 1m. */
export function formatDuration(seconds: number): string {
  const minutes = seconds > 0 ? Math.max(1, Math.round(seconds / 60)) : 0;
  const hours = Math.floor(minutes / 60);
  if (hours === 0) return `${minutes}m`;
  return minutes % 60 ? `${hours}h ${minutes % 60}m` : `${hours}h`;
}
