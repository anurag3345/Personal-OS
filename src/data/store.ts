import { entitySchemas, parseRecord, type Entity, type EntityPatch, type EntityRecord, type Purge, type PurgeableEntity } from '@/shared';
import type { LocalDb, OutboxEntry } from './db.ts';

/**
 * The only way the app writes data. The record and its outbox entry are saved together, so a
 * change is either fully recorded on this device or not at all.
 */
export async function save<E extends Entity>(
  db: LocalDb,
  entity: E,
  id: string,
  patch: EntityPatch<E>,
  editedAt = new Date().toISOString(),
): Promise<EntityRecord<E>> {
  return db.transaction('rw', db.records(entity), db.outbox, async () => {
    const current = await db.records(entity).get(id);
    const next = {
      ...(current ?? { id, rev: 0, created_at: editedAt, deleted_at: null }),
      ...patch,
      updated_at: editedAt,
    };
    const record = entitySchemas[entity].parse(next) as EntityRecord<E>;
    const fields = Object.keys(patch);
    await db.records(entity).put(record);
    await db.outbox.add({
      mutation_id: crypto.randomUUID(),
      entity,
      record_id: id,
      patch: pick(record, fields),
      base: current ? pick(current, fields) : null,
      edited_at: editedAt,
    });
    return record;
  });
}

/** Deletes records for good, here and on every device that syncs. Tasks made from a note stay, without the link. */
export async function purge(db: LocalDb, entity: PurgeableEntity, ids: string[]): Promise<void> {
  await db.transaction('rw', [db.records(entity), db.tasks, db.purges, db.outbox], async () => {
    for (const id of ids) {
      if (entity === 'notes') {
        for (const task of await db.tasks.where('note_id').equals(id).toArray()) await save(db, 'tasks', task.id, { note_id: null });
      }
      await forget(db, entity, id);
      await save(db, 'purges', crypto.randomUUID(), { entity, record_id: id, deleted_at: null });
    }
  });
}

export const isPurged = async (db: LocalDb, id: string) => (await db.purges.where('record_id').equals(id).count()) > 0;

/** Removes a record from this device, with the changes to it that are still waiting. */
export async function forget(db: LocalDb, entity: Entity, id: string): Promise<void> {
  await db.records(entity).delete(id);
  await db.outbox.where('record_id').equals(id).filter((entry) => entry.entity === entity).delete();
}

/** Stores the server's version of a record, keeping local edits it does not have yet on top. */
export async function putServerRecord(db: LocalDb, entity: Entity, row: EntityRecord): Promise<void> {
  if (entity === 'purges') await forget(db, (row as Purge).entity, (row as Purge).record_id);
  else if (await isPurged(db, row.id)) return;
  const waiting = await entriesFor(db, entity, row.id);
  const fields = Object.keys(entitySchemas[entity].shape);
  const record = waiting.reduce(
    (value, entry) => ({ ...value, ...entry.patch, updated_at: entry.edited_at }),
    pick(parseRecord(entity, row), fields),
  );
  await db.records(entity).put(record as EntityRecord);
}

/** Tries a refused change again on the next sync. */
export async function retryRejected(db: LocalDb, seq: number): Promise<void> {
  await db.outbox.where('seq').equals(seq).modify((entry) => {
    delete entry.error;
  });
}

/** Gives up on a refused change and puts back what was there before it. */
export async function discardRejected(db: LocalDb, seq: number): Promise<void> {
  const entry = await db.outbox.get(seq);
  if (!entry) return;
  await db.transaction('rw', db.records(entry.entity), db.outbox, async () => {
    await db.outbox.delete(seq);
    const record = await db.records(entry.entity).get(entry.record_id);
    if (!record) return;
    if (!entry.base) {
      // The server never accepted the record itself, so later edits to it cannot apply either.
      await db.records(entry.entity).delete(entry.record_id);
      await db.outbox.where('record_id').equals(entry.record_id).delete();
      return;
    }
    const later = await entriesFor(db, entry.entity, entry.record_id);
    await db.records(entry.entity).put(
      later.reduce((value, next) => ({ ...value, ...next.patch }), { ...record, ...entry.base }) as EntityRecord,
    );
  });
}

async function entriesFor(db: LocalDb, entity: Entity, id: string): Promise<OutboxEntry[]> {
  const entries = await db.outbox.where('record_id').equals(id).sortBy('seq');
  return entries.filter((entry) => entry.entity === entity);
}

export function pick(source: object, fields: string[]): Record<string, unknown> {
  const values = source as Record<string, unknown>;
  return Object.fromEntries(fields.filter((field) => field in values).map((field) => [field, values[field]]));
}
