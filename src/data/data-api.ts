import type { Entity } from '@/shared';
import { SyncError, type PullResult, type PushResult, type Transport } from './engine.ts';

export interface HistoryEntry {
  id: string;
  entity: Entity;
  record_id: string;
  lost_values: Record<string, unknown>;
  kept_values: Record<string, unknown>;
  created_at: string;
  /** Set once the owner has chosen a value. */
  reviewed_at: string | null;
}

const TIMEOUT_MS = 30_000;

/** This app's own server. Row level security in the database decides what each request may touch. */
export class DataApi implements Transport {
  constructor(private readonly ownerId: string) {}

  push: Transport['push'] = (mutations, epoch) =>
    this.#request<PushResult[]>('push', 'POST', { owner: this.ownerId, mutations, epoch: epoch ?? null });

  pull: Transport['pull'] = (cursor, limit) =>
    this.#request<PullResult>('pull', 'POST', { owner: this.ownerId, cursor, limit });

  /** Values that lost a conflict, newest first. */
  history(): Promise<HistoryEntry[]> {
    return this.#request<HistoryEntry[]>('history', 'GET');
  }

  async markReviewed(id: string): Promise<void> {
    await this.#request('history', 'PATCH', { id });
  }

  async #request<T>(path: string, method: string, body?: object): Promise<T> {
    let response: Response;
    try {
      response = await fetch(`/api/sync/${path}`, {
        method,
        headers: body && { 'Content-Type': 'application/json' },
        body: body && JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      throw new SyncError('offline', 'Could not reach the server');
    }
    if (response.ok) return (await response.json()) as T;

    const error = (await response.json().catch(() => ({}))) as { code?: string; message?: string };
    if (error.code === '55000') throw new SyncError('restored', 'The database was restored');
    if (response.status === 401 || error.code === '28000') {
      throw new SyncError('signed-out', 'Sign in again to keep syncing');
    }
    throw new SyncError('server', error.message ?? `The server answered with an error (${response.status})`);
  }
}
