import { occurrences } from './calendar.ts';
import { dayKey } from './dates.ts';
import type { CalendarEvent, Goal, JournalEntry, Project } from './entities.ts';

/** Something worth remembering, on the day it happened. */
export type Moment = { key: string; day: string; title: string } & (
  | { kind: 'project'; item: Project }
  | { kind: 'goal'; item: Goal }
  | { kind: 'event'; item: CalendarEvent }
  | { kind: 'entry'; item: JournalEntry }
);

/** The first words of an entry, for one without a title. */
export function entryTitle(entry: Pick<JournalEntry, 'title' | 'body'>): string {
  const first = entry.body.split('\n').map((line) => line.replace(/^[#>\-*\s]+/, '').trim()).find(Boolean) ?? '';
  return entry.title || (first.length > 80 ? `${first.slice(0, 80).trimEnd()}…` : first) || 'Untitled entry';
}

/** Completed projects, achieved goals, and the events and entries marked as important, newest first. */
export function moments<G extends Goal>({ projects, goals, events, entries }: { projects: Project[]; goals: G[]; events: CalendarEvent[]; entries: JournalEntry[] }, today: string, timezone: string): Moment[] {
  const on = (moment: string) => dayKey(new Date(moment), timezone);
  const list: Moment[] = [
    ...projects.flatMap((item): Moment[] => (item.completed_at ? [{ key: item.id, kind: 'project', day: on(item.completed_at), title: item.name, item }] : [])),
    ...goals.flatMap((item): Moment[] => (item.achieved_at ? [{ key: item.id, kind: 'goal', day: on(item.achieved_at), title: item.title, item }] : [])),
    ...events.filter((e) => e.important).flatMap((item) => occurrences(item, '0000-01-01', today, timezone).map((o): Moment => ({ key: o.key, kind: 'event', day: o.day, title: item.title, item }))),
    ...entries.filter((e) => e.important).map((item): Moment => ({ key: item.id, kind: 'entry', day: item.day, title: entryTitle(item), item })),
  ];
  return list.sort((a, b) => b.day.localeCompare(a.day) || a.title.localeCompare(b.title));
}
