import { z } from 'zod';
import { fromCents, toCents } from './money.ts';

// Zod's faster mode builds code at runtime, which the app's security policy forbids.
z.config({ jitless: true });

/** Columns every synced record has. The server sets rev; 0 means it has never been synced. */
const systemFields = {
  id: z.uuid(),
  rev: z.number().int().nonnegative(),
  created_at: z.string(),
  updated_at: z.string(),
  deleted_at: z.string().nullable(),
};

export const captureSchema = z.object({
  ...systemFields,
  body: z.string().trim().min(1, 'Write something first').max(10_000, 'Keep it under 10,000 characters'),
  captured_at: z.string(),
  archived_at: z.string().nullable(),
});

/** Amounts are text with two decimals. Databases send them as numbers, so accept both. */
const money = z
  .union([z.number(), z.string()])
  .transform((value) => (typeof value === 'number' ? value.toFixed(2) : value.trim()))
  .pipe(z.string().regex(/^-?\d{1,12}(\.\d{1,2})?$/, 'Enter an amount such as 1250 or 1250.50'))
  .transform((value) => fromCents(toCents(value)));

const title = (name: string) => z.string().trim().min(1, name).max(200, 'Keep it under 200 characters');
const day = z.iso.date('Choose a date').nullable();
/** A link added after the table had records. Those that a device saved before do not have it. */
const laterLink = z.uuid().nullable().default(null);
const tags = z.array(z.string().trim().min(1).max(40)).max(20, 'Use up to 20 tags');

export const accountKinds = ['cash', 'bank', 'esewa', 'khalti', 'wallet', 'other'] as const;
export const transactionKinds = ['expense', 'income'] as const;

export const accountSchema = z.object({
  ...systemFields,
  name: z.string().trim().min(1, 'Name this account').max(60, 'Keep it under 60 characters'),
  kind: z.enum(accountKinds),
  currency: z.string().regex(/^[A-Z]{3}$/),
  opening_balance: money,
  archived_at: z.string().nullable(),
});

export const transactionSchema = z.object({
  ...systemFields,
  account_id: z.uuid('Choose an account'),
  kind: z.enum(transactionKinds),
  amount: money.refine((value) => toCents(value) > 0, 'Enter an amount above zero'),
  category: z.string().regex(/^[a-z_]{1,40}$/, 'Choose a category'),
  occurred_on: z.iso.date('Choose a date'),
  note: z.string().trim().max(500, 'Keep it under 500 characters'),
  project_id: laterLink,
});

export const taskStatuses = ['inbox', 'todo', 'doing', 'waiting', 'done', 'cancelled'] as const;
export const taskPriorities = ['low', 'medium', 'high', 'urgent'] as const;
export const goalPriorities = ['low', 'medium', 'high'] as const;
export const goalCategories = ['career', 'fitness', 'learning', 'personal', 'money', 'other'] as const;
export const focusCategories = ['work', 'learning', 'creative', 'personal', 'other'] as const;
export type FocusCategory = (typeof focusCategories)[number];
export const repeatUnits = ['day', 'week', 'month', 'year'] as const;

const repeatSchema = z.object({
  unit: z.enum(repeatUnits),
  every: z.number().int().min(1).max(365),
  /** For weeks: the chosen days, 0 for Sunday. Empty means the same day as the due date. */
  weekdays: z.array(z.number().int().min(0).max(6)),
  /** For months and years: the wanted day of the month, so the 31st survives a short month. */
  day: z.number().int().min(1).max(31),
  until: z.iso.date().nullable(),
});

export const goalSchema = z.object({
  ...systemFields,
  title: title('Name this goal'),
  description: z.string().trim().max(5000, 'Keep it under 5,000 characters'),
  category: z.enum(goalCategories),
  priority: z.enum(goalPriorities),
  due_on: day,
  achieved_at: z.string().nullable(),
  project_id: laterLink,
});

export const goalCheckinSchema = z.object({
  ...systemFields,
  goal_id: z.uuid(),
  checked_at: z.string(),
  progress: z.number().int().min(0).max(100),
  note: z.string().trim().max(500, 'Keep it under 500 characters'),
});

export const noteSchema = z.object({
  ...systemFields,
  title: title('Name this note'),
  /** Markdown. [[Another note]] links to a note by its title. */
  body: z.string().max(100_000, 'Keep it under 100,000 characters'),
  tags,
  pinned: z.boolean(),
  archived_at: z.string().nullable(),
  project_id: laterLink,
});

export const taskSchema = z.object({
  ...systemFields,
  title: title('Name this task'),
  description: z.string().trim().max(5000, 'Keep it under 5,000 characters'),
  status: z.enum(taskStatuses),
  priority: z.enum(taskPriorities),
  start_on: day,
  due_on: day,
  tags,
  subtasks: z.array(z.object({ id: z.string(), title: z.string().trim().min(1).max(200), done: z.boolean() })).max(100),
  repeats: repeatSchema.nullable(),
  goal_id: z.uuid().nullable(),
  note_id: z.uuid().nullable(),
  /** Order inside a board column, smallest first. */
  position: z.number(),
  completed_at: z.string().nullable(),
  project_id: laterLink,
  /** The day it was picked for in My Day, apart from when it is due. */
  planned_on: day.default(null),
});

/** A whole-day event starts and ends at midnight UTC of its dates, whatever the owner's time zone. */
export const eventSchema = z.object({
  ...systemFields,
  title: title('Name this event'),
  description: z.string().trim().max(5000, 'Keep it under 5,000 characters'),
  location: z.string().trim().max(200, 'Keep it under 200 characters'),
  all_day: z.boolean(),
  starts_at: z.string(),
  ends_at: z.string(),
  repeats: repeatSchema.nullable(),
  task_id: z.uuid().nullable(),
  project_id: laterLink,
  /** Shown on the life timeline. */
  important: z.boolean().default(false),
});

export const focusSessionSchema = z.object({
  ...systemFields,
  started_at: z.string(),
  /** Time spent, without pauses, and the length that was planned. */
  seconds: z.number().int().min(1).max(86_400),
  planned_seconds: z.number().int().min(60).max(86_400),
  category: z.enum(focusCategories),
  task_id: z.uuid().nullable(),
});

export const projectStatuses = ['planning', 'active', 'on_hold', 'completed', 'archived'] as const;
/** The categories everyone has. The owner's own are records, and a project names those by id. */
export const projectCategories = ['work', 'personal', 'learning', 'home', 'travel', 'money', 'other'] as const;
export const categoryColors = ['blue', 'green', 'yellow', 'orange', 'purple', 'grey'] as const;
export const projectIcons = ['folder', 'briefcase', 'code', 'book', 'home', 'plane', 'heart', 'camera', 'music', 'palette', 'store', 'rocket'] as const;

export const projectSchema = z.object({
  ...systemFields,
  name: title('Name this project'),
  description: z.string().trim().max(5000, 'Keep it under 5,000 characters'),
  category: z.string().regex(/^[a-z0-9_-]{1,40}$/, 'Choose a category'),
  status: z.enum(projectStatuses),
  priority: z.enum(goalPriorities),
  icon: z.enum(projectIcons),
  start_on: day,
  due_on: day,
  /** Set by hand. Null means it is worked out from the tasks and milestones. */
  progress: z.number().int().min(0).max(100).nullable(),
  completed_at: z.string().nullable(),
});

export const projectCategorySchema = z.object({
  ...systemFields,
  name: z.string().trim().min(1, 'Name this category').max(40, 'Keep it under 40 characters'),
  color: z.enum(categoryColors),
});

export const milestoneSchema = z.object({
  ...systemFields,
  project_id: z.uuid(),
  title: title('Name this milestone'),
  due_on: day,
  completed_at: z.string().nullable(),
});

export const habitSchema = z.object({
  ...systemFields,
  title: title('Name this habit'),
  description: z.string().trim().max(5000, 'Keep it under 5,000 characters'),
  category: z.enum(goalCategories),
  /** The chosen days, 0 for Sunday. Empty means any day, "per_week" times. */
  weekdays: z.array(z.number().int().min(0).max(6)),
  per_week: z.number().int().min(1).max(7),
  start_on: z.iso.date('Choose a date'),
  goal_id: z.uuid().nullable(),
  archived_at: z.string().nullable(),
});

/** One finished day of a habit. */
export const habitLogSchema = z.object({
  ...systemFields,
  habit_id: z.uuid(),
  day: z.iso.date(),
});

export const journalSchema = z.object({
  ...systemFields,
  day: z.iso.date('Choose a date'),
  title: z.string().trim().max(200, 'Keep it under 200 characters'),
  /** Markdown. */
  body: z.string().max(100_000, 'Keep it under 100,000 characters'),
  mood: z.number().int().min(1).max(5).nullable(),
  tags,
  /** A moment to remember, shown on the life timeline. */
  important: z.boolean(),
});

export const purgeableEntities = ['notes', 'captures', 'journal_entries'] as const;
export type PurgeableEntity = (typeof purgeableEntities)[number];

/** Says that a note, capture or journal entry was deleted forever, so no device keeps it or brings it back. */
export const purgeSchema = z.object({
  ...systemFields,
  entity: z.enum(purgeableEntities),
  record_id: z.uuid(),
});

export const themes = ['system', 'light', 'dark'] as const;
export const accents = ['lemon', 'rhododendron', 'lapis', 'pine', 'marigold', 'juniper'] as const;
export const logos = ['path', 'cup', 'home', 'danphe'] as const;
export const dateFormats = ['day-month', 'month-day', 'iso'] as const;
export const widgetIds = [
  'welcome', 'trend', 'focus', 'tasks', 'agenda',
  'balance', 'spent', 'earned', 'tasks_done', 'goals_active', 'week', 'notes', 'captured',
  'goals', 'projects', 'habits', 'spending', 'transactions', 'day', 'inbox', 'capture', 'sync',
] as const;
/** What Overview shows until the owner arranges it. The rest can be switched on in Settings. */
const startingWidgets: readonly string[] = ['welcome', 'trend', 'focus', 'tasks', 'agenda'];
export type Accent = (typeof accents)[number];
export type WidgetId = (typeof widgetIds)[number];

const widgetSchema = z.object({ id: z.string(), visible: z.boolean() });

export const preferencesSchema = z.object({
  ...systemFields,
  display_name: z.string().trim().max(80, 'Keep it under 80 characters'),
  theme: z.enum(themes),
  /** The colour theme. */
  accent: z.enum(accents),
  logo: z.enum(logos).default('path'),
  currency: z.string().regex(/^[A-Z]{3}$/, 'Use a three-letter code such as NPR'),
  timezone: z.string().refine(isTimezone, 'Unknown time zone'),
  date_format: z.enum(dateFormats),
  week_start: z.number().int().min(0).max(6),
  overview_widgets: z.array(widgetSchema),
});

export const deviceSchema = z.object({
  ...systemFields,
  name: z.string().trim().min(1, 'Give this device a name').max(80, 'Keep it under 80 characters'),
  platform: z.enum(['web', 'macos', 'android']),
  last_seen_at: z.string(),
});

/** Add a synced table here, in src/data/db.ts and in a migration. A table comes after those it points to. */
export const entitySchemas = {
  captures: captureSchema,
  preferences: preferencesSchema,
  devices: deviceSchema,
  project_categories: projectCategorySchema,
  projects: projectSchema,
  project_milestones: milestoneSchema,
  accounts: accountSchema,
  transactions: transactionSchema,
  goals: goalSchema,
  goal_checkins: goalCheckinSchema,
  habits: habitSchema,
  habit_logs: habitLogSchema,
  journal_entries: journalSchema,
  notes: noteSchema,
  tasks: taskSchema,
  events: eventSchema,
  focus_sessions: focusSessionSchema,
  purges: purgeSchema,
} as const;

export type Entity = keyof typeof entitySchemas;
export type EntityRecord<E extends Entity = Entity> = z.infer<(typeof entitySchemas)[E]>;
type SystemField = 'id' | 'rev' | 'created_at' | 'updated_at';
export type EntityPatch<E extends Entity = Entity> = Partial<Omit<EntityRecord<E>, SystemField>>;
export type Capture = EntityRecord<'captures'>;
export type Preferences = Omit<EntityRecord<'preferences'>, SystemField | 'deleted_at'>;
export type Device = EntityRecord<'devices'>;
export type Account = EntityRecord<'accounts'>;
export type Transaction = EntityRecord<'transactions'>;

export type Goal = EntityRecord<'goals'>;
export type GoalCheckin = EntityRecord<'goal_checkins'>;
export type Note = EntityRecord<'notes'>;
export type Task = EntityRecord<'tasks'>;
export type CalendarEvent = EntityRecord<'events'>;
export type FocusSession = EntityRecord<'focus_sessions'>;
export type Project = EntityRecord<'projects'>;
export type ProjectCategory = EntityRecord<'project_categories'>;
export type Milestone = EntityRecord<'project_milestones'>;
export type Habit = EntityRecord<'habits'>;
export type HabitLog = EntityRecord<'habit_logs'>;
export type JournalEntry = EntityRecord<'journal_entries'>;
export type Purge = EntityRecord<'purges'>;
export type Repeat = NonNullable<Task['repeats']>;

export const entityNames = Object.keys(entitySchemas) as Entity[];

/** A record from the server with its values in the form the app uses. */
export function parseRecord<E extends Entity>(entity: E, row: EntityRecord<E>): EntityRecord<E> {
  const parsed = entitySchemas[entity].safeParse(row);
  // A newer app may have saved a value this one does not know. Show it rather than drop it.
  return parsed.success ? (parsed.data as EntityRecord<E>) : row;
}

/** The fields of an entity that a device may write. */
export function writableFields(entity: Entity): string[] {
  const system = new Set(['id', 'rev', 'created_at', 'updated_at']);
  return Object.keys(entitySchemas[entity].shape).filter((field) => !system.has(field));
}

export const defaultPreferences: Preferences = {
  display_name: '',
  theme: 'dark',
  accent: 'lemon',
  logo: 'path',
  currency: 'NPR',
  timezone: 'Asia/Kathmandu',
  date_format: 'day-month',
  week_start: 0,
  overview_widgets: [],
};

/** The saved widget order, with unknown widgets dropped and new ones added at the end. */
export function resolveWidgets(saved: Preferences['overview_widgets']): { id: WidgetId; visible: boolean }[] {
  const known = saved.filter((w): w is { id: WidgetId; visible: boolean } => widgetIds.includes(w.id as WidgetId));
  const missing = widgetIds.filter((id) => !known.some((w) => w.id === id));
  const added = missing.map((id) => ({ id, visible: startingWidgets.includes(id) }));
  return [...added.filter((w) => w.id === 'welcome'), ...known, ...added.filter((w) => w.id !== 'welcome')];
}

function isTimezone(value: string): boolean {
  try {
    new Intl.DateTimeFormat('en', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}
