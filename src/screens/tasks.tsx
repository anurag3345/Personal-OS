import { addDays, dueGroup, formatDuration, isOpen, positionBetween, type Task } from '@/shared';
import { CalendarDays, Check, Folder, ListChecks, Plus, Repeat, Search, Target, Timer } from 'lucide-react';
import { useState, type DragEvent, type ReactNode } from 'react';
import { toast } from 'sonner';
import { Card, Empty, Page } from '@/components/page';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/fields';
import { Segmented } from '@/components/ui/segmented';
import { dayName, priorityNames, priorityTints, repeatText, statusNames } from '@/lib/plans-view';
import { cn, messageOf } from '@/lib/utils';
import { changeTask, useFocusSessions, useGoals, useProjects, useTasks } from '@/records';
import { useUi } from '@/ui-state';
import { useToday, useWorkspace } from '@/workspace';

type When = 'any' | 'overdue' | 'today' | 'week';
const columns: { name: string; to: Task['status']; holds: Task['status'][]; empty: string }[] = [
  { name: 'To Do', to: 'todo', holds: ['inbox', 'todo'], empty: 'Tasks you have not started go here.' },
  { name: 'In Progress', to: 'doing', holds: ['doing', 'waiting'], empty: 'Drag a task here when you start on it.' },
  { name: 'Done', to: 'done', holds: ['done'], empty: 'Drag a task here when it is finished.' },
];
const DONE_SHOWN = 20;

/** Changes a task and says so if it fails. */
export function useChangeTask() {
  const { db } = useWorkspace();
  const today = useToday();
  return (task: Task, patch: Parameters<typeof changeTask>[2]) => changeTask(db, task, patch, today).catch((error) => void toast.error(messageOf(error)));
}

export function TasksPage() {
  const { set } = useUi();
  const today = useToday();
  const tasks = useTasks();
  const [view, setView] = useState<'board' | 'list'>('board');
  const [when, setWhen] = useState<When>('any');
  const [query, setQuery] = useState('');

  const words = query.trim().toLowerCase();
  const shown = tasks?.filter((t) => {
    if (words && ![t.title, t.description, ...t.tags].some((text) => text.toLowerCase().includes(words))) return false;
    if (when === 'any') return true;
    if (!t.due_on || !isOpen(t)) return false;
    if (when === 'week') return t.due_on >= today && t.due_on <= addDays(today, 6);
    return dueGroup(t, today) === when;
  });

  return (
    <Page wide title="Tasks">
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <Segmented label="View" value={view} onChange={setView} options={[{ value: 'board', label: 'Board' }, { value: 'list', label: 'List' }]} />
        <div className="relative min-w-48 flex-1 sm:max-w-80">
          <Search aria-hidden className="absolute top-3.5 left-3.5 size-4 text-muted-foreground" />
          <Input type="search" aria-label="Search tasks" placeholder="Search tasks" className="bg-card pl-10" value={query} onChange={(event) => setQuery(event.target.value)} />
        </div>
        <Select aria-label="Due" className="w-auto bg-card" value={when} onChange={(event) => setWhen(event.target.value as When)}>
          <option value="any">Any due date</option>
          <option value="overdue">Overdue</option>
          <option value="today">Due today</option>
          <option value="week">Next 7 days</option>
        </Select>
      </div>
      {shown && view === 'board' && <Board tasks={shown} />}
      {shown && view === 'list' && (tasks!.length > 0 ? <TaskList tasks={shown} today={today} /> : (
        <Card><Empty action={<Button onClick={() => set({ adding: 'task' })}><Plus /> Add task</Button>}>No tasks yet. Add one here, or press T on any screen.</Empty></Card>
      ))}
    </Page>
  );
}

function Board({ tasks }: { tasks: Task[] }) {
  const change = useChangeTask();
  const { set } = useUi();
  const [dragged, setDragged] = useState<Task | null>(null);
  const [over, setOver] = useState<string | null>(null);

  return (
    <div className="scroll-row -mx-4 items-start gap-4 px-4 pb-2 sm:-mx-6 sm:px-6 lg:mx-0 lg:grid lg:grid-cols-3 lg:overflow-visible lg:px-0">
      {columns.map((column) => {
        const all = tasks.filter((t) => column.holds.includes(t.status)).sort((a, b) =>
          column.to === 'done' ? (b.completed_at ?? '').localeCompare(a.completed_at ?? '') : a.position - b.position);
        const list = column.to === 'done' ? all.slice(0, DONE_SHOWN) : all;

        const drop = (event: DragEvent, before?: Task) => {
          event.preventDefault();
          event.stopPropagation();
          setOver(null);
          setDragged(null);
          if (!dragged || dragged.id === before?.id) return;
          const others = list.filter((t) => t.id !== dragged.id);
          const index = before ? others.findIndex((t) => t.id === before.id) : others.length;
          void change(dragged, {
            position: positionBetween(others[index - 1]?.position, others[index]?.position),
            ...(!column.holds.includes(dragged.status) && { status: column.to }),
          });
        };

        return (
          <section
            key={column.name}
            aria-label={column.name}
            onDragOver={(event) => {
              event.preventDefault();
              setOver(column.name);
            }}
            onDrop={drop}
            className={cn('w-[82vw] max-w-sm shrink-0 snap-center rounded-xl border-2 border-transparent bg-card p-4 transition-colors lg:w-auto lg:max-w-none', dragged && over === column.name && 'border-accent-ink')}
          >
            <h2 className="mb-4 flex items-center justify-between text-lg">
              {column.name}
              <span className="font-num text-sm font-normal text-muted-foreground">{all.length}</span>
            </h2>
            <ul className="grid gap-3">
              {list.map((task) => (
                <li
                  key={task.id}
                  draggable
                  onDragStart={(event) => {
                    event.dataTransfer.effectAllowed = 'move';
                    event.dataTransfer.setData('text/plain', task.title);
                    setDragged(task);
                  }}
                  onDragEnd={() => {
                    setDragged(null);
                    setOver(null);
                  }}
                  onDrop={(event) => drop(event, task)}
                  className={cn('cursor-grab', dragged?.id === task.id && 'opacity-40')}
                >
                  <TaskCard task={task} />
                </li>
              ))}
            </ul>
            {all.length > list.length && <p className="mt-3 text-sm text-muted-foreground">The newest {DONE_SHOWN} are here. List has all of them.</p>}
            {all.length === 0 && <p className="py-4 text-sm text-muted-foreground">{column.empty}</p>}
            <Button variant="ghost" className="mt-3 w-full text-muted-foreground" aria-label={`Add task to ${column.name}`} onClick={() => set({ adding: 'task', addingTo: column.to })}><Plus /> Add task</Button>
          </section>
        );
      })}
    </div>
  );
}

function TaskCard({ task }: { task: Task }) {
  const { set } = useUi();
  const change = useChangeTask();
  const finished = task.status === 'done';
  return (
    <article className={cn('relative rounded-lg p-4', priorityTints[task.priority])}>
      <div className="flex items-start gap-3">
        <h3 className="min-w-0 flex-1 font-medium break-words">
          {/* The whole card opens the task. */}
          <button type="button" className={cn('text-left after:absolute after:inset-0 after:rounded-lg', finished && 'line-through opacity-70')} onClick={() => set({ task })}>{task.title}</button>
        </h3>
        <CheckButton task={task} className="relative" />
      </div>
      <TaskFacts task={task} />
      <div className="relative mt-3 flex items-center justify-between gap-2">
        <PriorityChip priority={task.priority} />
        <select aria-label={`Status of ${task.title}`} className="max-w-32 rounded-md bg-transparent py-1 text-right text-[13px] text-muted-foreground hover:text-foreground" value={task.status} onChange={(event) => void change(task, { status: event.target.value as Task['status'] })}>
          {Object.entries(statusNames).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
      </div>
    </article>
  );
}

export function CheckButton({ task, className }: { task: Task; className?: string }) {
  const change = useChangeTask();
  const finished = task.status === 'done';
  return (
    <button
      type="button"
      aria-label={finished ? `Reopen ${task.title}` : `Complete ${task.title}`}
      title={finished ? 'Reopen' : 'Complete'}
      onClick={() => void change(task, { status: finished ? 'todo' : 'done' })}
      className={cn('grid size-6 shrink-0 place-items-center rounded-full border-2 border-muted-foreground/60 hover:border-foreground', finished && 'border-good bg-good text-background', className)}
    >
      <Check aria-hidden className={cn('size-3.5', !finished && 'opacity-0')} />
    </button>
  );
}

const chipColors: Record<Task['priority'], string> = { low: 'var(--hue-blue)', medium: 'var(--hue-green)', high: 'var(--hue-yellow)', urgent: 'var(--bad)' };

export function PriorityChip({ priority }: { priority: Task['priority'] }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-background/60 px-2.5 py-0.5 text-[13px] font-medium">
      <span aria-hidden className="size-2 rounded-full" style={{ background: chipColors[priority] }} />{priorityNames[priority]}
    </span>
  );
}

export function TaskFacts({ task, inProject }: { task: Task; inProject?: boolean }) {
  const { preferences } = useWorkspace();
  const today = useToday();
  const goal = useGoals()?.goals.find((g) => g.id === task.goal_id);
  const project = useProjects()?.projects.find((p) => p.id === task.project_id && !inProject);
  const late = isOpen(task) && task.due_on !== null && task.due_on < today;
  const steps = task.subtasks.length;
  const focused = useFocusSessions()?.filter((s) => s.task_id === task.id).reduce((sum, s) => sum + s.seconds, 0) ?? 0;
  if (!focused && !task.due_on && !steps && !task.repeats && !goal && !project && task.tags.length === 0) return null;
  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-x-3.5 gap-y-1 text-[13px] text-muted-foreground">
      {task.due_on && <Fact icon={<CalendarDays />} className={late ? 'font-medium text-bad' : ''}>{late && 'Overdue, '}{dayName(task.due_on, today, preferences)}</Fact>}
      {task.repeats && <Fact icon={<Repeat />}>{repeatText(task.repeats)}</Fact>}
      {steps > 0 && <Fact icon={<ListChecks />}>{task.subtasks.filter((s) => s.done).length} of {steps}</Fact>}
      {focused > 0 && <Fact icon={<Timer />}>{formatDuration(focused)}</Fact>}
      {project && <Fact icon={<Folder />}>{project.name}</Fact>}
      {goal && <Fact icon={<Target />}>{goal.title}</Fact>}
      {task.tags.map((tag) => <span key={tag}>#{tag}</span>)}
    </div>
  );
}

function Fact({ icon, className, children }: { icon: ReactNode; className?: string; children: ReactNode }) {
  return <span className={cn('inline-flex items-center gap-1.5 [&_svg]:size-3.5 [&_svg]:shrink-0', className)}>{icon}<span>{children}</span></span>;
}

const groupNames = { overdue: 'Overdue', today: 'Today', upcoming: 'Upcoming', someday: 'No due date' };

function TaskList({ tasks, today }: { tasks: Task[]; today: string }) {
  const [limit, setLimit] = useState(50);
  const open = tasks.filter(isOpen).sort((a, b) => (a.due_on ?? '9999').localeCompare(b.due_on ?? '9999') || a.position - b.position);
  const closed = tasks.filter((t) => !isOpen(t)).sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  const groups = Object.entries(groupNames).map(([id, name]) => ({ id, name, list: open.filter((t) => dueGroup(t, today) === id) }));
  if (tasks.length === 0) return <Empty>No tasks match.</Empty>;
  return (
    <div className="grid max-w-4xl gap-6">
      {groups.filter((g) => g.list.length > 0).map((g) => (
        <section key={g.id} aria-label={g.name}>
          <h2 className={cn('mb-2 px-1', g.id === 'overdue' && 'text-bad')}>{g.name}</h2>
          <ul className="divide-y rounded-lg bg-card px-4">{g.list.map((task) => <TaskRow key={task.id} task={task} />)}</ul>
        </section>
      ))}
      {closed.length > 0 && (
        <section aria-label="Completed and cancelled">
          <h2 className="mb-2 px-1 text-muted-foreground">Completed and cancelled</h2>
          <ul className="divide-y rounded-lg bg-card px-4">{closed.slice(0, limit).map((task) => <TaskRow key={task.id} task={task} />)}</ul>
          {closed.length > limit && <Button variant="outline" className="mt-3" onClick={() => setLimit(limit + 50)}>Show more</Button>}
        </section>
      )}
    </div>
  );
}

/** On a project's own page its name would only repeat. */
export function TaskRow({ task, inProject }: { task: Task; inProject?: boolean }) {
  const { set } = useUi();
  const today = useToday();
  const change = useChangeTask();
  const late = isOpen(task) && task.due_on !== null && task.due_on < today;
  return (
    <li className="flex items-start gap-3.5 py-3">
      <CheckButton task={task} className="mt-px" />
      <div className="min-w-0 flex-1">
        <button type="button" className={cn('max-w-full text-left break-words hover:underline', !isOpen(task) && 'text-muted-foreground line-through')} onClick={() => set({ task })}>{task.title}</button>
        <TaskFacts task={task} inProject={inProject} />
        {late && (
          <div className="mt-2 flex gap-2">
            <Button variant="outline" size="sm" onClick={() => void change(task, { due_on: today })}>Move to today</Button>
            <Button variant="outline" size="sm" onClick={() => void change(task, { due_on: addDays(today, 1) })}>Tomorrow</Button>
          </div>
        )}
      </div>
      <PriorityChip priority={task.priority} />
    </li>
  );
}
