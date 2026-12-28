import { dayKey, daysBetween } from './dates.ts';
import type { Habit, HabitLog } from './entities.ts';
import { addDays } from './money.ts';

export interface HabitStatus {
  /** The finished days. */
  days: Set<string>;
  /** Whether today is one of its days. */
  dueToday: boolean;
  doneToday: boolean;
  /** Days in a row, or weeks in a row for a habit with a number of times a week. */
  streak: number;
  longest: number;
  thisWeek: { done: number; target: number };
}

/** A habit that asks for some days a week, whichever they are. */
export const isFlexible = (habit: Habit): boolean => habit.weekdays.length === 0 && habit.per_week < 7;

/** Whether a habit is planned for a day. A flexible one can be done on any day. */
export function habitOn(habit: Habit, day: string): boolean {
  return day >= habit.start_on && (habit.weekdays.length === 0 || habit.weekdays.includes(new Date(day).getUTCDay()));
}

export const weekStart = (day: string, startsOn: number): string => addDays(day, -((new Date(day).getUTCDay() - startsOn + 7) % 7));

/** The longest run in a list of finished or missed steps, and the run at its end. */
function runs(steps: boolean[]): { streak: number; longest: number } {
  let streak = 0;
  let longest = 0;
  for (const done of steps) {
    streak = done ? streak + 1 : 0;
    longest = Math.max(longest, streak);
  }
  return { streak, longest };
}

export function habitStatus(habit: Habit, logs: HabitLog[], today: string, startsOn: number): HabitStatus {
  const days = new Set(logs.filter((l) => l.habit_id === habit.id).map((l) => l.day));
  // Days ticked before the start still count.
  const first = [...days, habit.start_on].sort()[0]!;
  const week = weekStart(today, startsOn);
  const inWeek = (from: string) => Array.from({ length: 7 }, (_, i) => addDays(from, i)).filter((day) => days.has(day)).length;
  const steps: boolean[] = [];
  if (isFlexible(habit)) {
    for (let from = weekStart(first, startsOn); from <= week; from = addDays(from, 7)) steps.push(inWeek(from) >= habit.per_week);
  } else {
    for (let day = first; day <= today; day = addDays(day, 1)) if (habitOn(habit, day) || days.has(day)) steps.push(days.has(day));
  }
  // The day or week that is still running has not been missed.
  const running = isFlexible(habit) ? !steps.at(-1) : !days.has(today) && habitOn(habit, today);
  if (running) steps.pop();
  return {
    days,
    dueToday: habitOn(habit, today),
    doneToday: days.has(today),
    ...runs(steps),
    thisWeek: { done: inWeek(week), target: habit.weekdays.length || habit.per_week },
  };
}

/** How many times a habit was planned between two days, and how many of those happened. */
export function habitRate(habit: Habit, days: Set<string>, from: string, to: string, timezone: string): { done: number; planned: number } {
  const start = from > habit.start_on ? from : habit.start_on;
  const stopped = habit.archived_at ? dayKey(new Date(habit.archived_at), timezone) : to;
  const end = stopped < to ? stopped : to;
  if (end < start) return { done: 0, planned: 0 };
  const all = Array.from({ length: daysBetween(start, end) + 1 }, (_, i) => addDays(start, i));
  if (!isFlexible(habit)) {
    const planned = all.filter((day) => habitOn(habit, day));
    return { done: planned.filter((day) => days.has(day)).length, planned: planned.length };
  }
  const planned = Math.max(1, Math.round((all.length * habit.per_week) / 7));
  return { done: Math.min(all.filter((day) => days.has(day)).length, planned), planned };
}
