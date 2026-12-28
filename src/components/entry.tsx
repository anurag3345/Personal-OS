import { type Entry } from '@/shared';
import { CircleCheck, Flag, Folder, Target } from 'lucide-react';
import { useNavigate } from 'react-router';
import { cn } from '@/lib/utils';
import { useUi } from '@/ui-state';
import { useGoals } from '@/records';

export const clock = (minute: number) => {
  const hour = Math.floor(minute / 60) % 24;
  return `${hour % 12 || 12}${minute % 60 ? `:${String(minute % 60).padStart(2, '0')}` : ''} ${hour < 12 ? 'AM' : 'PM'}`;
};

export const kindNames = { event: 'Event', task: 'Task due', goal: 'Goal date', project: 'Project deadline' };
export const kindColors = { event: 'var(--hue-blue)', task: 'var(--hue-green)', goal: 'var(--hue-orange)', project: 'var(--hue-purple)' };

export function entryTime(entry: Entry): string {
  if (entry.kind === 'project' && entry.milestone) return `Milestone of ${entry.item.name}`;
  if (entry.kind !== 'event') return kindNames[entry.kind];
  return entry.start === null ? 'All day' : `${clock(entry.start)} to ${clock(entry.end ?? entry.start)}`;
}

export function useOpenEntry() {
  const { set } = useUi();
  const navigate = useNavigate();
  const goals = useGoals()?.goals;
  return (entry: Entry) => {
    if (entry.kind === 'event') set({ event: entry.item });
    if (entry.kind === 'task') set({ task: entry.item });
    if (entry.kind === 'goal') set({ goal: goals?.find((g) => g.id === entry.item.id) ?? null });
    if (entry.kind === 'project') void navigate(`/projects/${entry.item.id}`);
  };
}

/** Events are filled. Dates that belong to something else are outlined, with their icon. */
export function EntryChip({ entry, className }: { entry: Entry; className?: string }) {
  const open = useOpenEntry();
  const Icon = entry.kind === 'task' ? CircleCheck : entry.kind === 'goal' ? Target : entry.kind === 'project' && entry.milestone ? Flag : Folder;
  const over = (entry.kind === 'task' && entry.item.status === 'done') || (entry.kind === 'goal' && entry.item.achieved_at !== null)
    || (entry.kind === 'project' && (entry.milestone ?? entry.item).completed_at !== null);
  return (
    <button
      type="button"
      title={`${entry.title}, ${entryTime(entry)}`}
      onClick={() => open(entry)}
      className={cn(
        'flex w-full min-w-0 items-center gap-1.5 rounded-sm px-1.5 py-0.5 text-left text-xs leading-5 hover:brightness-110',
        entry.kind === 'event' ? 'bg-hue-blue/22 font-medium' : 'border border-dashed border-input', over && 'text-muted-foreground line-through', className,
      )}
    >
      {entry.kind !== 'event' && <Icon aria-label={kindNames[entry.kind]} className="size-3 shrink-0" style={{ color: kindColors[entry.kind] }} />}
      {entry.start !== null && <span className="shrink-0 font-normal text-muted-foreground max-xl:hidden">{clock(entry.start)}</span>}
      <span className="truncate">{entry.title}</span>
    </button>
  );
}

/** One line in a list of what is coming up. */
export function EntryRow({ entry }: { entry: Entry }) {
  const open = useOpenEntry();
  return (
    <li>
      <button type="button" onClick={() => open(entry)} className="-mx-2 flex w-[calc(100%+1rem)] items-stretch gap-3 rounded-md px-2 py-2 text-left hover:bg-muted">
        <span aria-hidden className={cn('w-1 shrink-0 rounded-full', entry.kind !== 'event' && 'opacity-60')} style={{ background: kindColors[entry.kind] }} />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{entry.title}</span>
          <span className="block truncate text-[13px] text-muted-foreground">{entryTime(entry)}{entry.kind === 'event' && entry.item.location && `, ${entry.item.location}`}</span>
        </span>
      </button>
    </li>
  );
}
