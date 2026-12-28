import { addDays, addMonths, habitOn, habitRate, isFlexible, weekStart } from '@/shared';
import { Check, ChevronLeft, ChevronRight, Flame, Pencil, Plus } from 'lucide-react';
import { useState } from 'react';
import { HabitTick, scheduleText, streakText, useToggleHabit } from '@/components/habit-parts';
import { Card, Empty, Page } from '@/components/page';
import { Button } from '@/components/ui/button';
import { Segmented } from '@/components/ui/segmented';
import { monthName } from '@/lib/money-view';
import { goalCategoryLook } from '@/lib/plans-view';
import { cn } from '@/lib/utils';
import { useHabits, type HabitWithStatus } from '@/records';
import { useUi } from '@/ui-state';
import { useToday, useWorkspace } from '@/workspace';

const show = (day: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...options }).format(new Date(day));

export function HabitsPage() {
  const { set } = useUi();
  const today = useToday();
  const all = useHabits();
  const [shelf, setShelf] = useState<'current' | 'stopped'>('current');
  const [chosen, setChosen] = useState<string | null>(null);
  if (!all) return null;
  const add = <Button onClick={() => set({ habit: 'new' })}><Plus /> New habit</Button>;
  if (all.length === 0) {
    return (
      <Page wide title="Habits">
        <Card className="grid justify-items-start gap-4 tone-mint sm:p-8">
          <h2 className="text-2xl">Start your first habit</h2>
          <p className="max-w-prose text-muted-foreground">Pick something small that you want to do every day, on chosen days, or a few times a week. Tick it off when you do it, and watch your streak grow.</p>
          {add}
        </Card>
      </Page>
    );
  }
  const current = all.filter((h) => !h.archived_at);
  const shown = shelf === 'current' ? current : all.filter((h) => h.archived_at);
  const due = current.filter((h) => h.dueToday);
  const selected = shown.find((h) => h.id === chosen) ?? shown[0];
  return (
    <Page wide title="Habits" actions={<Button variant="outline" onClick={() => set({ habit: 'new' })}><Plus /> New habit</Button>}>
      {all.some((h) => h.archived_at) && <Segmented label="Show" className="mb-5" value={shelf} onChange={setShelf} options={[{ value: 'current', label: 'Current' }, { value: 'stopped', label: 'Stopped' }]} />}
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="grid min-w-0 gap-5">
          {shelf === 'current' && due.length > 0 && (
            <Card aria-label="Today" className="tone-mint">
              <h2 className="mb-2 flex justify-between">Today<span className="text-sm font-normal text-muted-foreground">{due.filter((h) => h.doneToday).length} of {due.length} done</span></h2>
              <ul>{due.map((habit) => <HabitTick key={habit.id} habit={habit} day={today} />)}</ul>
            </Card>
          )}
          {shown.length === 0
            ? <Card><Empty action={shelf === 'current' ? add : undefined}>{shelf === 'current' ? 'No habits are running.' : 'No stopped habits.'}</Empty></Card>
            : <Week habits={shown} today={today} selected={selected?.id} select={setChosen} />}
        </div>
        {selected && <History key={selected.id} habit={selected} today={today} />}
      </div>
    </Page>
  );
}

/** The last seven days of every habit. Any of them can be ticked later. */
function Week({ habits, today, selected, select }: { habits: HabitWithStatus[]; today: string; selected?: string; select: (id: string) => void }) {
  const toggle = useToggleHabit();
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
  return (
    <Card aria-label="Last 7 days" className="p-3 sm:p-4">
      <div aria-hidden className="flex items-end px-2 pb-1 text-center text-xs text-muted-foreground">
        <h2 className="flex-1 pb-1 text-left text-foreground">Last 7 days</h2>
        <div className="grid grid-cols-7 max-sm:hidden">{days.map((day) => <span key={day} className={cn('w-9', day === today && 'font-semibold text-foreground')}>{show(day, { weekday: 'short' })}<br />{Number(day.slice(8))}</span>)}</div>
      </div>
      <ul className="grid gap-1">
        {habits.map((habit) => {
          const { color } = goalCategoryLook[habit.category];
          return (
            <li key={habit.id} className={cn('flex flex-wrap items-center gap-y-1 rounded-md px-2 py-2', habit.id === selected && 'bg-muted')}>
              <button type="button" aria-pressed={habit.id === selected} onClick={() => select(habit.id)} className="min-w-44 flex-1 text-left">
                <span className="block font-medium break-words">{habit.title}</span>
                <span className="flex flex-wrap items-center gap-x-3 text-[13px] text-muted-foreground">{scheduleText(habit)}{habit.streak > 0 && <span className="inline-flex items-center gap-1"><Flame aria-hidden className="size-3.5 text-[var(--hue-orange)]" />{streakText(habit, habit.streak)}</span>}</span>
              </button>
              <div className="grid grid-cols-7">
                {days.map((day) => {
                  const done = habit.days.has(day);
                  const planned = habitOn(habit, day);
                  return (
                    <button key={day} type="button" aria-pressed={done} aria-label={`${habit.title}, ${show(day, { weekday: 'long', day: 'numeric', month: 'long' })}`} onClick={() => void toggle(habit, day)} className="grid size-9 place-items-center">
                      <span className={cn('grid size-7 place-items-center rounded-full border-2 border-input text-background hover:border-foreground', !planned && !done && 'border-dashed opacity-50')} style={done ? { background: color, borderColor: color } : undefined}><Check aria-hidden className={cn('size-3.5', !done && 'opacity-0')} /></span>
                    </button>
                  );
                })}
              </div>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

/** One habit's months, with its numbers. */
function History({ habit, today }: { habit: HabitWithStatus; today: string }) {
  const { set } = useUi();
  const { preferences: { timezone, week_start } } = useWorkspace();
  const toggle = useToggleHabit();
  const [month, setMonth] = useState(today.slice(0, 7));
  const { color, name } = goalCategoryLook[habit.category];
  const first = weekStart(`${month}-01`, week_start);
  const after = `${addMonths(month, 1)}-01`;
  const days = Array.from({ length: 42 }, (_, i) => addDays(first, i)).filter((day, i) => i < 35 || (day < after && i >= 35) || addDays(first, 35) < after);
  const rate = (from: string) => {
    const { done, planned } = habitRate(habit, habit.days, from, habit.doneToday ? today : addDays(today, -1), timezone);
    return planned ? `${Math.round((done / planned) * 100)}%` : 'None yet';
  };
  const month30 = habitRate(habit, habit.days, addDays(today, -30), addDays(today, -1), timezone);
  return (
    <Card aria-label="History" className="grid gap-5">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm text-muted-foreground">{name}, {scheduleText(habit).toLowerCase()}</p>
          <h2 className="text-xl break-words">{habit.title}</h2>
        </div>
        <Button variant="outline" size="sm" onClick={() => set({ habit })}><Pencil /> Edit</Button>
      </div>
      {habit.description && <p className="whitespace-pre-line text-muted-foreground">{habit.description}</p>}
      <dl className="grid grid-cols-2 gap-2">
        {[
          ['Current streak', streakText(habit, habit.streak)], ['Longest streak', streakText(habit, habit.longest)],
          ['Last 7 days', rate(addDays(today, -6))], ['Last 30 days', rate(addDays(today, -29))],
          ...(isFlexible(habit) ? [['This week', `${habit.thisWeek.done} of ${habit.thisWeek.target}`]] : [['Missed in 30 days', String(month30.planned - month30.done)]]),
          ['Times done', String(habit.days.size)],
        ].map(([label, value]) => <div key={label} className="rounded-md bg-muted px-4 py-3"><dt className="text-[13px] text-muted-foreground">{label}</dt><dd className="text-lg font-medium">{value}</dd></div>)}
      </dl>
      <div>
        <div className="mb-2 flex items-center justify-between">
          <Button variant="ghost" size="icon" aria-label="Month before" onClick={() => setMonth(addMonths(month, -1))}><ChevronLeft /></Button>
          <h3 className="font-medium" aria-live="polite">{monthName(month)}</h3>
          <Button variant="ghost" size="icon" aria-label="Month after" disabled={month >= today.slice(0, 7)} onClick={() => setMonth(addMonths(month, 1))}><ChevronRight /></Button>
        </div>
        <div className="grid grid-cols-7 gap-1 text-center text-sm">
          {days.slice(0, 7).map((day) => <span key={day} aria-hidden className="text-xs text-muted-foreground">{show(day, { weekday: 'narrow' })}</span>)}
          {days.map((day) => {
            if (day.slice(0, 7) !== month) return <span key={day} />;
            const done = habit.days.has(day);
            const missed = !done && !isFlexible(habit) && day < today && habitOn(habit, day);
            const label = `${show(day, { day: 'numeric', month: 'long' })}, ${done ? 'done' : missed ? 'missed' : 'not done'}`;
            return (
              <button key={day} type="button" disabled={day > today} aria-pressed={done} aria-label={label} title={label} onClick={() => void toggle(habit, day)} className={cn('mx-auto grid size-9 place-items-center rounded-full hover:bg-muted disabled:opacity-40 disabled:hover:bg-transparent', missed && 'border border-dashed border-muted-foreground/60', done && 'font-medium text-background', day === today && !done && 'ring-2 ring-foreground')} style={done ? { background: color } : undefined}>
                {Number(day.slice(8))}
              </button>
            );
          })}
        </div>
      </div>
    </Card>
  );
}
