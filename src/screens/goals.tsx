import { goalCategories, overallStreak, type Goal, type Momentum } from '@/shared';
import { CalendarDays, Check, CircleCheck, Flame, LayoutGrid, List, Minus, Plus, Search, TrendingDown, TrendingUp, type LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { ProgressBar, ProgressRing } from '@/components/goal-parts';
import { Card, Empty, Page } from '@/components/page';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/fields';
import { Segmented } from '@/components/ui/segmented';
import { dueText, goalCategoryLook, momentumNames } from '@/lib/plans-view';
import { cn, plural } from '@/lib/utils';
import { useGoals, useTasks, type GoalWithStatus } from '@/records';
import { useUi } from '@/ui-state';
import { useToday, useWorkspace } from '@/workspace';
import { PriorityChip } from './tasks';

type Sort = 'deadline' | 'progress' | 'priority' | 'newest';
const rank = { high: 0, medium: 1, low: 2 };
const sorters: Record<Sort, { name: string; compare: (a: GoalWithStatus, b: GoalWithStatus) => number }> = {
  deadline: { name: 'Deadline', compare: (a, b) => (a.due_on ?? '9999').localeCompare(b.due_on ?? '9999') },
  progress: { name: 'Progress', compare: (a, b) => b.progress - a.progress },
  priority: { name: 'Priority', compare: (a, b) => rank[a.priority] - rank[b.priority] },
  newest: { name: 'Newest', compare: (a, b) => b.created_at.localeCompare(a.created_at) },
};

export function GoalsPage() {
  const { set } = useUi();
  const { preferences: { timezone } } = useWorkspace();
  const today = useToday();
  const data = useGoals();
  const [state, setState] = useState<'active' | 'achieved'>('active');
  const [layout, setLayout] = useState<'grid' | 'list'>('grid');
  const [sort, setSort] = useState<Sort>('deadline');
  const [category, setCategory] = useState<Goal['category'] | 'all'>('all');
  const [query, setQuery] = useState('');
  if (!data) return null;

  const { goals, checkins } = data;
  const active = goals.filter((g) => !g.achieved_at);
  const inState = state === 'active' ? active : goals.filter((g) => g.achieved_at);
  // The first four are always offered, the rest once a goal uses them.
  const categories = goalCategories.filter((c, i) => i < 4 || goals.some((g) => g.category === c));
  const shown = inState
    .filter((g) => (category === 'all' || g.category === category) && g.title.toLowerCase().includes(query.trim().toLowerCase()))
    .sort(sorters[sort].compare);
  const streak = overallStreak(checkins, today, timezone);

  return (
    <Page wide title="Goals" actions={<Button variant="outline" onClick={() => set({ goal: 'new' })}><Plus /> New goal</Button>}>
      <div className={cn('grid items-start gap-6', active.length > 0 && 'xl:grid-cols-[minmax(0,1fr)_300px]')}>
        <div className="grid min-w-0 gap-5">
          <div className="flex flex-wrap items-center gap-3">
            <Segmented label="Show" value={state} onChange={setState} options={[{ value: 'active', label: 'Active' }, { value: 'achieved', label: 'Achieved' }]} />
            <div className="relative min-w-40 flex-1 sm:max-w-72">
              <Search aria-hidden className="absolute top-3.5 left-3.5 size-4 text-muted-foreground" />
              <Input type="search" aria-label="Search goals" placeholder="Search goals" className="bg-card pl-10" value={query} onChange={(event) => setQuery(event.target.value)} />
            </div>
            <Segmented label="Layout" value={layout} onChange={setLayout} options={[{ value: 'grid', label: <LayoutGrid aria-label="Grid" className="size-4" /> }, { value: 'list', label: <List aria-label="List" className="size-4" /> }]} />
            <Select aria-label="Sort by" className="w-auto bg-card" value={sort} onChange={(event) => setSort(event.target.value as Sort)}>
              {Object.entries(sorters).map(([id, { name }]) => <option key={id} value={id}>{name}</option>)}
            </Select>
          </div>
          <div role="group" aria-label="Category" className="flex flex-wrap gap-2">
            {(['all', ...categories] as const).map((id) => (
              <button key={id} type="button" aria-pressed={category === id} onClick={() => setCategory(id)} className={cn('inline-flex items-center gap-2 rounded-full border px-4 py-1.5 text-sm font-medium', category === id ? 'border-foreground bg-foreground text-background' : 'bg-card text-muted-foreground hover:text-foreground')}>
                {id !== 'all' && <span aria-hidden className="size-2 rounded-full" style={{ background: goalCategoryLook[id].color }} />}
                {id === 'all' ? 'All' : goalCategoryLook[id].name}
              </button>
            ))}
          </div>
          {shown.length === 0 ? (
            <Card>
              {goals.length === 0
                ? <Empty action={<Button onClick={() => set({ goal: 'new' })}><Plus /> New goal</Button>}>No goals yet. Add one, then check in on the days you work on it to build a streak.</Empty>
                : <Empty>{inState.length === 0 ? (state === 'achieved' ? 'Nothing achieved yet. Open a goal and choose Mark achieved when you get there.' : 'No active goals. Everything you added is achieved.') : 'No goals match.'}</Empty>}
            </Card>
          ) : (
            <ul className={cn('grid gap-4', layout === 'grid' && 'md:grid-cols-2')}>
              {shown.map((goal) => <li key={goal.id} className="grid min-w-0"><GoalCard goal={goal} today={today} compact={layout === 'list'} /></li>)}
            </ul>
          )}
        </div>
        {active.length > 0 && (
          <Card aria-label="My goals" className="max-xl:order-first">
            <div className="flex items-center justify-between gap-3">
              <h2>My goals</h2>
              <Streak days={streak} label={`Overall streak: ${plural(streak, 'day')}`} />
            </div>
            <ul className="mt-4 grid gap-3.5 max-xl:hidden">
              {active.map((goal) => (
                <li key={goal.id} className="grid gap-1.5 text-sm">
                  <button type="button" className="flex justify-between gap-3 text-left hover:underline" onClick={() => set({ goal })}>
                    <span className="truncate">{goal.title}</span><span className="font-num text-muted-foreground">{goal.progress}%</span>
                  </button>
                  <ProgressBar title={goal.title} value={goal.progress} color={goalCategoryLook[goal.category].color} />
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>
    </Page>
  );
}

const momentumLook: Record<Momentum, { icon: LucideIcon; className: string }> = {
  accelerating: { icon: TrendingUp, className: 'text-good' },
  coasting: { icon: Minus, className: 'text-warning' },
  stalling: { icon: TrendingDown, className: 'text-bad' },
};

function GoalCard({ goal, today, compact }: { goal: GoalWithStatus; today: string; compact: boolean }) {
  const { set } = useUi();
  const tasks = useTasks()?.filter((t) => t.goal_id === goal.id && t.status !== 'cancelled') ?? [];
  const { name, color, tone } = goalCategoryLook[goal.category];
  const momentum = goal.momentum && !goal.achieved_at ? momentumLook[goal.momentum] : null;
  const late = !goal.achieved_at && goal.due_on !== null && goal.due_on < today;
  return (
    <article className={cn('relative flex min-w-0 flex-col gap-4 overflow-hidden rounded-xl bg-card p-5', tone)}>
      <div className="flex items-start gap-4">
        <div className="min-w-0 flex-1">
          <span className="text-sm text-muted-foreground">{name}</span>
          <h3 className="mt-1 text-xl leading-snug font-medium break-words">
            <button type="button" className="text-left after:absolute after:inset-0 after:rounded-xl" onClick={() => set({ goal })}>{goal.title}</button>
          </h3>
          {!compact && goal.description && <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{goal.description}</p>}
        </div>
        <ProgressRing value={goal.progress} color={color} size={compact ? 52 : 68} />
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px]">
        <PriorityChip priority={goal.priority} />
        {momentum && <span className={cn('inline-flex items-center gap-1.5 font-medium', momentum.className)}><momentum.icon aria-hidden className="size-4" />{momentumNames[goal.momentum!]}</span>}
        {goal.streak > 0 && <Streak days={goal.streak} label={`Streak: ${plural(goal.streak, 'day')}`} />}
        {tasks.length > 0 && <span className="inline-flex items-center gap-1.5 text-muted-foreground"><CircleCheck aria-hidden className="size-4" />{tasks.filter((t) => t.status === 'done').length} of {plural(tasks.length, 'task')} done</span>}
      </div>
      <div className="mt-auto flex items-center justify-between gap-3">
        <span className={cn('inline-flex items-center gap-1.5 text-sm text-muted-foreground', late && 'font-medium text-bad')}>
          <CalendarDays aria-hidden className="size-4" />{goal.achieved_at ? 'Achieved' : dueText(goal.due_on, today)}
        </span>
        {!goal.achieved_at && (
          <Button variant="outline" size="sm" className="relative" onClick={() => set({ checkin: goal })}>
            {goal.checkedToday && <Check aria-hidden className="text-good" />}{goal.checkedToday ? 'Checked in today' : 'Check in'}
          </Button>
        )}
      </div>
    </article>
  );
}

function Streak({ days, label }: { days: number; label: string }) {
  return (
    <span title={label} className={cn('inline-flex items-center gap-1 font-num text-[13px] font-medium', days === 0 && 'text-muted-foreground')}>
      <Flame aria-hidden className={cn('size-4', days > 0 && 'text-[var(--hue-orange)]')} />{days}d<span className="sr-only"> {label}</span>
    </span>
  );
}
