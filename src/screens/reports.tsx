import { addDays, daysBetween, formatMoney, habitRate, isFlexible, isRunning, moneyReport, split, taskReport, unitsFor, type Span, type Unit } from '@/shared';
import { useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Bars } from '@/components/charts';
import { ProgressBar } from '@/components/goal-parts';
import { scheduleText, streakText } from '@/components/habit-parts';
import { Card, Empty, Page, Panel } from '@/components/page';
import { Input, Select } from '@/components/ui/fields';
import { Segmented } from '@/components/ui/segmented';
import { categoryOf, monthName } from '@/lib/money-view';
import { dueText, goalCategoryLook, priorityNames, projectStatusNames } from '@/lib/plans-view';
import { plural } from '@/lib/utils';
import { useHabits, useProjects, useTasks, type HabitWithStatus } from '@/records';
import { useMoney, useToday, useWorkspace } from '@/workspace';

type View = 'tasks' | 'habits' | 'projects' | 'money';
const views: { value: View; label: string }[] = [{ value: 'tasks', label: 'Tasks' }, { value: 'habits', label: 'Habits' }, { value: 'projects', label: 'Projects' }, { value: 'money', label: 'Money' }];
const lengths = { 7: 'Last 7 days', 30: 'Last 30 days', 90: 'Last 90 days', 365: 'Last 12 months' };
const unitNames: Record<Unit, string> = { day: 'By day', week: 'By week', month: 'By month' };
/** Longer periods would be too many bars to read. */
const MOST_DAYS = 366 * 3;

const show = (day: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...options }).format(new Date(day));
const date = (day: string) => show(day, { day: 'numeric', month: 'short', year: 'numeric' });
const percent = (part: number, all: number) => (all > 0 ? `${Math.round((part / all) * 100)}%` : 'None yet');

interface Part extends Span {
  short: string;
  long: string;
}
const label = (span: Span, unit: Unit): Part => ({
  ...span,
  short: unit === 'month' ? monthName(span.from.slice(0, 7), 'short') : show(span.from, { day: 'numeric', month: 'short' }),
  long: unit === 'month' ? monthName(span.from.slice(0, 7)) : span.from === span.to ? show(span.from, { weekday: 'short', day: 'numeric', month: 'long' }) : `${show(span.from, { day: 'numeric', month: 'short' })} to ${show(span.to, { day: 'numeric', month: 'short' })}`,
});

export function ReportsPage() {
  const today = useToday();
  const { preferences: { week_start } } = useWorkspace();
  const [params, setParams] = useSearchParams();
  const view = views.find((v) => v.value === params.get('view'))?.value ?? 'tasks';
  const [length, setLength] = useState<keyof typeof lengths | 0>(30);
  const [custom, setCustom] = useState<Span>({ from: addDays(today, -29), to: today });
  const [wanted, setWanted] = useState<Unit | null>(null);
  const period = length ? { from: addDays(today, 1 - length), to: today } : custom;
  const wrong = period.from > period.to ? 'The start is after the end.' : daysBetween(period.from, period.to) >= MOST_DAYS ? 'Choose at most three years.' : '';
  const units = unitsFor(period);
  const unit = wanted && units.includes(wanted) ? wanted : units[0]!;
  const parts = wrong ? [] : split(period, unit, week_start).map((span) => label(span, unit));
  const props = { period, parts, today };
  return (
    <Page wide title="Reports">
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <Segmented<View> label="Report" value={view} onChange={(next) => setParams(next === 'tasks' ? {} : { view: next }, { replace: true })} options={views} />
        <Select aria-label="Period" className="w-auto bg-card" value={length} onChange={(event) => {
          setCustom(period);
          setLength(Number(event.target.value) as typeof length);
        }}>
          {Object.entries(lengths).map(([days, name]) => <option key={days} value={days}>{name}</option>)}
          <option value={0}>Choose dates</option>
        </Select>
        {length === 0 && (
          <div className="flex items-center gap-2">
            <Input type="date" aria-label="From" className="w-auto bg-card" max={today} value={custom.from} onChange={(event) => event.target.value && setCustom({ ...custom, from: event.target.value })} />
            <span className="text-muted-foreground">to</span>
            <Input type="date" aria-label="To" className="w-auto bg-card" max={today} value={custom.to} onChange={(event) => event.target.value && setCustom({ ...custom, to: event.target.value })} />
          </div>
        )}
        {!wrong && units.length > 1 && view !== 'projects' && (
          <Select aria-label="Show by" className="w-auto bg-card" value={unit} onChange={(event) => setWanted(event.target.value as Unit)}>
            {(['day', 'week', 'month'] as const).filter((u) => units.includes(u)).map((u) => <option key={u} value={u}>{unitNames[u]}</option>)}
          </Select>
        )}
      </div>
      {wrong ? <Card><p role="alert">{wrong}</p></Card> : (
        <>
          <p className="mb-4 text-sm text-muted-foreground">{date(period.from)} to {date(period.to)}</p>
          {view === 'tasks' && <Tasks {...props} />}
          {view === 'habits' && <Habits {...props} />}
          {view === 'projects' && <Projects {...props} />}
          {view === 'money' && <MoneyView {...props} />}
        </>
      )}
    </Page>
  );
}

interface ReportProps {
  period: Span;
  parts: Part[];
  today: string;
}

function Figures({ items }: { items: { label: string; value: string; note?: string }[] }) {
  return (
    <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {items.map(({ label: name, value, note }) => (
        <div key={name} className="rounded-lg bg-card p-5">
          <dt className="text-sm text-muted-foreground">{name}</dt>
          <dd className="mt-1 text-2xl font-medium break-words">{value}</dd>
          {note && <dd className="mt-0.5 text-[13px] text-muted-foreground">{note}</dd>}
        </div>
      ))}
    </dl>
  );
}

const Two = ({ children }: { children: ReactNode }) => <div className="grid items-start gap-5 xl:grid-cols-2">{children}</div>;
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

function Tasks({ period, parts, today }: ReportProps) {
  const { preferences: { timezone } } = useWorkspace();
  const tasks = useTasks();
  const report = tasks && taskReport(tasks, period, parts, today, timezone);
  if (!tasks || !report) return null;
  if (tasks.length === 0) return <Card><Empty>Add a few tasks first. Then you can see here how many you finish and how many run late.</Empty></Card>;
  const { due } = report;
  const rows = Object.entries(report.priorities) as [keyof typeof priorityNames, { finished: number; open: number }][];
  const most = Math.max(...rows.map(([, r]) => r.finished), 1);
  return (
    <div className="grid gap-5">
      <Figures items={[
        { label: 'Finished', value: String(sum(report.finished)), note: plural(sum(report.finished), 'task').replace(/^\d+ /, '') },
        { label: 'Completion rate', value: percent(due.done, due.all), note: due.all ? `${due.done} of ${due.all} that were due` : 'Nothing was due' },
        { label: 'Finished on time', value: percent(due.onTime, due.all), note: due.all ? `${due.onTime} of ${due.all} that were due` : undefined },
        { label: 'Overdue at the end', value: String(report.overdue.at(-1) ?? 0) },
      ]} />
      <Two>
        <Panel title="Tasks finished"><Bars parts={parts} series={[{ name: 'Finished', color: 'var(--hue-blue)', values: report.finished }]} empty="No tasks finished in this period." /></Panel>
        <Panel title="Overdue tasks"><Bars parts={parts} series={[{ name: 'Overdue', color: 'var(--hue-orange)', values: report.overdue }]} empty="Nothing was overdue in this period." /><p className="mt-3 text-sm text-muted-foreground">Counted at the end of each step. A task you moved counts for its new date.</p></Panel>
        <Panel title="By priority">
          <ul className="grid gap-4">
            {rows.map(([priority, { finished, open }]) => (
              <li key={priority} className="grid gap-1.5">
                <p className="flex justify-between gap-3"><span>{priorityNames[priority]}</span><span className="text-sm text-muted-foreground"><span className="font-medium text-foreground">{finished} finished</span>, {open} still open</span></p>
                <Share value={finished / most} color="var(--hue-blue)" />
              </li>
            ))}
          </ul>
        </Panel>
      </Two>
    </div>
  );
}

/** A bar for a ranked list. The number is written next to it. */
const Share = ({ value, color }: { value: number; color: string }) => <div aria-hidden className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full" style={{ width: `${value * 100}%`, background: color }} /></div>;

/** Streaks of a habit done some days a week count weeks. */
const inDays = (habit: HabitWithStatus) => habit.longest * (isFlexible(habit) ? 7 : 1);

function Habits({ period, parts, today }: ReportProps) {
  const { preferences: { timezone } } = useWorkspace();
  const habits = useHabits();
  if (!habits) return null;
  if (habits.length === 0) return <Card><Empty>Start a habit in <Link to="/habits" className="underline">Habits</Link>. Then you can see here how often you keep it.</Empty></Card>;
  const rows = habits.map((habit) => {
    // Today only counts once it is done, because it is not over.
    const last = habit.doneToday ? today : addDays(today, -1);
    return { habit, ...habitRate(habit, habit.days, period.from, period.to < last ? period.to : last, timezone) };
  }).filter((r) => r.planned > 0).sort((a, b) => b.done / b.planned - a.done / a.planned);
  const times = parts.map(({ from, to }) => sum(habits.map((h) => [...h.days].filter((day) => day >= from && day <= to).length)));
  const best = rows.reduce<(typeof rows)[number] | null>((top, r) => (!top || inDays(r.habit) > inDays(top.habit) ? r : top), null);
  return (
    <div className="grid gap-5">
      <Figures items={[
        { label: 'Consistency', value: percent(sum(rows.map((r) => r.done)), sum(rows.map((r) => r.planned))), note: `${sum(rows.map((r) => r.done))} of ${sum(rows.map((r) => r.planned))} planned times` },
        { label: 'Times done', value: String(sum(times)) },
        { label: 'Habits', value: String(rows.length), note: 'in this period' },
        ...(best && best.habit.longest > 0 ? [{ label: 'Longest streak ever', value: streakText(best.habit, best.habit.longest), note: best.habit.title }] : []),
      ]} />
      <Two>
        <Panel title="How often you kept each one" to="/habits" link="Habits">
          {rows.length === 0 ? <Empty>No habits were planned in this period.</Empty> : (
            <ul className="grid gap-4">
              {rows.map(({ habit, done, planned }) => (
                <li key={habit.id} className="grid gap-1.5">
                  <p className="flex justify-between gap-3"><span className="min-w-0 break-words">{habit.title}</span><span className="shrink-0 font-medium">{percent(done, planned)}</span></p>
                  <Share value={done / planned} color={goalCategoryLook[habit.category].color} />
                  <p className="text-[13px] text-muted-foreground">{done} of {planned} times. {scheduleText(habit)}. Streak: {streakText(habit, habit.streak)}</p>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title="Habits ticked off"><Bars parts={parts} series={[{ name: 'Times done', color: 'var(--hue-green)', values: times }]} empty="No habits ticked in this period." /></Panel>
      </Two>
    </div>
  );
}

function Projects({ period, today }: ReportProps) {
  const { preferences: { timezone } } = useWorkspace();
  const data = useProjects();
  if (!data) return null;
  if (data.projects.length === 0) return <Card><Empty>Create a project in <Link to="/projects" className="underline">Projects</Link>. Then you can see here how far each one is.</Empty></Card>;
  const day = (moment: string) => new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(moment));
  const inPeriod = (moment: string | null) => moment !== null && day(moment) >= period.from && day(moment) <= period.to;
  const running = data.projects.filter(isRunning).sort((a, b) => (a.due_on ?? '9999').localeCompare(b.due_on ?? '9999'));
  const names = new Map(data.projects.map((p) => [p.id, p.name]));
  const mine = data.milestones.filter((m) => names.has(m.project_id));
  const reached = mine.filter((m) => inPeriod(m.completed_at)).sort((a, b) => b.completed_at!.localeCompare(a.completed_at!));
  const runningIds = new Set(running.map((p) => p.id));
  const late = mine.filter((m) => runningIds.has(m.project_id) && !m.completed_at && m.due_on && m.due_on < today);
  return (
    <div className="grid gap-5">
      <Figures items={[
        { label: 'Running now', value: String(running.length) },
        { label: 'Completed', value: String(data.projects.filter((p) => inPeriod(p.completed_at)).length), note: 'in this period' },
        { label: 'Milestones reached', value: String(reached.length), note: 'in this period' },
        { label: 'Late milestones', value: String(late.length), note: 'today' },
      ]} />
      <Two>
        <Panel title="Progress today" to="/projects" link="Projects">
          {running.length === 0 ? <Empty>No projects are running.</Empty> : (
            <ul className="grid gap-4">
              {running.map((project) => (
                <li key={project.id} className="grid gap-1.5">
                  <p className="flex justify-between gap-3"><Link to={`/projects/${project.id}`} className="min-w-0 break-words hover:underline">{project.name}</Link><span className="shrink-0 font-medium">{project.progress}%</span></p>
                  <ProgressBar title={project.name} value={project.progress} color={project.look.color} />
                  <p className="text-[13px] text-muted-foreground">{projectStatusNames[project.status]}. {project.due_on ? dueText(project.due_on, today) : 'No deadline'}. {project.milestones.all > 0 ? `${project.milestones.done} of ${plural(project.milestones.all, 'milestone')}` : 'No milestones'}</p>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title="Milestones reached">
          {reached.length === 0 ? <Empty>No milestones reached in this period.</Empty> : (
            <ul className="-my-2 divide-y">{reached.map((m) => <li key={m.id} className="flex justify-between gap-3 py-2.5"><span className="min-w-0"><span className="block break-words">{m.title}</span><span className="block text-[13px] text-muted-foreground">{names.get(m.project_id)}</span></span><span className="shrink-0 text-[13px] text-muted-foreground">{date(day(m.completed_at!))}</span></li>)}</ul>
          )}
        </Panel>
      </Two>
    </div>
  );
}

function MoneyView({ period, parts }: ReportProps) {
  const { preferences: { currency } } = useWorkspace();
  const money = useMoney();
  const report = money && moneyReport(money.transactions, period, parts);
  if (!money || !report) return null;
  if (money.all.length === 0) return <Card><Empty>Record income and expenses in <Link to="/finance" className="underline">Finance</Link>. Then you can see here where your money goes.</Empty></Card>;
  const { income, expense, categories } = report;
  const kept = income - expense;
  const cash = (cents: number) => formatMoney(cents, currency);
  const most = categories[0]?.total ?? 1;
  return (
    <div className="grid gap-5">
      {money.hasOtherCurrencies && <p className="text-sm text-muted-foreground">Only accounts in {currency} are counted.</p>}
      <Figures items={[
        { label: 'Income', value: cash(income) },
        { label: 'Expenses', value: cash(expense) },
        { label: kept >= 0 ? 'Left over' : 'Spent more than earned', value: cash(Math.abs(kept)) },
        { label: 'Spent a day', value: cash(Math.round(expense / (daysBetween(period.from, period.to) + 1) / 100) * 100), note: 'on average' },
      ]} />
      <Two>
        <Panel title="Income and expenses">
          <Bars parts={parts} money={cash} series={[{ name: 'Income', color: 'var(--income)', values: report.parts.map((p) => p.income) }, { name: 'Expenses', color: 'var(--expense)', values: report.parts.map((p) => p.expense) }]} empty="No income or expenses in this period." />
        </Panel>
        <Panel title="Spending by category">
          {categories.length === 0 ? <Empty>No expenses in this period.</Empty> : (
            <ul className="grid gap-4">
              {categories.map(({ category, total, share, before }) => {
                const { name, color } = categoryOf(category);
                const change = before ? Math.round(((total - before) / before) * 100) : null;
                return (
                  <li key={category} className="grid gap-1.5">
                    <p className="flex justify-between gap-3"><span className="first-letter:uppercase">{name}</span><span className="font-medium">{cash(total)}</span></p>
                    <Share value={total / most} color={color} />
                    <p className="text-[13px] text-muted-foreground">{Math.round(share * 100)}% of spending. {change === null ? 'Nothing in the period before' : change === 0 ? 'The same as the period before' : `${Math.abs(change)}% ${change > 0 ? 'more' : 'less'} than the period before`}</p>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>
      </Two>
    </div>
  );
}
