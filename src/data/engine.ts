import { parseRecord, writableFields, type Entity, type EntityRecord } from '@/shared';
import type { LocalDb, OutboxEntry } from './db.ts';
import { forget, pick, putServerRecord } from './store.ts';

export type Mutation = Omit<OutboxEntry, 'seq' | 'error'>;

export interface PushResult {
  mutation_id: string;
  status: 'applied' | 'duplicate' | 'conflict' | 'rejected';
  row?: EntityRecord | null;
  error?: string;
}

export interface PullResult {
  changes: { entity: string; row: EntityRecord }[];
  cursor: number;
  has_more: boolean;
  epoch: string;
  last_rev: number;
}

export type SyncFailure = 'offline' | 'signed-out' | 'restored' | 'server';

export class SyncError extends Error {
  constructor(readonly kind: SyncFailure, message: string) {
    super(message);
  }
}

/** How the engine reaches the server. Failures are thrown as SyncError. */
export interface Transport {
  push(mutations: Mutation[], epoch: string | undefined): Promise<PushResult[]>;
  pull(cursor: number, limit: number): Promise<PullResult>;
}

export interface SyncState {
  phase: 'idle' | 'syncing' | Exclude<SyncFailure, 'restored'>;
  message?: string;
  /** Settled conflicts since the app opened. The other values are in record_history. */
  conflicts: number;
}

const PUSH_BATCH = 50;
const PULL_PAGE = 500;
const SETTLE_MS = 800;
/** Neon's free plan sleeps after 5 idle minutes; polling more often would keep it awake. */
const POLL_MS = 15 * 60_000;
const MAX_RETRY_MS = 5 * 60_000;

export class SyncEngine {
  #state: SyncState = { phase: 'idle', conflicts: 0 };
  #listeners = new Set<() => void>();
  #running: Promise<void> | null = null;
  #again = false;
  #failures = 0;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #stopped = false;

  constructor(
    private readonly db: LocalDb,
    private readonly transport: Transport,
  ) {}

  getState = (): SyncState => this.#state;

  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  /** Syncs now, then on reconnect, on returning to the app, after edits and every 15 minutes. */
  start(): () => void {
    const now = () => void this.sync();
    const onVisible = () => {
      if (document.visibilityState === 'visible') now();
    };
    const poll = setInterval(onVisible, POLL_MS);
    const onOutbox = () => this.#schedule(SETTLE_MS);
    this.db.outbox.hook('creating', onOutbox);
    window.addEventListener('online', now);
    document.addEventListener('visibilitychange', onVisible);
    now();
    return () => {
      this.#stopped = true;
      clearInterval(poll);
      clearTimeout(this.#timer);
      this.db.outbox.hook('creating').unsubscribe(onOutbox);
      window.removeEventListener('online', now);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }

  /** Runs one sync at a time. A call during a sync makes it run once more afterwards. */
  sync(): Promise<void> {
    if (this.#stopped) return Promise.resolve();
    if (this.#running) {
      this.#again = true;
      return this.#running;
    }
    clearTimeout(this.#timer);
    this.#running = this.#loop().finally(() => {
      this.#running = null;
    });
    return this.#running;
  }

  async #loop(): Promise<void> {
    this.#set({ phase: 'syncing', message: undefined });
    try {
      do {
        this.#again = false;
        await exclusive(`sync:${this.db.name}`, () => this.#cycle());
      } while (this.#again && !this.#stopped);
      this.#failures = 0;
      this.#set({ phase: 'idle' });
    } catch (error) {
      const kind = error instanceof SyncError && error.kind !== 'restored' ? error.kind : 'server';
      this.#set({ phase: kind, message: error instanceof Error ? error.message : String(error) });
      if (kind !== 'signed-out') this.#schedule(Math.min(5000 * 2 ** this.#failures++, MAX_RETRY_MS) * (0.75 + Math.random() / 2));
    }
  }

  async #cycle(): Promise<void> {
    try {
      await this.#push();
      if (await this.#pull()) return void (await this.db.setMeta({ last_synced_at: new Date().toISOString() }));
    } catch (error) {
      if (!(error instanceof SyncError && error.kind === 'restored')) throw error;
    }
    await this.#reconcile();
    await this.#push();
    await this.db.setMeta({ last_synced_at: new Date().toISOString() });
  }

  async #push(): Promise<void> {
    const epoch = await this.db.getMeta('epoch');
    for (;;) {
      const batch = await this.db.outbox.orderBy('seq').filter((entry) => !entry.error).limit(PUSH_BATCH).toArray();
      if (batch.length === 0) return;
      const results = await this.transport.push(
        batch.map(({ mutation_id, entity, record_id, patch, base, edited_at }) => ({
          mutation_id, entity, record_id, patch, base, edited_at,
        })),
        epoch,
      );
      const byId = new Map(results.map((result) => [result.mutation_id, result]));
      if (batch.some((entry) => !byId.has(entry.mutation_id))) {
        throw new SyncError('server', 'The server did not answer for every change');
      }
      await this.#write(async () => {
        for (const entry of batch) {
          const result = byId.get(entry.mutation_id)!;
          if (result.status === 'rejected') {
            await this.db.outbox.update(entry.seq!, { error: result.error ?? 'Refused by the server' });
            continue;
          }
          await this.db.outbox.delete(entry.seq!);
          if (result.row) await putServerRecord(this.db, entry.entity, result.row);
          // The server no longer has it, because another device deleted it forever.
          else await forget(this.db, entry.entity, entry.record_id);
        }
      });
      const conflicts = results.filter((result) => result.status === 'conflict').length;
      if (conflicts) this.#set({ conflicts: this.#state.conflicts + conflicts });
    }
  }

  /** Returns false when the server is no longer the database this device last synced with. */
  async #pull(): Promise<boolean> {
    // After an app update that knows more tables or columns, fetch everything once more.
    const schema = JSON.stringify(this.#entities().map((entity) => [entity, writableFields(entity)]));
    if ((await this.db.getMeta('schema')) !== schema) await this.db.setMeta({ schema, cursor: 0 });

    for (;;) {
      const cursor = (await this.db.getMeta('cursor')) ?? 0;
      const epoch = await this.db.getMeta('epoch');
      const page = await this.transport.pull(cursor, PULL_PAGE);
      if ((epoch && epoch !== page.epoch) || cursor > page.last_rev) return false;
      await this.#write(async () => {
        for (const { entity, row } of page.changes) {
          if (this.#knows(entity)) await putServerRecord(this.db, entity, row);
        }
        await this.db.setMeta({ cursor: page.cursor, epoch: page.epoch });
      });
      if (!page.has_more) return true;
    }
  }

  /**
   * After a restore the server may be missing recent work. Take everything it has, and queue
   * whatever this device has that is newer or that the server no longer knows.
   */
  async #reconcile(): Promise<void> {
    const server = new Map<string, EntityRecord>();
    let cursor = 0;
    let page: PullResult;
    do {
      page = await this.transport.pull(cursor, PULL_PAGE);
      for (const { entity, row } of page.changes) {
        server.set(`${entity}/${row.id}`, this.#knows(entity) ? parseRecord(entity, row) : row);
      }
      cursor = page.cursor;
    } while (page.has_more);

    await this.#write(async () => {
      for (const table of this.#entities()) {
        const fields = writableFields(table);
        const local = await this.db.records(table).toArray();
        for (const record of local) {
          const theirs = server.get(`${table}/${record.id}`);
          if (theirs && Date.parse(theirs.updated_at) >= Date.parse(record.updated_at)) continue;
          const changed = theirs ? fields.filter((f) => !sameValue(f, pick(record, [f])[f], pick(theirs, [f])[f])) : fields;
          if (theirs && changed.length === 0) continue;
          // The record already contains its waiting edits, so one entry replaces them all.
          await this.db.outbox.where('record_id').equals(record.id).filter((entry) => entry.entity === table).delete();
          await this.db.outbox.add({
            mutation_id: crypto.randomUUID(),
            entity: table,
            record_id: record.id,
            patch: pick(record, changed),
            base: theirs ? pick(theirs, changed) : null,
            edited_at: record.updated_at,
          });
        }
        for (const [key, row] of server) {
          if (key.startsWith(`${table}/`)) await putServerRecord(this.db, table, row);
        }
      }
      await this.db.setMeta({ epoch: page.epoch, cursor });
    });
  }

  #entities(): Entity[] {
    return this.db.tables.map((table) => table.name).filter((name): name is Entity => this.#knows(name));
  }

  #knows(name: string): name is Entity {
    return name !== 'outbox' && name !== 'meta' && this.db.tables.some((table) => table.name === name);
  }

  #write(work: () => Promise<void>): Promise<void> {
    return this.db.transaction('rw', this.db.tables, work);
  }

  #schedule(delay: number): void {
    if (this.#stopped) return;
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => void this.sync(), delay);
  }

  #set(change: Partial<SyncState>): void {
    this.#state = { ...this.#state, ...change };
    for (const listener of this.#listeners) listener();
  }
}

function sameValue(field: string, a: unknown, b: unknown): boolean {
  if (field.endsWith('_at') && typeof a === 'string' && typeof b === 'string') return Date.parse(a) === Date.parse(b);
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Stops two tabs from syncing the same local database at once. */
function exclusive(name: string, work: () => Promise<void>): Promise<void> {
  const locks = globalThis.navigator?.locks;
  return locks ? locks.request(name, work) : work();
}
