import { dayKey, daysBetween, minuteOfDay } from './dates.ts';
import type { CalendarEvent, Goal, Milestone, Project, Task } from './entities.ts';
import { addDays } from './money.ts';
import { nextDue } from './tasks.ts';

/** Something on the calendar: an event, or the day a task, goal, project or milestone is due. */
export type Entry = {
  key: string;
  title: string;
  day: string;
  /** The last day it touches. */
  endDay: string;
  /** Minutes since midnight, on "day" and on "endDay". Null when it takes the whole day. */
  start: number | null;
  end: number | null;
} & ({ kind: 'event'; item: CalendarEvent } | { kind: 'task'; item: Task } | { kind: 'goal'; item: Goal } | { kind: 'project'; item: Project; /** Set when it is one of the project's milestones. */ milestone?: Milestone });

export function calendarEntries(
  { events, tasks, goals, projects = [], milestones = [] }: { events: CalendarEvent[]; tasks: Task[]; goals: Goal[]; projects?: Project[]; milestones?: Milestone[] }, from: string, to: string, timezone: string,
): Entry[] {
  const entries: Entry[] = events.flatMap((event) => occurrences(event, from, to, timezone));
  const due = (day: string | null): day is string => day !== null && day >= from && day <= to;
  for (const item of tasks) {
    if (due(item.due_on) && item.status !== 'cancelled') entries.push({ key: item.id, kind: 'task', title: item.title, day: item.due_on, endDay: item.due_on, start: null, end: null, item });
  }
  for (const item of goals) {
    if (due(item.due_on)) entries.push({ key: item.id, kind: 'goal', title: item.title, day: item.due_on, endDay: item.due_on, start: null, end: null, item });
  }
  for (const item of projects) {
    if (item.status === 'archived') continue;
    if (due(item.due_on)) entries.push({ key: item.id, kind: 'project', title: item.name, day: item.due_on, endDay: item.due_on, start: null, end: null, item });
    for (const milestone of milestones) {
      if (milestone.project_id !== item.id || !due(milestone.due_on)) continue;
      entries.push({ key: milestone.id, kind: 'project', title: milestone.title, day: milestone.due_on, endDay: milestone.due_on, start: null, end: null, item, milestone });
    }
  }
  return entries.sort((a, b) => a.day.localeCompare(b.day) || (a.start ?? -1) - (b.start ?? -1) || a.title.localeCompare(b.title));
}

/** Every time an event happens between two days, repeats included. */
export function occurrences(event: CalendarEvent, from: string, to: string, timezone: string): Entry[] {
  const zone = event.all_day ? 'UTC' : timezone;
  const [starts, ends] = [new Date(event.starts_at), new Date(event.ends_at)];
  const first = dayKey(starts, zone);
  let end = event.all_day ? null : minuteOfDay(ends, zone);
  let span = Math.max(0, daysBetween(first, dayKey(ends, zone)));
  // Ending at midnight means the day before is the last one.
  if (end === 0 && span > 0) [end, span] = [1440, span - 1];

  const list: Entry[] = [];
  let day: string | null = first;
  if (addDays(first, span) < from) day = event.repeats && nextDue(first, event.repeats, addDays(from, -span - 1));
  while (day && day <= to) {
    list.push({ key: `${event.id} ${day}`, kind: 'event', title: event.title, day, endDay: addDays(day, span), start: event.all_day ? null : minuteOfDay(starts, zone), end, item: event });
    day = event.repeats && nextDue(first, event.repeats, day);
  }
  return list;
}

/** Puts events that overlap next to each other: which column each one gets, out of how many. */
export function sideBySide(spans: { start: number; end: number }[]): { column: number; of: number }[] {
  const order = spans.map((_, i) => i).sort((a, b) => spans[a]!.start - spans[b]!.start || spans[b]!.end - spans[a]!.end);
  const result = spans.map(() => ({ column: 0, of: 1 }));
  let group: number[] = [];
  let ends: number[] = [];
  const close = () => {
    for (const i of group) result[i]!.of = ends.length;
    group = [];
    ends = [];
  };
  for (const i of order) {
    const { start, end } = spans[i]!;
    if (ends.length > 0 && ends.every((e) => e <= start)) close();
    const free = ends.findIndex((e) => e <= start);
    const column = free === -1 ? ends.length : free;
    ends[column] = end;
    result[i]!.column = column;
    group.push(i);
  }
  close();
  return result;
}
