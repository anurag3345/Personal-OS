import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { migrate } from '../database/scripts/lib.mjs';
import { entityNames, writableFields } from '@/shared';

const alice = '11111111-1111-4111-8111-111111111111';
const mallory = '22222222-2222-4222-8222-222222222222';

let db: PGlite;

/** Runs as the Data API does: the authenticated role, with the user's id in the token. */
async function as<T = Record<string, unknown>>(user: string | null, sql: string, params: unknown[] = [], role = 'authenticated') {
  return db.transaction(async (tx) => {
    await tx.exec(`set local role ${role}`);
    await tx.query("select set_config('request.jwt.claims', $1, true)", [user ? JSON.stringify({ sub: user }) : '']);
    return (await tx.query<T>(sql, params)).rows;
  });
}

type Result = { mutation_id: string; status: string; row: Record<string, any>; error?: string };

function change(record_id: string, patch: object, options: { base?: object | null; at?: string; entity?: string } = {}) {
  return {
    mutation_id: randomUUID(),
    entity: options.entity ?? 'captures',
    record_id,
    patch,
    base: options.base ?? null,
    edited_at: options.at ?? '2026-01-01T10:00:00.000Z',
  };
}
async function push(mutations: object[], user = alice) {
  const [row] = await as<{ r: Result[] }>(user, 'select sync_push($1, $2) as r', [user, JSON.stringify(mutations)]);
  return row!.r;
}
async function pull(cursor = 0, limit = 500, user = alice) {
  const [row] = await as<{ r: any }>(user, 'select sync_pull($1, $2, $3) as r', [user, cursor, limit]);
  return row!.r;
}
const capture = (body: string) => ({ body, captured_at: '2026-01-01T09:00:00.000Z', archived_at: null, deleted_at: null });

beforeAll(async () => {
  db = new PGlite();
  await migrate({ query: (s: string, p?: unknown[]) => db.query(s, p), exec: (s: string) => db.exec(s) });
}, 60_000);

beforeEach(async () => {
  await db.exec('truncate purges, habit_logs, habits, journal_entries, project_milestones, projects, project_categories, focus_sessions, events, tasks, notes, goal_checkins, goals, transactions, accounts, captures, preferences, devices, sync_state, sync_mutations, record_history');
});

describe('access', () => {
  it('protects every table in the public schema', async () => {
    const { rows } = await db.query(`
      select c.relname from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
        and (not c.relrowsecurity
          or not exists (select from pg_policy p where p.polrelid = c.oid)
          or has_table_privilege('anonymous', c.oid, 'select, insert, update, delete')
          or has_table_privilege('authenticated', c.oid, 'delete, truncate'))`);
    expect(rows).toEqual([]);
  });

  it('gives visitors who are not signed in nothing', async () => {
    await expect(as(null, 'select * from captures', [], 'anonymous')).rejects.toThrow(/permission denied/);
    await expect(as(null, 'select sync_pull($1, 0)', [alice], 'anonymous')).rejects.toThrow(/permission denied/);
    await expect(as(null, 'select sync_pull($1, 0)', [alice])).rejects.toThrow(/not signed in/);
  });

  it('keeps one account from reading, changing or impersonating another', async () => {
    const id = randomUUID();
    await push([change(id, capture('private'))]);

    expect(await as(mallory, 'select * from captures')).toEqual([]);
    expect((await pull(0, 500, mallory)).changes).toEqual([]);
    expect(await as(mallory, "update captures set body = 'x' returning id")).toEqual([]);
    expect((await push([change(id, { body: 'stolen' })], mallory))[0]!.status).toBe('rejected');
    await expect(as(mallory, 'select sync_push($1, $2)', [alice, '[]'])).rejects.toThrow(/different user/);
    await expect(
      as(mallory, `insert into captures (id, user_id, updated_at, field_times, body, captured_at)
                   values ($1, $2, now(), '{}', 'planted', now())`, [randomUUID(), alice]),
    ).rejects.toThrow(/row-level security/);

    expect((await pull()).changes[0].row.body).toBe('private');
  });

  it('does not let a device delete rows or write system columns', async () => {
    await expect(as(alice, 'delete from captures')).rejects.toThrow(/permission denied/);
    const [result] = await push([change(randomUUID(), { ...capture('a'), user_id: mallory })]);
    expect(result).toMatchObject({ status: 'rejected', error: expect.stringContaining('user_id') });
  });
});

describe('sync', () => {
  it('applies a resent change only once', async () => {
    const mutation = change(randomUUID(), capture('Rs 500 lunch'));
    expect((await push([mutation]))[0]!.status).toBe('applied');
    const before = await pull();
    const [again] = await push([mutation]);
    expect(again).toMatchObject({ status: 'duplicate', row: { body: 'Rs 500 lunch' } });
    expect(await pull()).toEqual(before);
  });

  it('keeps edits to different fields from two devices', async () => {
    const id = randomUUID();
    await push([change(id, capture('draft'))]);
    await push([change(id, { body: 'final' }, { base: { body: 'draft' }, at: '2026-01-02T10:00:00Z' })]);
    const [result] = await push([
      change(id, { archived_at: '2026-01-01T12:00:00Z' }, { base: { archived_at: null }, at: '2026-01-01T12:00:00Z' }),
    ]);
    expect(result!.status).toBe('applied');
    expect(result!.row).toMatchObject({ body: 'final', archived_at: '2026-01-01T12:00:00+00:00' });
  });

  it.each([
    ['later', '2026-01-03T10:00:00Z', 'phone', 'mac'],
    ['earlier', '2026-01-01T11:00:00Z', 'mac', 'phone'],
  ])('keeps the newest edit when the phone edited %s, and saves the other', async (_, at, winner, loser) => {
    const id = randomUUID();
    await push([change(id, capture('original'))]);
    await push([change(id, { body: 'mac' }, { base: { body: 'original' }, at: '2026-01-02T10:00:00Z' })]);
    const [result] = await push([change(id, { body: 'phone' }, { base: { body: 'original' }, at })]);
    expect(result).toMatchObject({ status: 'conflict', row: { body: winner } });
    expect(await as(alice, 'select lost_values, kept_values from record_history')).toEqual([
      { lost_values: { body: loser }, kept_values: { body: winner } },
    ]);
  });

  it('does not let a fast clock win later conflicts', async () => {
    const id = randomUUID();
    const [result] = await push([change(id, capture('from 2099'), { at: '2099-01-01T00:00:00Z' })]);
    expect(new Date(result!.row.updated_at).getTime()).toBeLessThanOrEqual(Date.now() + 1000);
  });

  it('treats a chain of offline edits to one record as no conflict', async () => {
    const id = randomUUID();
    const deleted = '2026-01-01T10:01:00.000Z';
    const results = await push([
      change(id, capture('a')),
      change(id, { deleted_at: deleted }, { base: { deleted_at: null }, at: deleted }),
      change(id, { deleted_at: null }, { base: { deleted_at: deleted }, at: '2026-01-01T10:02:00.000Z' }),
    ]);
    expect(results.map((r) => r.status)).toEqual(['applied', 'applied', 'applied']);
    expect(results[2]!.row.deleted_at).toBeNull();
  });

  it('rejects one bad change without losing the good ones around it', async () => {
    const results = await push([
      change(randomUUID(), capture('first')),
      change(randomUUID(), capture('   ')),
      change(randomUUID(), {}, { entity: 'pg_authid' }),
      change(randomUUID(), capture('last')),
    ]);
    expect(results.map((r) => r.status)).toEqual(['applied', 'rejected', 'rejected', 'applied']);
    expect((await pull()).changes).toHaveLength(2);
  });

  it('pages through changes in order and reports deletions', async () => {
    const ids = Array.from({ length: 5 }, () => randomUUID());
    await push(ids.map((id, i) => change(id, capture(`note ${i}`))));
    const first = await pull(0, 2);
    expect(first).toMatchObject({ has_more: true, cursor: 2 });
    const rest = await pull(first.cursor, 100);
    expect(rest).toMatchObject({ has_more: false, cursor: 5, last_rev: 5 });

    await push([change(ids[0]!, { deleted_at: '2026-01-05T00:00:00Z' }, { base: { deleted_at: null }, at: '2026-01-05T00:00:00Z' })]);
    const news = await pull(rest.cursor);
    expect(news.changes).toHaveLength(1);
    expect(news.changes[0].row).toMatchObject({ id: ids[0], deleted_at: '2026-01-05T00:00:00+00:00' });
  });

  it('refuses changes meant for the database as it was before a restore', async () => {
    const [{ epoch }] = (await as<{ epoch: string }>(alice, 'select epoch from sync_epoch')) as [{ epoch: string }];
    const send = (value: string) => as(alice, "select sync_push($1, '[]', $2)", [alice, value]);
    await expect(send(epoch)).resolves.toHaveLength(1);
    await expect(send(randomUUID())).rejects.toMatchObject({ code: '55000' });
  });

  it('allows one preferences row per owner', async () => {
    expect((await push([change(alice, { theme: 'dark' }, { entity: 'preferences' })]))[0]).toMatchObject({
      status: 'applied', row: { theme: 'dark', currency: 'NPR', timezone: 'Asia/Kathmandu' },
    });
    expect((await push([change(randomUUID(), { theme: 'dark' }, { entity: 'preferences' })]))[0]!.status).toBe('rejected');
  });
});

describe('money', () => {
  const account = { name: 'eSewa', kind: 'esewa', currency: 'NPR', opening_balance: '1000.10' };
  const lunch = (account_id: string) => ({ account_id, kind: 'expense', amount: '250.20', category: 'food', occurred_on: '2026-12-28', note: '' });

  it('adds a resent expense only once, to the exact amount', async () => {
    const [a, t] = [randomUUID(), randomUUID()];
    const expense = change(t, lunch(a), { entity: 'transactions' });
    await push([change(a, account, { entity: 'accounts' }), expense]);
    expect((await push([expense]))[0]!.status).toBe('duplicate');
    expect(await as(alice, 'select sum(amount)::text as total from transactions')).toEqual([{ total: '250.20' }]);
  });

  it('keeps the first amount and waits for the owner when two devices disagree', async () => {
    const [a, t] = [randomUUID(), randomUUID()];
    await push([change(a, account, { entity: 'accounts' }), change(t, lunch(a), { entity: 'transactions' })]);
    const edit = (amount: string, at: string) =>
      push([change(t, { amount }, { entity: 'transactions', base: { amount: '250.20' }, at })]);
    await edit('300.00', '2026-01-02T00:00:00Z');
    const [result] = await edit('900.00', '2026-01-03T00:00:00Z');
    expect(result).toMatchObject({ status: 'conflict', row: { amount: 300 } });
    expect(await as(alice, 'select lost_values, reviewed_at from record_history')).toEqual([{ lost_values: { amount: 900 }, reviewed_at: null }]);
    expect(await as(alice, 'update record_history set reviewed_at = now() returning entity')).toEqual([{ entity: 'transactions' }]);
    await expect(as(alice, "update record_history set lost_values = '{}'")).rejects.toThrow(/permission denied/);
  });

  it('refuses an expense on an account that belongs to someone else', async () => {
    const a = randomUUID();
    await push([change(a, account, { entity: 'accounts' })]);
    expect((await push([change(randomUUID(), lunch(a), { entity: 'transactions' })], mallory))[0]!.status).toBe('rejected');
  });
});

describe('tasks, notes, goals and events', () => {
  const common = { deleted_at: null };
  const goal = { ...common, title: 'Run', description: '', category: 'fitness', priority: 'high', due_on: '2027-01-01', achieved_at: null };
  const task = (goal_id: string | null) => ({
    ...common, title: 'Shoes', description: '', status: 'todo', priority: 'urgent', start_on: null, due_on: '2026-12-30', tags: ['a', 'b c'], subtasks: [{ id: 's', title: 'x', done: false }],
    repeats: { unit: 'week', every: 1, weekdays: [1], day: 30, until: null }, goal_id, note_id: null, position: -1.5, completed_at: null,
  });

  it('stores lists, repeats and links, and clears them again', async () => {
    const [g, t, e] = [randomUUID(), randomUUID(), randomUUID()];
    const event = { ...common, title: 'Fitting', description: '', location: '', all_day: false, starts_at: '2026-12-30T04:15:00Z', ends_at: '2026-12-30T05:15:00Z', repeats: null, task_id: t };
    const first = await push([
      change(g, goal, { entity: 'goals' }), change(t, task(g), { entity: 'tasks' }), change(e, event, { entity: 'events' }),
      change(randomUUID(), { goal_id: g, checked_at: '2026-12-28T01:00:00Z', progress: 40, note: '', deleted_at: null }, { entity: 'goal_checkins' }),
    ]);
    expect(first.map((r) => r.status)).toEqual(['applied', 'applied', 'applied', 'applied']);
    expect(first[1]!.row).toMatchObject({ tags: ['a', 'b c'], due_on: '2026-12-30', repeats: { weekdays: [1] }, position: -1.5 });
    const [cleared] = await push([change(t, { repeats: null, tags: [], goal_id: null }, { entity: 'tasks', base: { repeats: task(g).repeats, tags: ['a', 'b c'], goal_id: g } })]);
    expect(cleared).toMatchObject({ status: 'applied', row: { repeats: null, tags: [], goal_id: null } });
  });

  it('refuses links to records that belong to someone else', async () => {
    const g = randomUUID();
    await push([change(g, goal, { entity: 'goals' })]);
    expect((await push([change(randomUUID(), task(g), { entity: 'tasks' })], mallory))[0]!.status).toBe('rejected');
  });
});

describe('projects, habits and the journal', () => {
  const project = { name: 'Trip', description: '', category: 'travel', status: 'active', priority: 'medium', icon: 'plane', start_on: null, due_on: '2027-02-01', progress: null, completed_at: null, deleted_at: null };

  it('lets devices write exactly the fields the app knows', async () => {
    const rows = await as<{ name: string; fields: string[] }>(alice, 'select name, fields from sync_entities');
    expect(Object.fromEntries(rows.map((r) => [r.name, [...r.fields].sort()]))).toEqual(Object.fromEntries(entityNames.map((name) => [name, writableFields(name).sort()])));
    expect((await db.query("select name from sync_entities where ask_on_conflict order by name")).rows).toEqual([{ name: 'accounts' }, { name: 'transactions' }]);
  });

  it('links records to a project, but never to one of another account', async () => {
    const [mine, theirs, n] = [randomUUID(), randomUUID(), randomUUID()];
    await push([change(theirs, project, { entity: 'projects' })], mallory);
    const note = { title: 'Permits', body: '', tags: [], pinned: false, archived_at: null, deleted_at: null };
    const results = await push([
      change(mine, project, { entity: 'projects' }),
      change(n, { ...note, project_id: mine }, { entity: 'notes' }),
      change(randomUUID(), { ...note, project_id: theirs }, { entity: 'notes' }),
      change(randomUUID(), { project_id: mine, title: 'Go', due_on: null, completed_at: null, deleted_at: null }, { entity: 'project_milestones' }),
      change(mine, { progress: 101 }, { entity: 'projects' }),
    ]);
    expect(results.map((r) => r.status)).toEqual(['applied', 'applied', 'rejected', 'applied', 'rejected']);
    expect(results[1]!.row.project_id).toBe(mine);
  });

  it('keeps the owner’s own project categories, and a chosen logo', async () => {
    const [category, project] = [randomUUID(), randomUUID()];
    const values = { name: 'Site', description: '', category, status: 'active', priority: 'medium', icon: 'folder', start_on: null, due_on: null, progress: null, completed_at: null, deleted_at: null };
    const results = await push([
      change(category, { name: 'Client work', color: 'purple', deleted_at: null }, { entity: 'project_categories' }),
      change(project, values, { entity: 'projects' }),
      change(randomUUID(), { ...values, category: 'Not a category' }, { entity: 'projects' }),
      change(randomUUID(), { name: ' ', color: 'blue', deleted_at: null }, { entity: 'project_categories' }),
    ]);
    expect(results.map((r) => r.status)).toEqual(['applied', 'applied', 'rejected', 'rejected']);
    expect(await as(mallory, 'select name from project_categories')).toEqual([]);
  });

  it('keeps one row for a habit ticked on two devices', async () => {
    const [habit, log] = [randomUUID(), randomUUID()];
    const tick = (deleted_at: string | null, options = {}) => change(log, { habit_id: habit, day: '2026-12-28', deleted_at }, { entity: 'habit_logs', ...options });
    await push([change(habit, { title: 'Read', description: '', category: 'learning', weekdays: [1, 3], per_week: 7, start_on: '2026-12-01', goal_id: null, archived_at: null, deleted_at: null }, { entity: 'habits' })]);
    expect((await push([tick(null), tick(null)])).map((r) => r.status)).toEqual(['applied', 'applied']);
    expect(await as(alice, 'select day::text from habit_logs')).toEqual([{ day: '2026-12-28' }]);
  });

  it('removes a journal entry for good', async () => {
    const id = randomUUID();
    await push([change(id, { day: '2026-12-28', title: '', body: 'Private', mood: 4, tags: [], important: false, deleted_at: null }, { entity: 'journal_entries' })]);
    await push([change(randomUUID(), { entity: 'journal_entries', record_id: id, deleted_at: null }, { entity: 'purges' })]);
    expect(await as(alice, 'select 1 from journal_entries')).toEqual([]);
  });
});

describe('deleting forever', () => {
  const note = { title: 'Secret', body: 'x', tags: [], pinned: false, archived_at: null, deleted_at: null };
  const task = (note_id: string) => ({
    title: 'Shoes', description: '', status: 'todo', priority: 'low', start_on: null, due_on: null, tags: [], subtasks: [], repeats: null, goal_id: null, note_id, position: 0, completed_at: null, deleted_at: null,
  });
  const purge = (record_id: string, user = alice) => push([change(randomUUID(), { entity: 'notes', record_id, deleted_at: null }, { entity: 'purges' })], user);

  it('removes the note and its history, keeps its tasks, and ignores late edits', async () => {
    const [n, t, late] = [randomUUID(), randomUUID(), randomUUID()];
    await push([change(n, note, { entity: 'notes' }), change(t, task(n), { entity: 'tasks' })]);
    await push([change(n, { body: 'other' }, { entity: 'notes', base: { body: 'never seen' }, at: '2026-01-02T00:00:00Z' })]);
    expect(await as(alice, 'select 1 from record_history')).toHaveLength(1);

    expect((await purge(n))[0]!.status).toBe('applied');
    expect(await as(alice, 'select 1 from notes')).toEqual([]);
    expect(await as(alice, 'select 1 from record_history')).toEqual([]);
    const [edit, added] = await push([change(n, { body: 'late' }, { entity: 'notes', base: { body: 'x' } }), change(late, task(n), { entity: 'tasks' })]);
    expect(edit).toMatchObject({ status: 'applied', row: null });
    expect(added).toMatchObject({ status: 'applied', row: { note_id: null } });
    const { changes } = await pull();
    expect(changes.map((c: any) => c.entity).sort()).toEqual(['purges', 'tasks', 'tasks']);
    expect(changes.every((c: any) => !('note_id' in c.row) || c.row.note_id === null)).toBe(true);
  });

  it('cannot touch another account', async () => {
    const n = randomUUID();
    await push([change(n, note, { entity: 'notes' })]);
    await purge(n, mallory);
    expect(await as(alice, 'select title from notes')).toEqual([{ title: 'Secret' }]);
    expect((await push([change(n, { body: 'still mine' }, { entity: 'notes', base: { body: 'x' } })]))[0]!.row.body).toBe('still mine');
  });
});

it('refuses a migration that was edited after it was applied', async () => {
  await db.query("update app_private.schema_migrations set checksum = 'old'");
  await expect(migrate({ query: (s: string) => db.query(s), exec: (s: string) => db.exec(s) })).rejects.toThrow(/edited/);
});
