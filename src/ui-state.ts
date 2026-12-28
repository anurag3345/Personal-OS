import type { GoalWithStatus } from './records';
import type { Account, CalendarEvent, Habit, Project, Task, Transaction } from '@/shared';
import { create } from 'zustand';

/** What is open right now. Nothing here is saved. */
interface UiState {
  /** The tab the Add dialog opens on. */
  adding: 'task' | 'expense' | 'income' | 'project' | 'capture' | null;
  /** The status a new task starts with. */
  addingTo: Task['status'];
  /** The project that a new task, goal, event or expense starts in. */
  addingProject: string | null;
  transaction: Transaction | null;
  account: Account | 'new' | null;
  task: Task | null;
  goal: GoalWithStatus | 'new' | null;
  checkin: GoalWithStatus | null;
  /** A project whose details are being edited. */
  project: Project | 'new' | null;
  habit: Habit | 'new' | null;
  /** An event to edit, or the day and minute a new one starts. */
  event: CalendarEvent | { day: string; minute?: number } | null;
  paletteOpen: boolean;
  moreOpen: boolean;
  set: (change: Partial<Omit<UiState, 'set'>>) => void;
}

export const useUi = create<UiState>((set) => ({
  adding: null,
  addingTo: 'todo',
  addingProject: null,
  transaction: null,
  account: null,
  task: null,
  goal: null,
  checkin: null,
  project: null,
  habit: null,
  event: null,
  paletteOpen: false,
  moreOpen: false,
  set: (change) => set(change),
}));

/** Closes the Add dialog and forgets where it was opened from. */
export const doneAdding = { adding: null, addingTo: 'todo', addingProject: null } as const;

/** What the Add button offers first on each screen. */
export const addingFor = (pathname: string) => (pathname.startsWith('/finance') ? 'expense' : pathname === '/projects' ? 'project' : 'task');
