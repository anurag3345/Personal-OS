import Dexie, { type Table } from 'dexie';
import type { Entity, EntityRecord } from '@/shared';

/** A local change that the server has not confirmed yet. */
export interface OutboxEntry {
  seq?: number;
  mutation_id: string;
  entity: Entity;
  record_id: string;
  patch: Record<string, unknown>;
  /** The values this device had seen before the change; null when it created the record. */
  base: Record<string, unknown> | null;
  edited_at: string;
  /** Set when the server refused the change. The entry stays until the owner decides. */
  error?: string;
}

export interface Meta {
  epoch: string;
  cursor: number;
  /** The tables and columns this app knew when it last pulled. */
  schema: string;
  last_synced_at: string;
  device_id: string;
}

/** One database per account on each device, so accounts never mix. */
export class LocalDb extends Dexie {
  captures!: Table<EntityRecord<'captures'>, string>;
  preferences!: Table<EntityRecord<'preferences'>, string>;
  devices!: Table<EntityRecord<'devices'>, string>;
  accounts!: Table<EntityRecord<'accounts'>, string>;
  transactions!: Table<EntityRecord<'transactions'>, string>;
  goals!: Table<EntityRecord<'goals'>, string>;
  goal_checkins!: Table<EntityRecord<'goal_checkins'>, string>;
  notes!: Table<EntityRecord<'notes'>, string>;
  tasks!: Table<EntityRecord<'tasks'>, string>;
  events!: Table<EntityRecord<'events'>, string>;
  focus_sessions!: Table<EntityRecord<'focus_sessions'>, string>;
  projects!: Table<EntityRecord<'projects'>, string>;
  project_categories!: Table<EntityRecord<'project_categories'>, string>;
  project_milestones!: Table<EntityRecord<'project_milestones'>, string>;
  habits!: Table<EntityRecord<'habits'>, string>;
  habit_logs!: Table<EntityRecord<'habit_logs'>, string>;
  journal_entries!: Table<EntityRecord<'journal_entries'>, string>;
  purges!: Table<EntityRecord<'purges'>, string>;
  outbox!: Table<OutboxEntry, number>;
  meta!: Table<{ key: keyof Meta; value: unknown }, string>;

  constructor(readonly ownerId: string) {
    super(`personal-os:${ownerId}`);
    this.version(1).stores({
      captures: 'id, captured_at',
      preferences: 'id',
      devices: 'id',
      outbox: '++seq, record_id',
      meta: 'key',
    });
    this.version(2).stores({ accounts: 'id', transactions: 'id, account_id, occurred_on' });
    this.version(3).stores({ goals: 'id', goal_checkins: 'id, goal_id', notes: 'id', tasks: 'id, note_id', events: 'id' });
    this.version(4).stores({ focus_sessions: 'id' });
    this.version(5).stores({
      purges: 'id, record_id', projects: 'id', project_milestones: 'id, project_id', habits: 'id', habit_logs: 'id, habit_id', journal_entries: 'id, day',
    });
    this.version(6).stores({ project_categories: 'id' });
  }

  records(entity: Entity): Table<EntityRecord, string> {
    return this.table(entity);
  }

  async getMeta<K extends keyof Meta>(key: K): Promise<Meta[K] | undefined> {
    return (await this.meta.get(key))?.value as Meta[K] | undefined;
  }

  async setMeta(values: Partial<Meta>): Promise<void> {
    await this.meta.bulkPut(Object.entries(values).map(([key, value]) => ({ key: key as keyof Meta, value })));
  }
}
