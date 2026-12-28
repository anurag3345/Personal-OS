import { exportData, importData, LocalDb, save } from '@/data';
import { storage } from '@/lib/storage';

/** The first version could be used without an account. These mark what it left in the browser. */
const LOCAL_KEY = 'pos-local';
const LOCAL_OWNER = '00000000-0000-4000-8000-000000000000';

const SEEN_EVERY_MS = 6 * 60 * 60_000;

/** Lists this installation under Connected devices and notes, a few times a day, that it is in use. */
export async function ensureDevice(db: LocalDb): Promise<void> {
  await db.transaction('rw', db.meta, db.devices, db.outbox, async () => {
    let id = await db.getMeta('device_id');
    if (!id) {
      id = crypto.randomUUID();
      await db.setMeta({ device_id: id });
    }
    const known = await db.devices.get(id);
    const last_seen_at = new Date().toISOString();
    if (!known) await save(db, 'devices', id, { name: describeBrowser(navigator.userAgent), platform: 'web', last_seen_at, deleted_at: null });
    else if (Date.now() - Date.parse(known.last_seen_at) > SEEN_EVERY_MS) await save(db, 'devices', id, { last_seen_at });
  });
}

/** Moves what was captured in this browser without an account into the owner's account. */
export async function adoptLocalData(db: LocalDb, ownerId: string): Promise<void> {
  if (!storage.get(LOCAL_KEY)) return;
  const local = new LocalDb(LOCAL_OWNER);
  await importData(db, JSON.stringify(await exportData(local)), ownerId);
  await local.delete();
  storage.remove(LOCAL_KEY);
}

/** "Chrome on Mac", from a browser's user agent. */
export function describeBrowser(agent: string): string {
  const browser = /Edg\//.test(agent) ? 'Edge'
    : /Firefox\//.test(agent) ? 'Firefox'
    : /Chrome\//.test(agent) ? 'Chrome'
    : /Safari\//.test(agent) ? 'Safari'
    : 'Browser';
  const system = /Android/.test(agent) ? 'Android'
    : /iPhone|iPad/.test(agent) ? 'iOS'
    : /Mac OS X/.test(agent) ? 'Mac'
    : /Windows/.test(agent) ? 'Windows'
    : /Linux/.test(agent) ? 'Linux'
    : '';
  return system ? `${browser} on ${system}` : browser;
}
