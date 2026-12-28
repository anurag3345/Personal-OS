import { formatMoment } from '@/shared';
import { CircleAlert, CloudCheck, CloudOff, LogIn, RefreshCw, type LucideIcon } from 'lucide-react';
import { cn, plural } from '@/lib/utils';
import { useNow, useSyncState, useWorkspace } from '@/workspace';

/** One plain sentence about whether this device's data is safe on the server. */
export function useSyncSummary(): { icon: LucideIcon; text: string; detail: string; alert: boolean } {
  const { preferences } = useWorkspace();
  const sync = useSyncState();
  const now = useNow();
  const last = sync.lastSynced ? `Last synced ${formatMoment(sync.lastSynced, preferences, now)}` : 'Not synced yet';
  const waiting = sync.pending ? `${plural(sync.pending, 'change')} waiting to sync. ` : '';

  if (sync.phase === 'signed-out') return { icon: LogIn, text: 'Sign in to sync', detail: `${waiting}${last}`, alert: true };
  if (sync.refused.length) {
    return { icon: CircleAlert, text: `${plural(sync.refused.length, 'change')} not accepted`, detail: 'Open Settings, then Sync, to retry or discard.', alert: true };
  }
  if (sync.phase === 'syncing') return { icon: RefreshCw, text: 'Syncing', detail: last, alert: false };
  if (sync.phase === 'offline') return { icon: CloudOff, text: 'Offline', detail: `${waiting}${last}`, alert: false };
  if (sync.phase === 'server') return { icon: CircleAlert, text: 'Sync is failing', detail: `${sync.message ?? ''}. ${waiting}${last}`, alert: true };
  if (sync.pending) return { icon: RefreshCw, text: plural(sync.pending, 'change') + ' waiting', detail: last, alert: false };
  return { icon: CloudCheck, text: 'Synced', detail: last, alert: false };
}

export function SyncLine({ className }: { className?: string }) {
  const { icon: Icon, text, detail, alert } = useSyncSummary();
  return (
    <span className={cn('flex items-center gap-2.5 text-sm', alert ? 'text-warning' : 'text-muted-foreground', className)} title={detail} role="status">
      <Icon className="size-4 shrink-0" />
      {text}
    </span>
  );
}
