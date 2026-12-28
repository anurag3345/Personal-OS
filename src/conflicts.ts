import { save, type HistoryEntry } from '@/data';
import type { EntityPatch } from '@/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { useSyncState, useWorkspace } from './workspace';

const money = new Set(['accounts', 'transactions']);

/** Money never settles by itself: the owner has to choose. */
export const needsReview = (entry: HistoryEntry) => !entry.reviewed_at && money.has(entry.entity);

/** Values that lost when something was edited on two devices. */
export function useConflictHistory() {
  const { api } = useWorkspace();
  const { conflicts, lastSynced } = useSyncState();
  return useQuery({
    queryKey: ['history', conflicts, lastSynced?.getTime()],
    queryFn: () => api.history(),
    enabled: Boolean(lastSynced),
    placeholderData: (previous) => previous,
    retry: false,
  });
}

/** Keeps the current value, or puts the other one back as a new edit. */
export function useReview() {
  const { api, db, engine } = useWorkspace();
  const queryClient = useQueryClient();
  return useCallback(
    async (entry: HistoryEntry, useOther: boolean) => {
      if (useOther) await save(db, entry.entity, entry.record_id, entry.lost_values as EntityPatch);
      await api.markReviewed(entry.id);
      void engine.sync();
      await queryClient.invalidateQueries({ queryKey: ['history'] });
    },
    [api, db, engine, queryClient],
  );
}
