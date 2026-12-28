import { addDays, dailySpending, dayKey, formatDate, formatMoney, isOpen, minuteOfDay, resolveWidgets, toCents, type Entry, type Task, type Transaction, type WidgetId } from '@/shared';
import { CalendarCheck, CalendarDays, ChevronRight, Inbox, Lightbulb, Receipt, ShoppingCart, SlidersHorizontal, Target, TrendingUp, Wallet, type LucideIcon } from 'lucide-react';
import { useState, type ComponentType, type ReactNode } from 'react';
import { Link } from 'react-router';
import { CaptureForm } from '@/components/capture-form';
import { CaptureItem } from '@/components/capture-item';
import { DayBars } from '@/components/charts';
import { DayWidget } from '@/components/day-widget';
import { clock, EntryRow } from '@/components/entry';
import { FocusSummary, useFocusStats } from '@/components/focus-parts';
import { ProgressBar, ProgressRing } from '@/components/goal-parts';
import { HabitTick } from '@/components/habit-parts';
import { Card, Empty, Page, Panel } from '@/components/page';
import { useSyncSummary } from '@/components/sync-status';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/fields';
import { categoryOf } from '@/lib/money-view';
import { dayName, dueText, goalCategoryLook } from '@/lib/plans-view';
import { cn, plural } from '@/lib/utils';
import { useEntries, useGoals, useHabits, useNotes, useProjects, useTasks } from '@/records';
import { useUi } from '@/ui-state';
import { useCaptures, useMoney, useNow, useToday, useWorkspace } from '@/workspace';
import { TaskRow } from './tasks';

interface WidgetProps {
  /** How many days the figures cover, up to today. */
  days: number;
}

/** How much of a wide screen each one takes: all of it, two thirds or one third. */
export const widgets: Record<WidgetId, { name: string; size: 'full' | 'wide' | 'narrow'; component: ComponentType<WidgetProps> }> = {
  welcome: { name: 'Welcome', size: 'full', component: WelcomePanel },
  balance: { name: 'Total balance', size: 'narrow', component: BalanceCard },
  spent: { name: 'Spent', size: 'narrow', component: SpentCard },
  earned: { name: 'Earned', size: 'narrow', component: EarnedCard },
  tasks_done: { name: 'Completed tasks', size: 'narrow', component: TasksCard },
  goals_active: { name: 'Active goals', size: 'narrow', component: GoalsCard },
  week: { name: 'Next 7 days', size: 'narrow', component: WeekCard },
  notes: { name: 'Mind Space', size: 'narrow', component: NotesCard },
  captured: { name: 'Captured', size: 'narrow', component: CapturedCard },
  tasks: { name: 'Tasks', size: 'wide', component: TasksPanel },
  agenda: { name: 'Coming up', size: 'narrow', component: AgendaPanel },
  focus: { name: 'Focus', size: 'narrow', component: FocusPanel },
  goals: { name: 'Goals', size: 'wide', component: GoalsPanel },
  projects: { name: 'Active projects', size: 'narrow', component: ProjectsPanel },
  habits: { name: 'Today’s habits', size: 'narrow', component: HabitsPanel },
  trend: { name: 'Spending by day', size: 'wide', component: TrendPanel },
  spending: { name: 'Spending by category', size: 'narrow', component: SpendingPanel },
  transactions: { name: 'Recent transactions', size: 'wide', component: TransactionsPanel },
  day: { name: 'This week', size: 'narrow', component: DayWidget },
  capture: { name: 'Quick capture', size: 'narrow', component: CapturePanel },
  inbox: { name: 'Recent captures', size: 'wide', component: InboxPanel },
  sync: { name: 'Sync status', size: 'narrow', component: SyncPanel },
};

export function OverviewPage() {
  const { preferences } = useWorkspace();
  const [days, setDays] = useState(30);
  const visible = resolveWidgets(preferences.overview_widgets).filter((widget) => widget.visible);
  return (
    <Page
      wide
      title="Overview"
      subtitle={formatDate(useNow(), preferences, { weekday: true })}
      actions={
        <>
          <Select aria-label="Period" className="w-auto rounded-full border-transparent bg-muted max-sm:order-last max-sm:w-full" value={days} onChange={(event) => setDays(Number(event.target.value))}>
            <option value={7}>Last 7 days</option>
            <option value={30}>Last 30 days</option>
          </Select>
          <Button asChild variant="outline" size="icon" className="size-11">
            <Link to="/settings/overview" aria-label="Arrange Overview" title="Arrange Overview"><SlidersHorizontal /></Link>
          </Button>
        </>
      }
    >
      {visible.length === 0 && (
        <Empty action={<Button asChild variant="outline"><Link to="/settings/overview">Arrange Overview</Link></Button>}>Every widget is hidden.</Empty>
      )}
      <OverviewGrid ids={visible.map((widget) => widget.id)} days={days} />
    </Page>
  );
}

export function OverviewGrid({ ids, days }: { ids: WidgetId[]; days: number }) {
  return (
    <div className="grid grid-flow-dense gap-5 sm:grid-cols-2 xl:grid-cols-3">
      {ids.map((id) => {
        const { size, component: Widget } = widgets[id];
        return <div key={id} className={cn('grid min-w-0', size !== 'narrow' && 'sm:col-span-2', size === 'full' && 'xl:col-span-3')}><Widget days={days} /></div>;
      })}
    </div>
  );
}

/** A greeting, what today holds, and the goals closest to their date. */
function WelcomePanel() {
  const { user, preferences: { timezone, display_name } } = useWorkspace();
  const { set } = useUi();
  const now = useNow();
  const today = useToday();
  const tasks = useTasks();
  const goals = useGoals()?.goals;
  const entries = useEntries(today, today);
  if (!tasks || !goals || !entries) return null;
  const minute = minuteOfDay(now, timezone);
  const due = tasks.filter((t) => isOpen(t) && t.due_on !== null && t.due_on <= today).length;
  const next = entries.filter((e) => e.kind === 'event' && e.start !== null && e.start >= minute).sort((a, b) => a.start! - b.start!)[0];
  const active = goals.filter((g) => !g.achieved_at).sort((a, b) => (a.due_on ?? '9999').localeCompare(b.due_on ?? '9999')).slice(0, 3);
  const name = (display_name || user?.name || '').split(' ')[0];
  return (
    <section aria-label="Welcome" className="grid min-w-0 gap-6 rounded-xl p-5 tone-ink sm:p-7 xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
      <div className="flex flex-col items-start gap-5">
        <div className="grid gap-2">
          <h2 className="text-2xl">{minute < 12 * 60 ? 'Good morning' : minute < 17 * 60 ? 'Good afternoon' : 'Good evening'}{name && `, ${name}`}</h2>
          <p className="max-w-sm text-muted-foreground">
            {due > 0 ? `${plural(due, 'task')} to finish today.` : 'No tasks are due today.'}{' '}
            {next ? `Next up is ${next.title} at ${clock(next.start!)}.` : 'Nothing else is on your calendar.'}
          </p>
        </div>
        {due > 0
          ? <Button asChild className="mt-auto pr-1.5"><Link to="/tasks">See your tasks <RoundArrow /></Link></Button>
          : <Button className="mt-auto pr-1.5" onClick={() => set({ adding: 'task' })}>Add a task <RoundArrow /></Button>}
      </div>
      <ul className="scroll-row -mx-5 gap-4 scroll-px-5 px-5 sm:mx-0 sm:grid sm:grid-cols-3 sm:px-0">
        {active.map((goal) => {
          const { name: category, color } = goalCategoryLook[goal.category];
          return (
            <li key={goal.id} className="relative flex w-60 shrink-0 snap-start flex-col gap-3 rounded-lg p-5 tone-paper sm:w-auto">
              <span className="flex items-center gap-2 text-sm text-muted-foreground"><span aria-hidden className="size-2.5 rounded-full" style={{ background: color }} />{category}</span>
              <h3 className="flex-1 text-lg leading-snug"><button type="button" className="text-left after:absolute after:inset-0 after:rounded-lg" onClick={() => set({ goal })}>{goal.title}</button></h3>
              <div className="grid gap-1.5 text-sm">
                <p className="flex justify-between gap-3"><span className="text-muted-foreground">{dueText(goal.due_on, today)}</span>{goal.progress}%</p>
                <Bar share={goal.progress / 100} color="var(--foreground)" />
              </div>
            </li>
          );
        })}
        {active.length === 0 && (
          <li className="grid content-center justify-items-start gap-4 rounded-lg p-5 tone-paper max-sm:w-full sm:col-span-3">
            <p className="text-muted-foreground">Your goals show here, with how far along you are.</p>
            <Button size="sm" onClick={() => set({ goal: 'new' })}>New goal</Button>
          </li>
        )}
      </ul>
    </section>
  );
}

const RoundArrow = () => <span aria-hidden className="ml-2 grid size-8 place-items-center rounded-full bg-primary-foreground text-primary"><ChevronRight /></span>;

interface Line {
  name: string;
  value: string;
  /** 0 to 1 */
  share: number;
  color: string;
}

function SummaryCard({ title, icon: Icon, color, value, lines, empty, total }: {
  title: string;
  icon: LucideIcon;
  color: string;
  value: string;
  lines: Line[];
  empty: ReactNode;
  total?: Omit<Line, 'color'>;
}) {
  return (
    <Card aria-label={title} className="flex min-w-0 flex-col">
      <div className="flex items-start justify-between gap-3">
        <h2 className="pt-1.5 text-base font-normal text-muted-foreground">{title}</h2>
        <span className="grid size-9 shrink-0 place-items-center rounded-md" style={{ color, background: `color-mix(in srgb, ${color} 18%, transparent)` }}><Icon aria-hidden className="size-[18px]" /></span>
      </div>
      <p className="mt-2 mb-4 font-num text-3xl leading-tight font-medium">{value}</p>
      <div className="grid flex-1 content-start gap-2.5 text-[13px]">
        {lines.length === 0 && <p className="text-muted-foreground">{empty}</p>}
        {lines.map((line) => <BarLine key={line.name} {...line} />)}
      </div>
      {total && <div className="mt-3 border-t pt-3 text-[13px]"><BarLine {...total} color="var(--muted-foreground)" quiet /></div>}
    </Card>
  );
}

function BarLine({ name, value, share, color, quiet }: Line & { quiet?: boolean }) {
  return (
    <div className="grid gap-1">
      <div className="flex items-center justify-between gap-3">
        <span className="flex min-w-0 items-center gap-1.5 text-muted-foreground">
          {!quiet && <span aria-hidden className="size-1.5 shrink-0 rounded-full" style={{ background: color }} />}
          <span className="truncate">{name}</span>
        </span>
        <span className="font-medium whitespace-nowrap tabular-nums">{value}</span>
      </div>
      <Bar share={share} color={color} />
    </div>
  );
}

function Bar({ share, color }: { share: number; color: string }) {
  return (
    <div aria-hidden className="h-1.5 overflow-hidden rounded-full bg-muted">
      <div className="h-full rounded-full" style={{ width: `${Math.min(Math.max(share, 0), 1) * 100}%`, background: color }} />
    </div>
  );
}

const accountColors = ['var(--hue-purple)', 'var(--hue-green)', 'var(--hue-orange)'];
const percent = (share: number) => `${Math.round(share * 100)}%`;

function BalanceCard() {
  const { preferences: { currency } } = useWorkspace();
  const money = useMoney();
  if (!money) return null;
  const mine = money.accounts.filter((a) => a.currency === currency).map((a) => ({ name: a.name, balance: money.balances.get(a.id) ?? 0 }));
  const held = mine.reduce((sum, a) => sum + Math.max(a.balance, 0), 0) || 1;
  const largest = mine.sort((a, b) => b.balance - a.balance).slice(0, 3);
  const shown = largest.reduce((sum, a) => sum + a.balance, 0);
  const rest = mine.length - largest.length;
  return (
    <SummaryCard
      title="Total balance"
      icon={Wallet}
      color="var(--hue-purple)"
      value={formatMoney(money.total, currency)}
      lines={largest.map((a, i) => ({ name: a.name, value: formatMoney(a.balance, currency), share: a.balance / held, color: accountColors[i]! }))}
      empty={<AddAccount />}
      total={rest > 0 ? { name: `${rest} more`, value: formatMoney(money.total - shown, currency), share: (money.total - shown) / held } : undefined}
    />
  );
}

function AddAccount() {
  const { set } = useUi();
  return <>Add an account to see what you have. <Button variant="link" size="inline" onClick={() => set({ account: 'new' })}>Add account</Button></>;
}

/** Totals per category for the last days, largest first. */
function useRange(kind: Transaction['kind'], days: number) {
  const today = useToday();
  const money = useMoney();
  if (!money) return null;
  const from = addDays(today, 1 - days);
  const inRange = money.transactions.filter((t) => t.occurred_on >= from && t.occurred_on <= today);
  const sum = (list: Transaction[]) => list.reduce((value, t) => value + toCents(t.amount), 0);
  const chosen = inRange.filter((t) => t.kind === kind);
  return {
    money,
    today,
    total: sum(chosen),
    count: chosen.length,
    other: sum(inRange.filter((t) => t.kind !== kind)),
    categories: [...Map.groupBy(chosen, (t) => t.category)].map(([id, list]) => ({ ...categoryOf(id), id, total: sum(list) })).sort((a, b) => b.total - a.total),
  };
}

function SpentCard({ days }: WidgetProps) {
  const { preferences: { currency } } = useWorkspace();
  const range = useRange('expense', days);
  if (!range) return null;
  const { total, other: income, categories } = range;
  return (
    <SummaryCard
      title={`Spent in ${days} days`}
      icon={ShoppingCart}
      color="var(--bad)"
      value={formatMoney(total, currency)}
      lines={categories.slice(0, 3).map((c) => ({ name: c.name, value: formatMoney(c.total, currency), share: c.total / total, color: c.color }))}
      empty={`Nothing spent in the last ${days} days.`}
      total={income > 0 ? { name: 'Part of what you earned', value: percent(total / income), share: total / income } : undefined}
    />
  );
}

function EarnedCard({ days }: WidgetProps) {
  const { preferences: { currency } } = useWorkspace();
  const range = useRange('income', days);
  if (!range) return null;
  const { total, other: spent, categories } = range;
  const kept = total - spent;
  return (
    <SummaryCard
      title={`Earned in ${days} days`}
      icon={TrendingUp}
      color="var(--good)"
      value={formatMoney(total, currency)}
      lines={categories.slice(0, 3).map((c) => ({ name: c.name, value: formatMoney(c.total, currency), share: c.total / total, color: 'var(--good)' }))}
      empty={`No income in the last ${days} days.`}
      total={total > 0 ? { name: kept >= 0 ? 'Kept' : 'Spent beyond income', value: formatMoney(Math.abs(kept), currency), share: Math.abs(kept) / total } : undefined}
    />
  );
}

function CapturedCard({ days }: WidgetProps) {
  const now = useNow();
  const inbox = useCaptures('inbox');
  const archived = useCaptures('archived');
  if (!inbox || !archived) return null;
  const since = new Date(now.getTime() - days * 86_400_000).toISOString();
  const waiting = inbox.filter((c) => c.captured_at >= since).length;
  const sorted = archived.filter((c) => c.captured_at >= since).length;
  const count = waiting + sorted;
  return (
    <SummaryCard
      title={`Captured in ${days} days`}
      icon={Inbox}
      color="var(--hue-yellow)"
      value={String(count)}
      lines={count ? [
        { name: 'Waiting in Inbox', value: String(waiting), share: waiting / count, color: 'var(--hue-yellow)' },
        { name: 'Archived', value: String(sorted), share: sorted / count, color: 'var(--hue-green)' },
      ] : []}
      empty={`Nothing captured in the last ${days} days.`}
      total={count ? { name: 'Sorted', value: percent(sorted / count), share: sorted / count } : undefined}
    />
  );
}

function TasksCard({ days }: WidgetProps) {
  const { preferences: { timezone } } = useWorkspace();
  const today = useToday();
  const tasks = useTasks();
  if (!tasks) return null;
  const doneOn = (t: Task) => (t.status === 'done' && t.completed_at ? dayKey(new Date(t.completed_at), timezone) : '');
  /** Done since a day, out of those and what was due by today and is still open. */
  const since = (from: string) => {
    const done = tasks.filter((t) => doneOn(t) >= from && doneOn(t) !== '').length;
    const all = done + tasks.filter((t) => isOpen(t) && t.due_on !== null && t.due_on <= today).length;
    return { done, all, share: all ? done / all : 0 };
  };
  const [day, period] = [since(today), since(addDays(today, 1 - days))];
  const overdue = tasks.filter((t) => isOpen(t) && t.due_on !== null && t.due_on < today).length;
  return (
    <SummaryCard
      title="Completed tasks"
      icon={CalendarCheck}
      color="var(--hue-green)"
      value={`${period.done} / ${period.all}`}
      lines={period.all ? [
        { name: 'Today', value: `${day.done} / ${day.all}`, share: day.share, color: 'var(--hue-blue)' },
        { name: `Last ${days} days`, value: `${period.done} / ${period.all}`, share: period.share, color: 'var(--hue-green)' },
        { name: 'Overdue', value: String(overdue), share: overdue / period.all, color: 'var(--bad)' },
      ] : []}
      empty="No tasks finished or due yet."
      total={period.all ? { name: 'Completion rate', value: percent(period.share), share: period.share } : undefined}
    />
  );
}

function GoalsCard() {
  const goals = useGoals()?.goals.filter((g) => !g.achieved_at);
  if (!goals) return null;
  const average = goals.length ? Math.round(goals.reduce((sum, g) => sum + g.progress, 0) / goals.length) : 0;
  return (
    <SummaryCard
      title="Active goals"
      icon={Target}
      color="var(--hue-yellow)"
      value={String(goals.length)}
      lines={goals.sort((a, b) => b.progress - a.progress).slice(0, 3).map((g) => ({ name: g.title, value: `${g.progress}%`, share: g.progress / 100, color: goalCategoryLook[g.category].color }))}
      empty="Add a goal to follow your progress."
      total={goals.length ? { name: 'Average progress', value: `${average}%`, share: average / 100 } : undefined}
    />
  );
}

function WeekCard() {
  const today = useToday();
  const entries = useEntries(today, addDays(today, 6));
  if (!entries) return null;
  const count = (kind: Entry['kind']) => entries.filter((e) => e.kind === kind).length;
  const line = (name: string, kind: Entry['kind'], color: string) => ({ name, value: String(count(kind)), share: count(kind) / entries.length, color });
  return (
    <SummaryCard
      title="Next 7 days"
      icon={CalendarDays}
      color="var(--hue-blue)"
      value={String(entries.length)}
      lines={entries.length ? [line('Events', 'event', 'var(--hue-blue)'), line('Tasks due', 'task', 'var(--hue-green)'), line('Goal dates', 'goal', 'var(--hue-orange)'), line('Project dates', 'project', 'var(--hue-purple)')] : []}
      empty="Nothing planned for the next week."
    />
  );
}

function NotesCard({ days }: WidgetProps) {
  const now = useNow();
  const data = useNotes();
  if (!data) return null;
  const { notes, graph } = data;
  const since = new Date(now.getTime() - days * 86_400_000).toISOString();
  const linked = notes.filter((n) => graph.out.get(n.id)!.size + graph.back.get(n.id)!.size > 0).length;
  const edited = notes.filter((n) => n.updated_at >= since).length;
  return (
    <SummaryCard
      title="Mind Space"
      icon={Lightbulb}
      color="var(--hue-orange)"
      value={plural(notes.length, 'note')}
      lines={notes.length ? [
        { name: `Edited in ${days} days`, value: String(edited), share: edited / notes.length, color: 'var(--hue-orange)' },
        { name: 'Linked to another note', value: String(linked), share: linked / notes.length, color: 'var(--hue-purple)' },
      ] : []}
      empty="Nothing written yet."
    />
  );
}

function AgendaPanel() {
  const { set } = useUi();
  const { preferences } = useWorkspace();
  const today = useToday();
  const minute = minuteOfDay(useNow(), preferences.timezone);
  // Tasks have their own panel.
  const entries = useEntries(today, addDays(today, 30))?.filter((e) => e.kind !== 'task' && !(e.day === today && e.end !== null && e.end <= minute)).slice(0, RECENT);
  if (!entries) return null;
  const byDay = Map.groupBy(entries, (e) => (e.day < today ? today : e.day));
  return (
    <Panel tone="tone-mint" title="Coming up" to="/calendar" link="Calendar">
      {entries.length === 0
        ? <Empty action={<Button variant="outline" onClick={() => set({ event: { day: today } })}>New event</Button>}>No events in the next 30 days.</Empty>
        : <div className="grid gap-3">{[...byDay].map(([day, list]) => <section key={day}><h3 className="mb-0.5 text-[13px] font-medium text-muted-foreground">{dayName(day, today, preferences)}</h3><ul>{list.map((e) => <EntryRow key={e.key} entry={e} />)}</ul></section>)}</div>}
    </Panel>
  );
}

function TrendPanel({ days }: WidgetProps) {
  const { preferences: { currency } } = useWorkspace();
  const today = useToday();
  const money = useMoney();
  if (!money) return null;
  const name = (day: string, style: 'short' | 'long') =>
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'UTC',
      ...(style === 'long' ? { weekday: 'short', day: 'numeric', month: 'short' } : days <= 7 ? { weekday: 'short' } : { day: 'numeric', month: 'short' }),
    }).format(new Date(day));
  const list = dailySpending(money.transactions, today, days);
  const total = list.reduce((sum, day) => sum + day.total, 0);
  return (
    <Panel tone="tone-peach" title="Spending by day" to="/finance" link="Finance">
      <p className="mb-5"><span className="text-3xl font-medium">{formatMoney(total, currency)}</span> <span className="text-muted-foreground">spent in {days} days. You have {formatMoney(money.total, currency)}.</span></p>
      <DayBars days={list} currency={currency} height={190} name={name} />
    </Panel>
  );
}

function SpendingPanel({ days }: WidgetProps) {
  const { preferences: { currency } } = useWorkspace();
  const range = useRange('expense', days);
  if (!range) return null;
  const { money, today, total, count, categories } = range;
  const month = dailySpending(money.transactions, today, 30);
  const sum = (last: number) => formatMoney(month.slice(-last).reduce((value, d) => value + d.total, 0), currency);
  const free = month.slice(-days).filter((d) => d.total === 0).length;
  const largest = categories[0]?.total ?? 1;
  return (
    <Panel title="Spending by category" to="/finance/categories">
      <dl className="grid grid-cols-3 divide-x rounded-md bg-muted">
        {[['Today', sum(1)], ['7 days', sum(7)], ['30 days', sum(30)]].map(([label, value]) => (
          <div key={label} className="flex min-w-0 flex-col-reverse px-2 py-3 text-center">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="font-num text-[clamp(0.85rem,3.6vw,1.1rem)] font-semibold tracking-tight">{value}</dd>
          </div>
        ))}
      </dl>
      <ul className="my-5 grid gap-3 text-sm">
        {categories.length === 0 && <li className="text-muted-foreground">Nothing spent in the last {days} days.</li>}
        {categories.slice(0, 5).map((c) => (
          <li key={c.id} className="grid grid-cols-[6.5rem_minmax(0,1fr)_5.5rem] items-center gap-3">
            <span className="truncate text-muted-foreground">{c.name}</span>
            <Bar share={c.total / largest} color={c.color} />
            <span className="text-right font-num text-[13px]">{formatMoney(c.total, currency)}</span>
          </li>
        ))}
      </ul>
      <dl className="grid grid-cols-3 divide-x rounded-md border">
        {([[Receipt, String(count), 'Expenses', 'inherit'], [ShoppingCart, formatMoney(Math.round(total / days / 100) * 100, currency), 'A day', 'var(--bad)'], [CalendarCheck, String(free), 'Days with none', 'var(--good)']] as const).map(([Icon, value, label, color]) => (
          <div key={label} className="flex min-w-0 flex-col-reverse items-center px-2 py-3 text-center">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="flex items-center gap-1.5 font-num font-semibold tracking-tight max-sm:text-sm" style={{ color }}><Icon aria-hidden className="size-4 max-sm:hidden" />{value}</dd>
          </div>
        ))}
      </dl>
    </Panel>
  );
}

function TasksPanel() {
  const { set } = useUi();
  const tasks = useTasks();
  if (!tasks) return null;
  const open = tasks.filter(isOpen).sort((a, b) => (a.due_on ?? '9999').localeCompare(b.due_on ?? '9999') || a.position - b.position);
  const list = open.slice(0, RECENT);
  return (
    <Panel tone="tone-sky" title="Tasks" to="/tasks" link={open.length > 0 ? `See all ${open.length}` : 'Tasks'}>
      {list.length === 0
        ? <Empty action={<Button variant="outline" onClick={() => set({ adding: 'task' })}>Add task</Button>}>Nothing to do right now.</Empty>
        : <ul className="-my-3 divide-y">{list.map((task) => <TaskRow key={task.id} task={task} />)}</ul>}
    </Panel>
  );
}

function FocusPanel() {
  const stats = useFocusStats();
  return stats ? <Panel tone="tone-butter" title="Focus" to="/focus" link="Start a session"><FocusSummary stats={stats} /></Panel> : null;
}

function GoalsPanel() {
  const { set } = useUi();
  const today = useToday();
  const goals = useGoals()?.goals.filter((g) => !g.achieved_at).sort((a, b) => (a.due_on ?? '9999').localeCompare(b.due_on ?? '9999'));
  if (!goals) return null;
  return (
    <Panel title="Goals" to="/goals" link={goals.length > 0 ? `See all ${goals.length}` : 'Goals'}>
      {goals.length === 0
        ? <Empty action={<Button variant="outline" onClick={() => set({ goal: 'new' })}>New goal</Button>}>Add a goal to follow your progress here.</Empty>
        : (
          <ul className="grid gap-4">
            {goals.slice(0, 4).map((goal) => (
              <li key={goal.id} className="flex items-center gap-4">
                <ProgressRing value={goal.progress} color={goalCategoryLook[goal.category].color} size={46} />
                <div className="min-w-0 flex-1">
                  <button type="button" className="block max-w-full truncate text-left font-medium hover:underline" onClick={() => set({ goal })}>{goal.title}</button>
                  <p className="text-[13px] text-muted-foreground">{dueText(goal.due_on, today)}{goal.streak > 0 && `, ${goal.streak}-day streak`}</p>
                </div>
                <Button variant="outline" size="sm" onClick={() => set({ checkin: goal })}>{goal.checkedToday ? 'Checked in' : 'Check in'}</Button>
              </li>
            ))}
          </ul>
        )}
    </Panel>
  );
}

function HabitsPanel() {
  const { set } = useUi();
  const today = useToday();
  const habits = useHabits()?.filter((h) => !h.archived_at && h.dueToday);
  if (!habits) return null;
  return (
    <Panel title="Today’s habits" to="/habits" link="Habits">
      {habits.length === 0
        ? <Empty action={<Button variant="outline" onClick={() => set({ habit: 'new' })}>New habit</Button>}>No habits for today.</Empty>
        : <ul className="-my-2">{habits.map((h) => <HabitTick key={h.id} habit={h} day={today} />)}</ul>}
    </Panel>
  );
}

function ProjectsPanel() {
  const { set } = useUi();
  const today = useToday();
  const projects = useProjects()?.projects.filter((p) => p.status === 'active').sort((a, b) => (a.due_on ?? '9999').localeCompare(b.due_on ?? '9999'));
  if (!projects) return null;
  return (
    <Panel title="Active projects" to="/projects" link={projects.length > 0 ? `See all ${projects.length}` : 'Projects'}>
      {projects.length === 0
        ? <Empty action={<Button variant="outline" onClick={() => set({ project: 'new' })}>New project</Button>}>Projects you are working on show here.</Empty>
        : (
          <ul className="grid gap-4">
            {projects.slice(0, 4).map((project) => (
              <li key={project.id} className="grid gap-1.5">
                <p className="flex justify-between gap-3"><Link to={`/projects/${project.id}`} className="truncate font-medium hover:underline">{project.name}</Link><span>{project.progress}%</span></p>
                <ProgressBar title={project.name} value={project.progress} color={project.look.color} />
                <p className="text-[13px] text-muted-foreground">{project.due_on ? dueText(project.due_on, today) : 'No deadline'}</p>
              </li>
            ))}
          </ul>
        )}
    </Panel>
  );
}

const RECENT = 5;

function TransactionsPanel() {
  const { preferences } = useWorkspace();
  const { set } = useUi();
  const money = useMoney();
  if (!money) return null;
  return (
    <Panel title="Recent transactions" to={money.all.length > RECENT ? '/finance/transactions' : undefined} link={`See all ${money.all.length}`}>
      {money.all.length === 0 ? (
        <Empty action={<Button variant="outline" onClick={() => set({ adding: 'expense' })}>Add expense</Button>}>Nothing recorded yet. Your income and expenses will show here.</Empty>
      ) : (
        <ul className="-my-2 divide-y">
          {money.all.slice(0, RECENT).map((item) => {
            const { name, icon: Icon, color } = categoryOf(item.category);
            const account = money.byId.get(item.account_id);
            return (
              <li key={item.id}>
                <button type="button" onClick={() => set({ transaction: item })} className="-mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-md px-2 py-2.5 text-left hover:bg-muted">
                  <Icon aria-hidden className="size-[18px] shrink-0" style={{ color }} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{item.note || name}</span>
                    <span className="block truncate text-[13px] text-muted-foreground">
                      {formatDate(new Date(`${item.occurred_on}T12:00:00Z`), { ...preferences, timezone: 'UTC' })}, {account?.name ?? 'Deleted account'}
                    </span>
                  </span>
                  <span className={cn('font-num text-sm font-medium whitespace-nowrap', item.kind === 'income' && 'text-good')}>
                    {formatMoney(toCents(item.amount) * (item.kind === 'income' ? 1 : -1), account?.currency ?? preferences.currency, 'always')}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

function CapturePanel() {
  return <Panel title="Quick capture"><CaptureForm /></Panel>;
}

function InboxPanel() {
  const captures = useCaptures('inbox');
  if (!captures) return null;
  return (
    <Panel title="Recent captures" to={captures.length > RECENT ? '/inbox' : undefined} link={`See all ${captures.length}`}>
      {captures.length === 0 ? (
        <Empty>Your inbox is empty. Anything you capture lands here until you sort it.</Empty>
      ) : (
        <ul className="-my-3 divide-y">{captures.slice(0, RECENT).map((capture) => <CaptureItem key={capture.id} capture={capture} />)}</ul>
      )}
    </Panel>
  );
}

function SyncPanel() {
  const { icon: Icon, text, detail } = useSyncSummary();
  return (
    <Panel title="Sync status" to="/settings/sync">
      <div className="flex items-center gap-3.5">
        <span className="grid size-10 shrink-0 place-items-center rounded-md bg-muted"><Icon aria-hidden className="size-[18px]" /></span>
        <div>
          <p className="font-medium">{text}</p>
          <p className="text-sm text-muted-foreground">{detail}</p>
        </div>
      </div>
    </Panel>
  );
}
