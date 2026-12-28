import { addDays, belongsOn, belongsToday, dayKey, formatMoney, isOpen, entryTitle, minuteOfDay, moveTo, toCents, type Task } from '@/shared';
import { CalendarClock, NotebookPen, Plus, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { EntryRow } from '@/components/entry';
import { HabitTick } from '@/components/habit-parts';
import { Card, Page, type Tone } from '@/components/page';
import { TransactionList } from '@/components/transaction-list';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/fields';
import { Segmented } from '@/components/ui/segmented';
import { newEntryPath } from '@/lib/journal-view';
import { dayName } from '@/lib/plans-view';
import { cn, messageOf, plural } from '@/lib/utils';
import { addTask, useEntries, useHabits, useJournal, useTasks } from '@/records';
import { useUi } from '@/ui-state';
import { useMoney, useNow, useToday, useWorkspace } from '@/workspace';
import { CheckButton, TaskFacts, useChangeTask } from './tasks';

/** From this hour the page opens on the review. */
const EVENING = 18 * 60;

export function MyDayPage() {
  const { preferences: { timezone } } = useWorkspace();
  const evening = minuteOfDay(useNow(), timezone) >= EVENING;
  const [chosen, setChosen] = useState<'plan' | 'review' | null>(null);
  const today = useToday();
  const view = chosen ?? (evening ? 'review' : 'plan');
  const date = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(today));
  return (
    <Page wide title="My Day" subtitle={date}>
      <Segmented label="Show" className="mb-5" value={view} onChange={setChosen} options={[{ value: 'plan', label: 'Plan the day' }, { value: 'review', label: 'Evening review' }]} />
      <div key={view} className="grid items-start gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">{view === 'plan' ? <Plan today={today} /> : <Review today={today} />}</div>
    </Page>
  );
}

function Section({ title, note, tone, children }: { title: string; note?: string; tone?: Tone; children: ReactNode }) {
  return (
    <Card aria-label={title} className={cn('grid min-w-0 gap-3', tone)}>
      <h2 className="flex items-baseline justify-between gap-3">{title}{note && <span className="text-sm font-normal text-muted-foreground">{note}</span>}</h2>
      {children}
    </Card>
  );
}
const Quiet = ({ children }: { children: ReactNode }) => <p className="text-muted-foreground">{children}</p>;

const byDue = (a: Task, b: Task) => (a.due_on ?? '9999').localeCompare(b.due_on ?? '9999') || a.position - b.position;
const urgency = { urgent: 0, high: 1, medium: 2, low: 3 };

function useDay(today: string) {
  const { preferences: { timezone } } = useWorkspace();
  const tasks = useTasks();
  if (!tasks) return null;
  return {
    all: tasks,
    open: tasks.filter((t) => belongsToday(t, today)).sort((a, b) => urgency[a.priority] - urgency[b.priority] || byDue(a, b)),
    done: tasks.filter((t) => t.status === 'done' && t.completed_at && dayKey(new Date(t.completed_at), timezone) === today),
  };
}

function Plan({ today }: { today: string }) {
  const { db, preferences } = useWorkspace();
  const minute = minuteOfDay(useNow(), preferences.timezone);
  const day = useDay(today);
  const entries = useEntries(today, today);
  const coming = useEntries(addDays(today, 1), addDays(today, 7));
  const habits = useHabits()?.filter((h) => !h.archived_at && h.dueToday);
  const [title, setTitle] = useState('');
  if (!day || !entries || !coming || !habits) return null;
  const events = entries.filter((e) => e.kind === 'event');
  const deadlines = [...entries.filter((e) => e.kind === 'goal' || e.kind === 'project'), ...coming.filter((e) => e.kind !== 'event')];
  return (
    <>
      <div className="grid min-w-0 gap-5">
        <Section tone="tone-sky" title="Today’s tasks" note={day.open.length + day.done.length > 0 ? `${day.done.length} of ${day.open.length + day.done.length} done` : undefined}>
          {day.open.length === 0 && <Quiet>{day.done.length > 0 ? 'Everything for today is done.' : 'Nothing yet. Pick a few tasks below, or write a new one.'}</Quiet>}
          {day.open.length > 0 && <ul className="-my-2 divide-y">{day.open.map((task) => <DayTask key={task.id} task={task} today={today} />)}</ul>}
          <form className="flex gap-2" onSubmit={(event) => {
            event.preventDefault();
            if (title.trim()) addTask(db, { title: title.trim(), planned_on: today }).then(() => setTitle(''), (error) => void toast.error(messageOf(error)));
          }}>
            <Input aria-label="New task for today" autoComplete="off" placeholder="Add a task for today" maxLength={200} value={title} onChange={(event) => setTitle(event.target.value)} />
            <Button type="submit" variant="outline" disabled={!title.trim()}>Add</Button>
          </form>
          {day.done.length > 0 && <ul className="divide-y border-t">{day.done.map((task) => <DayTask key={task.id} task={task} today={today} />)}</ul>}
        </Section>
        <Picks tasks={day.all.filter((t) => isOpen(t) && !belongsToday(t, today))} today={today} />
      </div>
      <div className="grid min-w-0 gap-5">
        <Section tone="tone-mint" title="Events">
          {events.length === 0 ? <Quiet>No events today.</Quiet> : <ul>{events.map((e) => <div key={e.key} className={cn(e.day === today && e.endDay === today && e.end !== null && e.end <= minute && 'opacity-60')}><EntryRow entry={e} /></div>)}</ul>}
        </Section>
        <HabitSection habits={habits} today={today} />
        <Section title="Coming up" note="Next 7 days">
          {deadlines.length === 0 ? <Quiet>No deadlines in the next week.</Quiet> : (
            <ul>{deadlines.slice(0, 8).map((e) => <li key={e.key} className="flex items-center gap-3"><span className="w-20 shrink-0 text-[13px] text-muted-foreground">{dayName(e.day, today, preferences)}</span><ul className="min-w-0 flex-1"><EntryRow entry={e} /></ul></li>)}</ul>
          )}
        </Section>
      </div>
    </>
  );
}

function HabitSection({ habits, today }: { habits: NonNullable<ReturnType<typeof useHabits>>; today: string }) {
  const { set } = useUi();
  return (
    <Section tone="tone-butter" title="Habits" note={habits.length > 0 ? `${habits.filter((h) => h.doneToday).length} of ${habits.length} done` : undefined}>
      {habits.length === 0
        ? <div className="grid justify-items-start gap-3"><Quiet>No habits for today.</Quiet><Button variant="outline" size="sm" onClick={() => set({ habit: 'new' })}><Plus /> New habit</Button></div>
        : <ul className="-my-1">{habits.map((h) => <HabitTick key={h.id} habit={h} day={today} />)}</ul>}
    </Section>
  );
}

const PICKS = 5;

/** Open tasks that are not in today yet: started ones first, then the closest due date. */
function Picks({ tasks, today }: { tasks: Task[]; today: string }) {
  const change = useChangeTask();
  const { set } = useUi();
  const [query, setQuery] = useState('');
  const words = query.trim().toLowerCase();
  if (tasks.length === 0) return null;
  const found = tasks.filter((t) => t.title.toLowerCase().includes(words)).sort((a, b) => Number(b.status === 'doing') - Number(a.status === 'doing') || byDue(a, b) || urgency[a.priority] - urgency[b.priority]);
  return (
    <Section title="Pick from your tasks" note={`${tasks.length} waiting`}>
      {tasks.length > PICKS && <Input type="search" aria-label="Search your tasks" placeholder="Search your tasks" value={query} onChange={(event) => setQuery(event.target.value)} />}
      {found.length === 0 && <Quiet>No tasks match.</Quiet>}
      <ul className="-my-1 divide-y">
        {found.slice(0, PICKS).map((task) => (
          <li key={task.id} className="flex items-center gap-3 py-2.5">
            <div className="min-w-0 flex-1"><button type="button" className="max-w-full text-left break-words hover:underline" onClick={() => set({ task })}>{task.title}</button><TaskFacts task={task} /></div>
            <Button variant="outline" size="sm" aria-label={`Do ${task.title} today`} onClick={() => void change(task, { planned_on: today })}><Plus /> Today</Button>
          </li>
        ))}
      </ul>
    </Section>
  );
}

/** A task in today, with every way to move it on. Nothing moves by itself. */
function DayTask({ task, today, review }: { task: Task; today: string; review?: boolean }) {
  const { set } = useUi();
  const change = useChangeTask();
  const { preferences } = useWorkspace();
  const [dating, setDating] = useState(false);
  const open = isOpen(task);
  const tomorrow = addDays(today, 1);
  const move = async (day: string) => {
    setDating(false);
    const before = { due_on: task.due_on, planned_on: task.planned_on ?? null };
    await change(task, moveTo(task, day));
    toast.success(`Moved to ${dayName(day, today, preferences).toLowerCase()}`, { action: { label: 'Undo', onClick: () => void change(task, before) } });
  };
  const onlyPicked = open && Boolean(task.planned_on) && !(task.due_on && task.due_on <= today);
  return (
    <li className="flex items-start gap-3.5 py-3">
      <CheckButton task={task} className="mt-px" />
      <div className="min-w-0 flex-1">
        <button type="button" className={cn('max-w-full text-left break-words hover:underline', !open && 'text-muted-foreground line-through')} onClick={() => set({ task })}>{task.title}</button>
        <TaskFacts task={task} />
        {open && (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" aria-label={`Move ${task.title} to tomorrow`} onClick={() => void move(tomorrow)}>Tomorrow</Button>
            {dating
              ? <Input type="date" autoFocus aria-label={`New day for ${task.title}`} min={tomorrow} className="h-9 w-40" onChange={(event) => event.target.value >= tomorrow && void move(event.target.value)} onBlur={() => setDating(false)} />
              : <Button variant="outline" size="sm" aria-label={`Pick a day for ${task.title}`} onClick={() => setDating(true)}><CalendarClock /> Pick a day</Button>}
            {onlyPicked && !review && <Button variant="ghost" size="sm" aria-label={`Take ${task.title} out of today`} onClick={() => void change(task, { planned_on: null })}><X /> Not today</Button>}
            {review && <Button variant="ghost" size="sm" aria-label={`Cancel ${task.title}`} onClick={async () => {
              const { status } = task;
              await change(task, { status: 'cancelled' });
              toast.success('Task cancelled', { action: { label: 'Undo', onClick: () => void change({ ...task, status: 'cancelled' }, { status }) } });
            }}><X /> Cancel it</Button>}
          </div>
        )}
      </div>
    </li>
  );
}

function Review({ today }: { today: string }) {
  const { preferences: { currency } } = useWorkspace();
  const { set } = useUi();
  const day = useDay(today);
  const money = useMoney();
  const habits = useHabits()?.filter((h) => !h.archived_at && h.dueToday);
  const tomorrow = addDays(today, 1);
  const entries = useEntries(tomorrow, tomorrow);
  const written = useJournal()?.entries.filter((e) => e.day === today);
  if (!day || !money || !habits || !entries || !written) return null;
  const next = day.all.filter((t) => belongsOn(t, tomorrow)).sort(byDue);
  const spent = money.all.filter((t) => t.kind === 'expense' && t.occurred_on === today);
  const total = spent.filter((t) => money.byId.get(t.account_id)?.currency === currency).reduce((sum, t) => sum + toCents(t.amount), 0);
  const others = entries.filter((e) => e.kind !== 'task');
  return (
    <>
      <div className="grid min-w-0 gap-5">
        <Section tone="tone-peach" title="Not finished" note={day.open.length > 0 ? plural(day.open.length, 'task') : undefined}>
          {day.open.length === 0 ? <Quiet>Nothing is left over from today.</Quiet> : (
            <>
              <p className="text-sm text-muted-foreground">Move each one on, or leave it and it stays in My Day until you decide.</p>
              <ul className="-my-1 divide-y">{day.open.map((task) => <DayTask key={task.id} task={task} today={today} review />)}</ul>
            </>
          )}
        </Section>
        <Section tone="tone-sky" title="Done today" note={day.done.length > 0 ? plural(day.done.length, 'task') : undefined}>
          {day.done.length === 0 ? <Quiet>No tasks finished today.</Quiet> : <ul className="-my-2 divide-y">{day.done.map((task) => <DayTask key={task.id} task={task} today={today} />)}</ul>}
        </Section>
        <Section title="Spent today" note={spent.length > 0 ? formatMoney(total, currency) : undefined}>
          {spent.length === 0 ? <Quiet>No expenses recorded today.</Quiet> : <div className="[&_h3]:sr-only [&_li>button]:bg-inset"><TransactionList items={spent} money={money} /></div>}
          <Button variant="outline" size="sm" className="justify-self-start" onClick={() => set({ adding: 'expense' })}><Plus /> Add expense</Button>
        </Section>
      </div>
      <div className="grid min-w-0 gap-5">
        <HabitSection habits={habits} today={today} />
        <Section title="Journal">
          {written.length === 0 ? <Quiet>How did today go?</Quiet> : <ul className="grid gap-1.5">{written.map((e) => <li key={e.id}><Link to={`/journal/${e.id}`} className="break-words hover:underline">{entryTitle(e)}</Link></li>)}</ul>}
          <Button asChild variant="outline" size="sm" className="justify-self-start"><Link to={newEntryPath(today)}><NotebookPen /> {written.length === 0 ? 'Write about today' : 'Write another'}</Link></Button>
        </Section>
        <Section tone="tone-mint" title="Tomorrow">
          {others.length + next.length === 0 && <Quiet>Nothing planned yet.</Quiet>}
          {others.length > 0 && <ul>{others.map((e) => <EntryRow key={e.key} entry={e} />)}</ul>}
          {next.length > 0 && <ul className={cn('grid gap-2', others.length > 0 && 'border-t pt-3')}>{next.map((task) => <li key={task.id} className="flex items-start gap-3"><CheckButton task={task} /><button type="button" className="min-w-0 text-left break-words hover:underline" onClick={() => set({ task })}>{task.title}</button></li>)}</ul>}
        </Section>
      </div>
    </>
  );
}
