import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { importData, LocalDb, save } from '@/data';
import { addNote, addTask, changeNote, changeProject, changeTask, parseTags, splitTitle } from '@/records';
import {
  calendarEntries, focusStats, formatDuration, goalStatus, linkedTitles, linksToMarkdown, nextDue, noteGraph, occurrences, positionBetween, projectStatus, relatedNotes, sideBySide, zonedTime,
  type CalendarEvent, type FocusSession, type Goal, type GoalCheckin, type Milestone, type Note, type Project, type Repeat, type Task,
} from '@/shared';

const KTM = 'Asia/Kathmandu';
const system = { rev: 0, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z', deleted_at: null };
const repeat = (values: Partial<Repeat>): Repeat => ({ unit: 'day', every: 1, weekdays: [], day: 1, until: null, ...values });

describe('repeats', () => {
  it('counts from the due date and skips days that have passed', () => {
    expect(nextDue('2026-12-01', repeat({ every: 3 }), '2026-12-08')).toBe('2026-12-10');
    expect(nextDue('2026-12-10', repeat({}), '2026-12-08')).toBe('2026-12-11');
    expect(nextDue('2026-12-28', repeat({ unit: 'week', every: 2 }), '2026-12-28')).toBe('2027-01-11');
  });
  it('keeps to the chosen weekdays, every second week', () => {
    // 28 December 2026 is a Monday.
    const every = repeat({ unit: 'week', every: 2, weekdays: [1, 4] });
    expect(nextDue('2026-12-28', every, '2026-12-28')).toBe('2026-12-31');
    expect(nextDue('2026-12-28', every, '2026-12-31')).toBe('2027-01-11');
  });
  it('returns to the 31st after a short month, and to 29 February', () => {
    const monthly = repeat({ unit: 'month', day: 31 });
    expect(nextDue('2027-01-31', monthly, '2027-01-31')).toBe('2027-02-28');
    expect(nextDue('2027-02-28', monthly, '2027-02-28')).toBe('2027-03-31');
    expect(nextDue('2028-02-29', repeat({ unit: 'year', day: 29 }), '2031-06-01')).toBe('2032-02-29');
  });
  it('ends on its last day', () => {
    expect(nextDue('2026-12-01', repeat({ until: '2026-12-02' }), '2026-12-01')).toBe('2026-12-02');
    expect(nextDue('2026-12-02', repeat({ until: '2026-12-02' }), '2026-12-02')).toBeNull();
  });
});

describe('calendar', () => {
  const event = (values: Partial<CalendarEvent>): CalendarEvent =>
    ({ ...system, id: 'e', title: 'x', description: '', location: '', all_day: false, starts_at: '', ends_at: '', repeats: null, task_id: null, project_id: null, important: false, ...values });
  const days = (e: CalendarEvent, from: string, to: string, zone = KTM) => occurrences(e, from, to, zone).map((o) => [o.day, o.endDay, o.start, o.end]);

  it('turns a day and time in a zone into a moment and back', () => {
    expect(zonedTime('2026-12-28', 0, KTM).toISOString()).toBe('2026-12-27T18:15:00.000Z');
    expect(zonedTime('2026-07-01', 540, 'America/New_York').toISOString()).toBe('2026-07-01T13:00:00.000Z');
    expect(zonedTime('2026-03-08', 540, 'America/New_York').toISOString()).toBe('2026-03-08T13:00:00.000Z');
  });
  it('shows an event on its day in Kathmandu, and ends it at midnight', () => {
    const late = event({ starts_at: zonedTime('2026-12-28', 22 * 60, KTM).toISOString(), ends_at: zonedTime('2026-12-29', 0, KTM).toISOString() });
    expect(days(late, '2026-12-01', '2026-12-31')).toEqual([['2026-12-28', '2026-12-28', 1320, 1440]]);
  });
  it('keeps whole days the same in every time zone', () => {
    const trip = event({ all_day: true, starts_at: '2026-12-28T00:00:00+00:00', ends_at: '2026-12-30T00:00:00+00:00' });
    for (const zone of [KTM, 'America/New_York']) expect(days(trip, '2026-12-30', '2027-01-05', zone)).toEqual([['2026-12-28', '2026-12-30', null, null]]);
  });
  it('finds repeats in a range that starts long after the first one', () => {
    const weekly = event({ starts_at: '2020-01-06T04:15:00Z', ends_at: '2020-01-06T05:15:00Z', repeats: repeat({ unit: 'week' }) });
    expect(days(weekly, '2026-12-27', '2027-01-09').map(([day]) => day)).toEqual(['2026-12-28', '2027-01-04']);
  });
  it('places overlapping events side by side', () => {
    expect(sideBySide([{ start: 0, end: 60 }, { start: 30, end: 90 }, { start: 60, end: 120 }, { start: 200, end: 260 }])).toEqual([
      { column: 0, of: 2 }, { column: 1, of: 2 }, { column: 0, of: 2 }, { column: 0, of: 1 },
    ]);
  });
});

describe('goals', () => {
  const goal = { ...system, id: 'g', title: 'Run', description: '', category: 'fitness', priority: 'high', due_on: null, achieved_at: null } as Goal;
  const check = (day: string, progress: number, hour = 6) => ({ ...system, id: day + hour, goal_id: 'g', checked_at: zonedTime(day, hour * 60, KTM).toISOString(), progress, note: '' }) as GoalCheckin;
  const status = (checkins: GoalCheckin[], today = '2026-12-28') => goalStatus(goal, checkins, today, KTM);

  it('counts days in a row by the local calendar, and keeps the streak until today ends', () => {
    // 5 AM in Kathmandu is still the day before in UTC.
    const list = [check('2026-12-25', 10, 5), check('2026-12-26', 20, 5), check('2026-12-27', 30, 5), check('2026-12-27', 35, 23)];
    expect(status(list)).toMatchObject({ progress: 35, streak: 3, checkedToday: false });
    expect(status([...list, check('2026-12-28', 40, 5)])).toMatchObject({ streak: 4, checkedToday: true });
    expect(status(list, '2026-12-29').streak).toBe(0);
  });
  it('compares the last two weeks with the two before', () => {
    expect(status([check('2026-12-10', 10), check('2026-12-20', 40)]).momentum).toBe('accelerating');
    expect(status([check('2026-12-10', 30), check('2026-12-20', 40)]).momentum).toBe('coasting');
    expect(status([check('2026-11-10', 30)]).momentum).toBe('stalling');
    expect(goalStatus({ ...goal, created_at: '2026-12-27T00:00:00Z' }, [], '2026-12-28', KTM).momentum).toBeNull();
  });
});

describe('projects', () => {
  const project = { ...system, id: 'p', name: 'Trip', description: '', category: 'travel', status: 'active', priority: 'medium', icon: 'plane', start_on: null, due_on: '2026-12-30', progress: null, completed_at: null } as Project;
  const task = (status: string, project_id: string | null = 'p') => ({ ...system, id: status, status, project_id }) as Task;
  const step = (id: string, completed_at: string | null, due_on: string | null = null) => ({ ...system, id, project_id: 'p', title: id, due_on, completed_at }) as Milestone;

  it('counts tasks and milestones, without cancelled ones and those of other projects', () => {
    const tasks = [task('done'), task('todo'), task('cancelled'), task('doing', null)];
    expect(projectStatus(project, tasks, [step('a', '2026-12-01T00:00:00Z'), step('b', null)])).toEqual({ progress: 50, tasks: { done: 1, all: 2 }, milestones: { done: 1, all: 2 } });
    expect(projectStatus(project, [], []).progress).toBe(0);
    expect(projectStatus({ ...project, progress: 80 }, tasks, []).progress).toBe(80);
    expect(projectStatus({ ...project, status: 'completed', progress: 80 }, tasks, []).progress).toBe(100);
  });
  it('puts deadlines and milestones on the calendar, except of archived projects', () => {
    const entries = (p: Project) => calendarEntries({ events: [], tasks: [], goals: [], projects: [p], milestones: [step('Permits', null, '2026-12-29')] }, '2026-12-28', '2026-12-31', KTM).map((e) => [e.day, e.title]);
    expect(entries(project)).toEqual([['2026-12-29', 'Permits'], ['2026-12-30', 'Trip']]);
    expect(entries({ ...project, status: 'archived' })).toEqual([]);
  });
});

describe('focus time', () => {
  it('adds up by the local day, week and month', () => {
    const session = (day: string, hour: number, minutes: number, category = 'work') =>
      ({ ...system, id: day + hour, started_at: zonedTime(day, hour * 60, KTM).toISOString(), seconds: minutes * 60, planned_seconds: 1500, category, task_id: null }) as FocusSession;
    // Monday 28 December 2026. The week starts on Sunday, and 1 AM is still the day before in UTC.
    const stats = focusStats([session('2026-12-28', 1, 25), session('2026-12-27', 9, 50, 'learning'), session('2026-12-26', 9, 30), session('2026-11-30', 9, 60)], '2026-12-28', KTM, 0);
    expect(stats).toEqual({ today: 1500, week: 4500, month: 6300, sessionsToday: 1, streak: 3, categories: [{ category: 'learning', seconds: 3000 }, { category: 'work', seconds: 1500 }] });
    expect([0, 20, 1500, 3600, 4800].map(formatDuration)).toEqual(['0m', '1m', '25m', '1h', '1h 20m']);
  });
});

describe('notes', () => {
  const note = (id: string, title: string, body = '', tags: string[] = []) => ({ ...system, id, title, body, tags, pinned: false, archived_at: null }) as Note;

  it('finds links whatever their case, once each, and never to itself', () => {
    const notes = [note('a', 'Plan', 'See [[ideas]], [[Ideas ]] and [[Plan]] or [[Nowhere]]'), note('b', 'Ideas')];
    const graph = noteGraph(notes);
    expect(graph.links).toEqual([{ from: 'a', to: 'b' }]);
    expect([...graph.back.get('b')!]).toEqual(['a']);
    expect(linkedTitles('[[a]] [[]] [[a]] [b]')).toEqual(['a']);
    expect(linksToMarkdown('[[My *note*]]')).toBe('[My \\*note\\*](#note=My%20*note*)');
  });
  it('suggests notes that share tags and are not linked yet', () => {
    const notes = [note('a', 'A', '[[B]]', ['x', 'y']), note('b', 'B', '', ['x']), note('c', 'C', '', ['x']), note('d', 'D', '', ['x', 'y']), note('e', 'E')];
    expect(relatedNotes(notes[0]!, notes, noteGraph(notes)).map((n) => n.id)).toEqual(['d', 'c']);
  });
  it('reads tags and titles from plain text', () => {
    expect(parseTags('#Work, work, , Big idea ')).toEqual(['work', 'big idea']);
    expect(splitTitle('Buy milk\nand eggs')).toEqual({ title: 'Buy milk', body: 'and eggs' });
    expect(splitTitle('x'.repeat(300)).body).toHaveLength(300);
  });
});

it('puts a dropped task between its neighbours', () => {
  expect([positionBetween(undefined, undefined), positionBetween(undefined, 3), positionBetween(3, undefined), positionBetween(1, 2)]).toEqual([0, 2, 4, 1.5]);
});

describe('saving', () => {
  let db: LocalDb;
  beforeEach(() => {
    db = new LocalDb(crypto.randomUUID());
  });
  afterEach(() => db.delete());

  it('finishing a repeating task adds the next one, and only once', async () => {
    const task = await addTask(db, { title: 'Pay rent', due_on: '2026-12-28', repeats: repeat({ unit: 'month', day: 28 }), subtasks: [{ id: 's', title: 'Call', done: true }] });
    await changeTask(db, task, { status: 'done' }, '2026-12-28');
    const next = async () => (await db.tasks.toArray()).filter((t) => t.id !== task.id && !t.deleted_at);
    expect(await next()).toMatchObject([{ title: 'Pay rent', due_on: '2027-01-28', status: 'todo', completed_at: null, subtasks: [{ done: false }] }]);
    const done = (await db.tasks.get(task.id))!;
    expect(done.completed_at).not.toBeNull();

    await changeTask(db, done, { status: 'todo' }, '2026-12-28');
    expect(await next()).toEqual([]);
    expect((await db.tasks.get(task.id))!.completed_at).toBeNull();
    await changeTask(db, (await db.tasks.get(task.id))!, { status: 'done' }, '2026-12-28');
    expect(await next()).toHaveLength(1);
  });

  it('a project remembers when it was completed, also in the archive', async () => {
    const created = await save(db, 'projects', crypto.randomUUID(), { name: 'Trip', description: '', category: 'travel', status: 'active', priority: 'low', icon: 'plane', start_on: null, due_on: null, progress: null, completed_at: null, deleted_at: null });
    const completed = await changeProject(db, created, { status: 'completed' });
    expect(completed.completed_at).not.toBeNull();
    expect((await changeProject(db, completed, { status: 'archived' })).completed_at).toBe(completed.completed_at);
    expect((await changeProject(db, completed, { status: 'active' })).completed_at).toBeNull();
  });

  it('records from before projects existed can still be changed and imported', async () => {
    const task = await addTask(db, { title: 'Old' });
    const { project_id: _, planned_on: __, ...old } = task;
    await db.tasks.put(old as Task);
    await save(db, 'tasks', task.id, { priority: 'high' });
    expect(await db.tasks.get(task.id)).toMatchObject({ priority: 'high', project_id: null });
    const file = { format: 'personal-os-export', version: 1, exported_at: '', records: { tasks: [{ ...old, id: crypto.randomUUID() }] } };
    expect((await importData(db, JSON.stringify(file), crypto.randomUUID())).added).toBe(1);
  });

  it('the next repeat stays in the project', async () => {
    const project_id = crypto.randomUUID();
    const task = await addTask(db, { title: 'Call', due_on: '2026-12-28', planned_on: '2026-12-28', project_id, repeats: repeat({}) });
    await changeTask(db, task, { status: 'done' }, '2026-12-28');
    expect((await db.tasks.toArray()).find((t) => t.id !== task.id)).toMatchObject({ project_id, planned_on: null, due_on: '2026-12-29' });
  });

  it('renaming a note keeps the links to it', async () => {
    const target = await addNote(db, { title: 'Ideas' });
    const from = await addNote(db, { title: 'Plan', body: 'See [[ideas]] and [[Other]]' });
    await changeNote(db, target, { title: 'Good ideas' });
    expect((await db.notes.get(from.id))!.body).toBe('See [[Good ideas]] and [[Other]]');
  });
});
