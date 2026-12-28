import { DataApi, LocalDb, save, SyncEngine, type User } from '@/data';
import {
  accountBalance, dayKey, defaultPreferences, toCents, type Account, type Capture, type EntityPatch, type Preferences, type Transaction,
} from '@/shared';
import { useLiveQuery } from 'dexie-react-hooks';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { adoptLocalData, ensureDevice } from './device.ts';
import { applyLook } from './look.ts';

export interface Workspace {
  user: User;
  db: LocalDb;
  engine: SyncEngine;
  api: DataApi;
  preferences: Preferences;
}

export const WorkspaceContext = createContext<Workspace | null>(null);

export function useWorkspace(): Workspace {
  const value = useContext(WorkspaceContext);
  if (!value) throw new Error('useWorkspace needs WorkspaceProvider');
  return value;
}

/** Opens the owner's local database, starts syncing, and applies their theme. */
export function WorkspaceProvider({ user, children }: { user: User; children: ReactNode }) {
  const [services, setServices] = useState<Pick<Workspace, 'db' | 'engine' | 'api'> | null>(null);

  useEffect(() => {
    const db = new LocalDb(user.id);
    const api = new DataApi(user.id);
    const engine = new SyncEngine(db, api);
    // oxlint-disable-next-line react/set-state-in-effect -- opening a database is a side effect
    setServices({ db, engine, api });
    const stop = engine.start();
    Promise.all([ensureDevice(db), adoptLocalData(db, user.id)]).catch((error) => {
      // Closing the workspace early interrupts these. Both run again the next time it opens.
      if (db.isOpen()) console.error(error);
    });
    // Ask the browser not to clear this data when the disk fills up.
    void navigator.storage?.persist?.();
    return () => {
      stop();
      db.close();
    };
  }, [user.id]);

  const saved = useLiveQuery(async () => (services ? ((await services.db.preferences.get(user.id)) ?? null) : undefined), [services, user.id]);
  const preferences = useMemo(() => ({ ...defaultPreferences, ...saved }), [saved]);
  const loaded = saved !== undefined;
  const { theme, accent, logo } = preferences;
  useEffect(() => (loaded ? applyLook({ theme, accent, logo }) : undefined), [loaded, theme, accent, logo]);

  const value = useMemo(() => services && { user, ...services, preferences }, [services, user, preferences]);
  if (!value || !loaded) return null;
  return <WorkspaceContext value={value}>{children}</WorkspaceContext>;
}

export function useSavePreferences() {
  const { db, user } = useWorkspace();
  return useCallback(
    async (patch: EntityPatch<'preferences'>) => {
      const exists = await db.preferences.get(user.id);
      // The first save writes every field, so the record is complete on its own.
      await save(db, 'preferences', user.id, exists ? patch : { ...defaultPreferences, ...patch, deleted_at: null });
    },
    [db, user.id],
  );
}

export function useSyncState() {
  const { db, engine } = useWorkspace();
  const state = useSyncExternalStore(engine.subscribe, engine.getState);
  const waiting = useLiveQuery(() => db.outbox.toArray(), [db]) ?? [];
  const lastSynced = useLiveQuery(() => db.getMeta('last_synced_at'), [db]);
  return {
    ...state,
    pending: waiting.filter((entry) => !entry.error).length,
    refused: waiting.filter((entry) => entry.error),
    lastSynced: lastSynced ? new Date(lastSynced) : null,
  };
}

export type CaptureView = 'inbox' | 'archived' | 'trash';

/** Captures in one view, newest first. Undefined while loading. */
export function useCaptures(view: CaptureView): Capture[] | undefined {
  const { db } = useWorkspace();
  return useLiveQuery(
    () =>
      db.captures
        .orderBy('captured_at')
        .reverse()
        .filter((c) => (view === 'trash' ? Boolean(c.deleted_at) : !c.deleted_at && Boolean(c.archived_at) === (view === 'archived')))
        .toArray(),
    [db, view],
  );
}

export function useAddCapture() {
  const { db } = useWorkspace();
  return useCallback(
    (body: string) =>
      save(db, 'captures', crypto.randomUUID(), { body, captured_at: new Date().toISOString(), archived_at: null, deleted_at: null }),
    [db],
  );
}

export interface Money {
  /** Open accounts. */
  accounts: Account[];
  /** Every account, including closed ones. */
  byId: Map<string, Account>;
  balances: Map<string, number>;
  /** Every transaction, newest first. */
  all: Transaction[];
  /** Only those in the owner's currency. Totals never mix currencies. */
  transactions: Transaction[];
  total: number;
  hasOtherCurrencies: boolean;
}

/** Accounts and transactions with their totals. Undefined while loading. */
export function useMoney(): Money | undefined {
  const { db, preferences } = useWorkspace();
  const { currency } = preferences;
  const data = useLiveQuery(async () => ({
    accounts: await db.accounts.filter((a) => !a.deleted_at).toArray(),
    transactions: await db.transactions.filter((t) => !t.deleted_at).toArray(),
  }), [db]);
  return useMemo(() => {
    if (!data) return undefined;
    const all = data.transactions.sort((a, b) => b.occurred_on.localeCompare(a.occurred_on) || b.created_at.localeCompare(a.created_at));
    const mine = new Set(data.accounts.filter((a) => a.currency === currency).map((a) => a.id));
    const accounts = data.accounts.filter((a) => !a.archived_at).sort((a, b) => a.created_at.localeCompare(b.created_at));
    const balances = new Map(data.accounts.map((a) => [a.id, accountBalance(a, all)]));
    return {
      accounts,
      byId: new Map(data.accounts.map((a) => [a.id, a])),
      balances,
      all,
      transactions: all.filter((t) => mine.has(t.account_id)),
      total: accounts.reduce((sum, a) => (mine.has(a.id) ? sum + (balances.get(a.id) ?? toCents(a.opening_balance)) : sum), 0),
      hasOtherCurrencies: accounts.some((a) => a.currency !== currency),
    };
  }, [data, currency]);
}

/** The current time, refreshed every half minute and whenever the app comes back into view. */
export function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const tick = () => setNow(new Date());
    const timer = setInterval(tick, 30_000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, []);
  return now;
}

export function useToday(): string {
  const { preferences } = useWorkspace();
  return dayKey(useNow(), preferences.timezone);
}
