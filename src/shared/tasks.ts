import { daysBetween } from './dates.ts';
import type { Repeat, Task } from './entities.ts';
import { addDays } from './money.ts';

export const isOpen = (task: Task): boolean => task.status !== 'done' && task.status !== 'cancelled';

export type DueGroup = 'overdue' | 'today' | 'upcoming' | 'someday';

export function dueGroup(task: Task, today: string): DueGroup {
  if (!task.due_on) return 'someday';
  if (task.due_on < today) return 'overdue';
  return task.due_on === today ? 'today' : 'upcoming';
}

/** The first repeat after both the due date and the day it was finished. Null when it has ended. */
export function nextDue(due: string, repeat: Repeat, finishedOn: string): string | null {
  const after = finishedOn > due ? finishedOn : due;
  const next = step(due, repeat, after);
  return repeat.until && next > repeat.until ? null : next;
}

function step(due: string, { unit, every, weekdays, day }: Repeat, after: string): string {
  if (unit === 'day' || (unit === 'week' && weekdays.length === 0)) {
    const size = unit === 'day' ? every : every * 7;
    return addDays(due, (Math.floor(daysBetween(due, after) / size) + 1) * size);
  }
  if (unit === 'week') {
    // Weeks are counted from the Sunday before the due date.
    const start = addDays(due, -new Date(due).getUTCDay());
    let date = addDays(after, 1);
    while (Math.floor(daysBetween(start, date) / 7) % every !== 0 || !weekdays.includes(new Date(date).getUTCDay())) date = addDays(date, 1);
    return date;
  }
  const months = unit === 'month' ? every : every * 12;
  const from = new Date(due);
  for (let i = 1; ; i++) {
    const first = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + i * months, 1));
    const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
    first.setUTCDate(Math.min(day, last));
    const date = first.toISOString().slice(0, 10);
    if (date > after) return date;
  }
}

/** A place between two neighbours in a column. */
export function positionBetween(before: number | undefined, after: number | undefined): number {
  if (before === undefined) return after === undefined ? 0 : after - 1;
  return after === undefined ? before + 1 : (before + after) / 2;
}
