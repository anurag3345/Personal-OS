import { entityNames, entitySchemas, writableFields, type Entity, type EntityPatch, type EntityRecord } from '@/shared';
import type { LocalDb } from './db.ts';
import { isPurged, pick, save } from './store.ts';

const FORMAT = 'personal-os-export';

export interface ExportFile {
  format: typeof FORMAT;
  version: 1;
  exported_at: string;
  records: Partial<Record<Entity, EntityRecord[]>>;
}

/** Everything on this device, including deleted records that can still be restored. */
export async function exportData(db: LocalDb): Promise<ExportFile> {
  const records: ExportFile['records'] = {};
  for (const entity of entityNames) if (entity !== 'purges') records[entity] = await db.records(entity).toArray();
  return { format: FORMAT, version: 1, exported_at: new Date().toISOString(), records };
}

export interface ImportSummary {
  added: number;
  updated: number;
  unchanged: number;
  /** Deleted forever before, so they stay away. */
  skipped: number;
}

/**
 * Adds records from an export. Existing records only change when the file has a newer
 * version. The whole file is checked first, so a damaged one changes nothing.
 */
export async function importData(db: LocalDb, text: string, preferencesId: string): Promise<ImportSummary> {
  let file: Partial<ExportFile>;
  try {
    file = JSON.parse(text);
  } catch {
    throw new Error('This file is not a Personal OS export.');
  }
  if (file?.format !== FORMAT) throw new Error('This file is not a Personal OS export.');
  if (file.version !== 1) throw new Error('This export comes from a newer version of Personal OS. Update the app first.');

  const incoming: { entity: Entity; record: EntityRecord }[] = [];
  for (const entity of entityNames) {
    // Devices describe where the app is installed, so they never move with the data. Purges belong to one account.
    if (entity === 'devices' || entity === 'purges') continue;
    for (const raw of file.records?.[entity] ?? []) {
      const parsed = entitySchemas[entity].safeParse(raw);
      if (!parsed.success) throw new Error(`This export has a damaged record in ${entity}. Nothing was imported.`);
      const record = entity === 'preferences' ? { ...parsed.data, id: preferencesId } : parsed.data;
      incoming.push({ entity, record });
    }
  }

  const summary: ImportSummary = { added: 0, updated: 0, unchanged: 0, skipped: 0 };
  await db.transaction('rw', db.tables, async () => {
    for (const { entity, record } of incoming) {
      if (await isPurged(db, record.id)) {
        summary.skipped++;
        continue;
      }
      const existing = await db.records(entity).get(record.id);
      if (existing && Date.parse(existing.updated_at) >= Date.parse(record.updated_at)) {
        summary.unchanged++;
        continue;
      }
      const patch = pick(record, writableFields(entity));
      // The server refuses a link to a note that is gone.
      if (entity === 'tasks' && typeof patch.note_id === 'string' && (await isPurged(db, patch.note_id))) patch.note_id = null;
      await save(db, entity, record.id, patch as EntityPatch, record.updated_at);
      summary[existing ? 'updated' : 'added']++;
    }
  });
  return summary;
}
