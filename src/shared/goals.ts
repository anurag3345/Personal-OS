import { dayKey } from './dates.ts';
import type { Goal, GoalCheckin } from './entities.ts';
import { addDays } from './money.ts';

export type Momentum = 'accelerating' | 'coasting' | 'stalling';

export interface GoalStatus {
  /** 0 to 100 */
  progress: number;
  /** Days in a row with a check-in, counting back from today, or from yesterday if today has none yet. */
  streak: number;
  checkedToday: boolean;
  /** Null until the goal is old enough to compare. */
  momentum: Momentum | null;
}

const WINDOW = 14;

export function goalStatus(goal: Goal, checkins: GoalCheckin[], today: string, timezone: string): GoalStatus {
  const sorted = checkins.filter((c) => c.goal_id === goal.id).sort((a, b) => a.checked_at.localeCompare(b.checked_at));
  const days = sorted.map((c) => ({ day: dayKey(new Date(c.checked_at), timezone), progress: c.progress }));
  const at = (day: string) => days.findLast((c) => c.day <= day)?.progress ?? 0;
  const progress = days.at(-1)?.progress ?? 0;
  const recent = progress - at(addDays(today, -WINDOW));
  const before = at(addDays(today, -WINDOW)) - at(addDays(today, -2 * WINDOW));
  const isNew = dayKey(new Date(goal.created_at), timezone) > addDays(today, -WINDOW);
  return {
    progress: goal.achieved_at ? 100 : progress,
    streak: dayStreak(new Set(days.map((c) => c.day)), today),
    checkedToday: days.at(-1)?.day === today,
    momentum: recent > 0 && recent > before ? 'accelerating' : recent > 0 ? 'coasting' : isNew ? null : 'stalling',
  };
}

/** Days in a row with a check-in on any goal. */
export function overallStreak(checkins: GoalCheckin[], today: string, timezone: string): number {
  return dayStreak(new Set(checkins.map((c) => dayKey(new Date(c.checked_at), timezone))), today);
}

/** How many days in a row are in the set, counting back from today, or from yesterday if today is not in it. */
export function dayStreak(days: Set<string>, today: string): number {
  let day = days.has(today) ? today : addDays(today, -1);
  let count = 0;
  for (; days.has(day); day = addDays(day, -1)) count++;
  return count;
}
