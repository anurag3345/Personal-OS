import { isFlexible, type Habit } from '@/shared';
import { Check, Flame } from 'lucide-react';
import { toast } from 'sonner';
import { goalCategoryLook } from '@/lib/plans-view';
import { cn, messageOf, plural } from '@/lib/utils';
import { toggleHabit, type HabitWithStatus } from '@/records';
import { useWorkspace } from '@/workspace';

const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function scheduleText(habit: Habit): string {
  if (isFlexible(habit)) return `${plural(habit.per_week, 'time')} a week`;
  return habit.weekdays.length === 0 ? 'Every day' : habit.weekdays.map((d) => names[d]).join(', ');
}

/** A streak counts weeks when the habit asks for a number of days a week. */
export const streakText = (habit: Habit, count: number) => plural(count, isFlexible(habit) ? 'week' : 'day');

export function useToggleHabit() {
  const { db } = useWorkspace();
  return (habit: HabitWithStatus, day: string) => toggleHabit(db, habit.id, day).catch((error) => void toast.error(messageOf(error)));
}

/** One habit for today, with a tick. */
export function HabitTick({ habit, day }: { habit: HabitWithStatus; day: string }) {
  const toggle = useToggleHabit();
  const done = habit.days.has(day);
  const { color } = goalCategoryLook[habit.category];
  return (
    <li>
      <button type="button" aria-pressed={done} onClick={() => void toggle(habit, day)} className="-mx-2 flex w-[calc(100%+1rem)] items-center gap-3.5 rounded-md px-2 py-2.5 text-left hover:bg-muted">
        <span aria-hidden className={cn('grid size-6 shrink-0 place-items-center rounded-full border-2', done && 'text-background')} style={{ borderColor: color, background: done ? color : undefined }}>
          <Check className={cn('size-3.5', !done && 'opacity-0')} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block break-words">{habit.title}</span>
          {isFlexible(habit) && <span className="block text-[13px] text-muted-foreground">{habit.thisWeek.done} of {habit.thisWeek.target} this week</span>}
        </span>
        {habit.streak > 0 && <span title={`Streak: ${streakText(habit, habit.streak)}`} className="inline-flex items-center gap-1 text-[13px] font-medium"><Flame aria-hidden className="size-4 text-[var(--hue-orange)]" />{habit.streak}<span className="sr-only"> in a row</span></span>}
      </button>
    </li>
  );
}
