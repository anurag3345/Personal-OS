import { save, type LocalDb } from '@/data';
import {
  calendarEntries, goalStatus, habitStatus, isOpen, linkedTitles, nextDue, noteGraph, projectStatus, renameLinks, type CalendarEvent, type EntityPatch, type Entry, type FocusSession, type Goal, type GoalCheckin, type GoalStatus, type Note,
  type Habit, type HabitStatus, type JournalEntry, type Milestone, type NoteGraph, type Project, type ProjectCategory, type ProjectStatus, type Task,
} from '@/shared';
import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo } from 'react';
import { categoryLook, projectCategoryLook, type CategoryLook } from './lib/plans-view';
import { useToday, useWorkspace } from './workspace';

/** Every task that is not in Trash. Undefined while loading. */
export function useTasks(): Task[] | undefined {
  const { db } = useWorkspace();
  return useLiveQuery(() => db.tasks.filter((t) => !t.deleted_at).toArray(), [db]);
}

export function useEvents(): CalendarEvent[] | undefined {
  const { db } = useWorkspace();
  return useLiveQuery(() => db.events.filter((e) => !e.deleted_at).toArray(), [db]);
}

/** Every focus session, newest first. */
export function useFocusSessions(): FocusSession[] | undefined {
  const { db } = useWorkspace();
  return useLiveQuery(async () => (await db.focus_sessions.filter((s) => !s.deleted_at).toArray()).sort((a, b) => b.started_at.localeCompare(a.started_at)), [db]);
}

/** Events, and the due dates of tasks, goals, projects and milestones, that touch these days, in order. Undefined while loading. */
export function useEntries(from: string, to: string): Entry[] | undefined {
  const { preferences: { timezone } } = useWorkspace();
  const events = useEvents();
  const tasks = useTasks();
  const goals = useGoals()?.goals;
  const data = useProjects();
  return useMemo(
    () => events && tasks && goals && data && calendarEntries({ events, tasks, goals, ...data }, from, to, timezone),
    [events, tasks, goals, data, from, to, timezone],
  );
}

export type GoalWithStatus = Goal & GoalStatus;

export function useGoals(): { goals: GoalWithStatus[]; checkins: GoalCheckin[] } | undefined {
  const { db, preferences: { timezone } } = useWorkspace();
  const today = useToday();
  const data = useLiveQuery(async () => ({
    goals: await db.goals.filter((g) => !g.deleted_at).toArray(),
    checkins: await db.goal_checkins.filter((c) => !c.deleted_at).toArray(),
  }), [db]);
  return useMemo(() => {
    if (!data) return undefined;
    const kept = new Set(data.goals.map((g) => g.id));
    return {
      goals: data.goals.map((goal) => ({ ...goal, ...goalStatus(goal, data.checkins, today, timezone) })),
      checkins: data.checkins.filter((c) => kept.has(c.goal_id)),
    };
  }, [data, today, timezone]);
}

export type ProjectWithStatus = Project & ProjectStatus & { look: CategoryLook };

/** Projects with how far along they are, the milestones of all of them, and the owner's own categories. */
export function useProjects(): { projects: ProjectWithStatus[]; milestones: Milestone[]; categories: ProjectCategory[] } | undefined {
  const { db } = useWorkspace();
  const tasks = useTasks();
  const data = useLiveQuery(async () => ({
    projects: await db.projects.filter((p) => !p.deleted_at).toArray(),
    milestones: await db.project_milestones.filter((m) => !m.deleted_at).toArray(),
    categories: (await db.project_categories.filter((c) => !c.deleted_at).toArray()).sort((a, b) => a.name.localeCompare(b.name)),
  }), [db]);
  return useMemo(() => data && tasks && {
    projects: data.projects.map((project) => ({ ...project, ...projectStatus(project, tasks, data.milestones), look: categoryLook(project.category, data.categories) })),
    milestones: data.milestones,
    categories: data.categories,
  }, [data, tasks]);
}

/** Journal entries, the latest day first. */
export function useJournal(): { entries: JournalEntry[]; trash: JournalEntry[] } | undefined {
  const { db } = useWorkspace();
  const all = useLiveQuery(() => db.journal_entries.toArray(), [db]);
  return useMemo(() => {
    if (!all) return undefined;
    const sorted = all.sort((a, b) => b.day.localeCompare(a.day) || b.created_at.localeCompare(a.created_at));
    return { entries: sorted.filter((e) => !e.deleted_at), trash: sorted.filter((e) => e.deleted_at) };
  }, [all]);
}

export type HabitWithStatus = Habit & HabitStatus;

/** Every habit, also stopped ones, oldest first. */
export function useHabits(): HabitWithStatus[] | undefined {
  const { db, preferences: { week_start } } = useWorkspace();
  const today = useToday();
  const data = useLiveQuery(async () => ({
    habits: await db.habits.filter((h) => !h.deleted_at).toArray(),
    logs: await db.habit_logs.filter((l) => !l.deleted_at).toArray(),
  }), [db]);
  return useMemo(
    () => data?.habits.sort((a, b) => a.created_at.localeCompare(b.created_at)).map((habit) => ({ ...habit, ...habitStatus(habit, data.logs, today, week_start) })),
    [data, today, week_start],
  );
}

/** Ticks a day of a habit, or takes the tick back. */
export async function toggleHabit(db: LocalDb, habit_id: string, day: string): Promise<void> {
  const id = await derivedId(`${habit_id} ${day}`);
  const log = await db.habit_logs.get(id);
  await save(db, 'habit_logs', id, log ? { deleted_at: log.deleted_at ? null : new Date().toISOString() } : { habit_id, day, deleted_at: null });
}

/** Adds a category for projects. One with the same name is used again. Gives back its id. */
export async function addCategory(db: LocalDb, name: string, color: ProjectCategory['color']): Promise<string> {
  const wanted = name.trim().toLowerCase();
  const builtIn = Object.entries(projectCategoryLook).find(([, look]) => look.name.toLowerCase() === wanted);
  if (builtIn) return builtIn[0];
  const same = await db.project_categories.filter((c) => !c.deleted_at && c.name.toLowerCase() === wanted).first();
  return (same ?? (await save(db, 'project_categories', crypto.randomUUID(), { name, color, deleted_at: null }))).id;
}

/** Changes a project, and notes the moment it is completed. */
export function changeProject(db: LocalDb, project: Project, patch: EntityPatch<'projects'>): Promise<Project> {
  const status = patch.status ?? project.status;
  // Archiving a completed project keeps the day it was completed.
  const completed_at = status === 'completed' ? (project.completed_at ?? new Date().toISOString()) : status === 'archived' ? project.completed_at : null;
  return save(db, 'projects', project.id, completed_at === project.completed_at ? patch : { ...patch, completed_at });
}

export interface Notes {
  /** Notes in use: not archived and not in Trash. Last edited first. */
  notes: Note[];
  archived: Note[];
  trash: Note[];
  graph: NoteGraph;
}

export function useNotes(): Notes | undefined {
  const { db } = useWorkspace();
  const all = useLiveQuery(() => db.notes.toArray(), [db]);
  return useMemo(() => {
    if (!all) return undefined;
    const sorted = all.sort((a, b) => b.updated_at.localeCompare(a.updated_at));
    const notes = sorted.filter((n) => !n.deleted_at && !n.archived_at);
    return { notes, archived: sorted.filter((n) => !n.deleted_at && n.archived_at), trash: sorted.filter((n) => n.deleted_at), graph: noteGraph(notes) };
  }, [all]);
}

type NewTask = Partial<EntityPatch<'tasks'>> & { title: string };

export async function addTask(db: LocalDb, values: NewTask): Promise<Task> {
  const first = await db.tasks.filter((t) => !t.deleted_at).toArray();
  return save(db, 'tasks', crypto.randomUUID(), {
    description: '', status: 'todo', priority: 'medium', start_on: null, due_on: null, tags: [], subtasks: [], repeats: null, goal_id: null, note_id: null, project_id: null, planned_on: null,
    position: Math.min(0, ...first.map((t) => t.position)) - 1, completed_at: null, deleted_at: null, ...values,
  });
}

/** Changes a task. Finishing a repeating task adds the next one; reopening it takes that one back. */
export async function changeTask(db: LocalDb, task: Task, patch: EntityPatch<'tasks'>, today: string): Promise<void> {
  const status = patch.status ?? task.status;
  const finished = status === 'done';
  const wasFinished = task.status === 'done';
  const saved = await save(db, 'tasks', task.id, finished === wasFinished ? patch : { ...patch, completed_at: finished ? new Date().toISOString() : null });
  if (finished === wasFinished || !task.repeats) return;

  // The id is the same on every device, so finishing a task twice cannot add two.
  const nextId = await derivedId(`after ${task.id}`);
  const next = await db.tasks.get(nextId);
  if (!finished) {
    if (next && isOpen(next) && !next.deleted_at) await save(db, 'tasks', nextId, { deleted_at: new Date().toISOString() });
    return;
  }
  if (next) {
    if (next.deleted_at && isOpen(next)) await save(db, 'tasks', nextId, { deleted_at: null });
    return;
  }
  const due = nextDue(saved.due_on ?? today, task.repeats, today);
  if (!due) return;
  const { title, description, priority, tags, subtasks, repeats, goal_id, note_id, project_id = null, position } = saved;
  await save(db, 'tasks', nextId, {
    title, description, priority, tags, repeats, goal_id, note_id, project_id, position, planned_on: null,
    status: 'todo', start_on: null, due_on: due, completed_at: null, deleted_at: null, subtasks: subtasks.map((s) => ({ ...s, done: false })),
  });
}

/** The same id for the same text, on every device. */
async function derivedId(text: string): Promise<string> {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))).slice(0, 16);
  hash[6] = (hash[6]! & 0x0f) | 0x80;
  hash[8] = (hash[8]! & 0x3f) | 0x80;
  const hex = [...hash].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

export function addNote(db: LocalDb, values: Partial<EntityPatch<'notes'>> & { title: string }): Promise<Note> {
  return save(db, 'notes', crypto.randomUUID(), { body: '', tags: [], pinned: false, archived_at: null, project_id: null, deleted_at: null, ...values });
}

/** Saves a note. When its title changes, links to it in other notes change too. */
export async function changeNote(db: LocalDb, note: Note, patch: EntityPatch<'notes'>): Promise<void> {
  await save(db, 'notes', note.id, patch);
  const title = patch.title?.trim();
  if (!title || title === note.title) return;
  const linking = await db.notes.filter((n) => n.id !== note.id && linkedTitles(n.body).some((t) => t.toLowerCase() === note.title.toLowerCase())).toArray();
  for (const other of linking) await save(db, 'notes', other.id, { body: renameLinks(other.body, note.title, title) });
}

/** A title from the first line of a text, and the rest as the body. */
export function splitTitle(text: string): { title: string; body: string } {
  const [first = '', ...rest] = text.trim().split('\n');
  const title = first.trim();
  return title.length <= 120 ? { title, body: rest.join('\n').trim() } : { title: `${title.slice(0, 100).trimEnd()}…`, body: text.trim() };
}

export const parseTags = (text: string): string[] => [...new Set(text.split(',').map((tag) => tag.trim().replace(/^#/, '').toLowerCase()).filter(Boolean))];
