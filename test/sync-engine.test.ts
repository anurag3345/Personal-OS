import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  discardRejected, exportData, importData, LocalDb, purge, retryRejected, save, SyncEngine, SyncError,
  type Mutation, type PullResult, type PushResult, type Transport,
} from '@/data';

const owner = '11111111-1111-4111-8111-111111111111';

/** A small stand-in for the server. The real SQL is tested in sync.test.ts. */
class FakeServer implements Transport {
  epoch = 'epoch-1';
  rows = new Map<string, any>();
  seen = new Set<string>();
  rev = 0;
  received: Mutation[][] = [];
  reject = new Set<string>();
  failure: 'before' | 'after' | null = null;

  async push(mutations: Mutation[], epoch?: string): Promise<PushResult[]> {
    if (this.failure === 'before') throw new SyncError('offline', 'no network');
    if (epoch && epoch !== this.epoch) throw new SyncError('restored', 'restored');
    this.received.push(mutations);
    const results = mutations.map((m): PushResult => {
      if (this.reject.has(String(m.patch.body))) return { mutation_id: m.mutation_id, status: 'rejected', error: 'no' };
      const duplicate = this.seen.has(m.mutation_id);
      if (!duplicate) this.write(m.entity, m.record_id, m.patch, m.edited_at);
      this.seen.add(m.mutation_id);
      return { mutation_id: m.mutation_id, status: duplicate ? 'duplicate' : 'applied', row: this.rows.get(m.record_id)?.row };
    });
    if (this.failure === 'after') throw new SyncError('offline', 'reply lost');
    return results;
  }
  purged = new Set<string>();
  write(entity: string, id: string, patch: object, at: string) {
    if (this.purged.has(id)) return;
    if (entity === 'purges') {
      const { record_id } = patch as { record_id: string };
      this.purged.add(record_id);
      this.rows.delete(record_id);
    }
    const row = { id, created_at: at, deleted_at: null, ...this.rows.get(id)?.row, ...patch, updated_at: at, rev: ++this.rev };
    this.rows.set(id, { entity, row });
  }
  async pull(cursor: number, limit: number): Promise<PullResult> {
    if (this.failure) throw new SyncError('offline', 'no network');
    const changes = [...this.rows.values()].filter((r) => r.row.rev > cursor).sort((a, b) => a.row.rev - b.row.rev).slice(0, limit);
    return {
      changes, cursor: changes.at(-1)?.row.rev ?? cursor, has_more: changes.length === limit, epoch: this.epoch, last_rev: this.rev,
    };
  }
}

const devices: LocalDb[] = [];
let count = 0;
function device(server: Transport) {
  const db = new LocalDb(`${owner}-${count++}`);
  devices.push(db);
  return { db, engine: new SyncEngine(db, server) };
}
const text = (body: string) => ({ body, captured_at: '2026-01-01T00:00:00.000Z', archived_at: null });

let server: FakeServer;
let id: string;
beforeEach(() => {
  server = new FakeServer();
  id = crypto.randomUUID();
});
afterEach(async () => {
  for (const db of devices.splice(0)) await db.delete();
});

describe('syncing', () => {
  it('carries a change made offline to another device', async () => {
    const phone = device(server);
    const mac = device(server);
    server.failure = 'before';
    await save(phone.db, 'captures', id, text('buy rice'));
    await phone.engine.sync();
    expect(phone.engine.getState().phase).toBe('offline');
    expect(await phone.db.outbox.count()).toBe(1);

    server.failure = null;
    await phone.engine.sync();
    await mac.engine.sync();
    expect(await phone.db.outbox.count()).toBe(0);
    expect(await mac.db.captures.get(id)).toMatchObject({ body: 'buy rice', rev: 1 });
  });

  it('resends the same change when the reply is lost', async () => {
    const { db, engine } = device(server);
    await save(db, 'captures', id, text('Rs 500'));
    server.failure = 'after';
    await engine.sync();
    server.failure = null;
    await engine.sync();
    expect(server.received).toHaveLength(2);
    expect(server.received[0]![0]!.mutation_id).toBe(server.received[1]![0]!.mutation_id);
    expect(server.rev).toBe(1);
    expect(await db.outbox.count()).toBe(0);
  });

  it('keeps an unsent edit when a newer server version arrives', async () => {
    const { db, engine } = device(server);
    await save(db, 'captures', id, text('original'));
    await engine.sync();
    server.write('captures', id, { archived_at: '2026-01-02T00:00:00Z' }, '2026-01-02T00:00:00Z');
    server.reject.add('my edit');
    await save(db, 'captures', id, { body: 'my edit' });
    await engine.sync();
    expect(await db.captures.get(id)).toMatchObject({ body: 'my edit', archived_at: '2026-01-02T00:00:00Z' });
  });

  it('holds a refused change until the owner retries or discards it', async () => {
    const { db, engine } = device(server);
    await save(db, 'captures', id, text('good'));
    await engine.sync();
    server.reject.add('bad');
    await save(db, 'captures', id, { body: 'bad' });
    await engine.sync();
    const [entry] = await db.outbox.toArray();
    expect(entry).toMatchObject({ error: 'no' });

    await engine.sync();
    expect(server.received).toHaveLength(2);
    await retryRejected(db, entry!.seq!);
    await engine.sync();
    expect(server.received).toHaveLength(3);

    await discardRejected(db, entry!.seq!);
    expect(await db.captures.get(id)).toMatchObject({ body: 'good' });
    expect(await db.outbox.count()).toBe(0);
  });

  it('gives a restored server back what it lost', async () => {
    const { db, engine } = device(server);
    await save(db, 'captures', id, text('in the backup'), '2026-01-01T00:00:00.000Z');
    await engine.sync();
    const backup = structuredClone(server.rows);
    const later = crypto.randomUUID();
    await save(db, 'captures', id, { body: 'edited after the backup' }, '2026-01-03T00:00:00.000Z');
    await save(db, 'captures', later, text('made after the backup'), '2026-01-03T00:00:00.000Z');
    await engine.sync();
    await save(db, 'captures', later, { body: 'and then edited, unsent' }, '2026-01-04T00:00:00.000Z');

    server.rows = backup;
    server.rev = 1;
    server.epoch = 'epoch-2';
    await engine.sync();

    expect(engine.getState().phase).toBe('idle');
    expect(server.rows.get(id).row.body).toBe('edited after the backup');
    expect(server.rows.get(later).row).toMatchObject({ body: 'and then edited, unsent', captured_at: '2026-01-01T00:00:00.000Z' });
    expect(await db.outbox.count()).toBe(0);
  });

  it('pulls every page', async () => {
    for (let i = 0; i < 1203; i++) server.write('captures', crypto.randomUUID(), text(`n${i}`), '2026-01-01T00:00:00Z');
    const { db, engine } = device(server);
    await engine.sync();
    expect(await db.captures.count()).toBe(1203);
  });
});

describe('storage', () => {
  it('rejects invalid data without recording anything', async () => {
    const { db } = device(server);
    await expect(save(db, 'captures', id, text('  '))).rejects.toThrow();
    expect([await db.captures.count(), await db.outbox.count()]).toEqual([0, 0]);
  });

  it('moves data between accounts through an export file', async () => {
    const from = device(server);
    const to = device(server);
    await save(from.db, 'captures', id, text('keep me'));
    await save(from.db, 'preferences', crypto.randomUUID(), {
      display_name: 'A', theme: 'dark', accent: 'pine', currency: 'NPR', timezone: 'Asia/Kathmandu',
      date_format: 'iso', week_start: 0, overview_widgets: [],
    });
    const file = JSON.stringify(await exportData(from.db));
    expect(await importData(to.db, file, owner)).toEqual({ added: 2, updated: 0, unchanged: 0, skipped: 0 });
    expect(await importData(to.db, file, owner)).toEqual({ added: 0, updated: 0, unchanged: 2, skipped: 0 });
    expect(await to.db.preferences.get(owner)).toMatchObject({ theme: 'dark' });
    expect(await to.db.outbox.count()).toBe(2);
  });

  it('imports nothing from a damaged file', async () => {
    const { db } = device(server);
    await save(db, 'captures', id, text('fine'));
    const file = await exportData(db);
    const other = device(server);
    file.records.captures!.push({ ...file.records.captures![0]!, id: 'not-an-id' });
    await expect(importData(other.db, JSON.stringify(file), owner)).rejects.toThrow(/damaged/);
    await expect(importData(other.db, '[]', owner)).rejects.toThrow(/not a Personal OS export/);
    expect(await other.db.captures.count()).toBe(0);
  });
});

describe('deleting forever', () => {
  it('reaches a device that was offline, and its late edit does not bring the record back', async () => {
    const phone = device(server);
    const mac = device(server);
    await save(phone.db, 'captures', id, text('secret'));
    await phone.engine.sync();
    await mac.engine.sync();

    await save(mac.db, 'captures', id, { body: 'edited on the way' });
    await purge(phone.db, 'captures', [id]);
    expect(await phone.db.captures.count()).toBe(0);
    await phone.engine.sync();
    await mac.engine.sync();
    await phone.engine.sync();
    for (const { db } of [phone, mac]) {
      expect(await db.captures.count()).toBe(0);
      expect(await db.outbox.count()).toBe(0);
    }
    expect(server.rows.has(id)).toBe(false);
  });

  it('holds after the server was restored from before it, and against an old export', async () => {
    const { db, engine } = device(server);
    await save(db, 'captures', id, text('secret'));
    await engine.sync();
    const file = JSON.stringify(await exportData(db));
    const old = new Map(server.rows);
    await purge(db, 'captures', [id]);
    await engine.sync();

    server.rows = old;
    server.purged.clear();
    server.epoch = 'epoch-2';
    await engine.sync();
    expect(await db.captures.count()).toBe(0);
    expect(server.rows.has(id)).toBe(false);
    expect(await importData(db, file, owner)).toMatchObject({ added: 0, skipped: 1 });
  });
});
