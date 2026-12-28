import { formatMoment, formatMoney, isOpen, isRunning, milestoneSchema, toCents, type Milestone, type Project, type Transaction } from '@/shared';
import { Check, Flag, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { toast } from 'sonner';
import { EntryRow } from '@/components/entry';
import { ProgressBar } from '@/components/goal-parts';
import { Card, Empty, Page } from '@/components/page';
import { TransactionList } from '@/components/transaction-list';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/fields';
import { save } from '@/data';
import { dayName, dueText } from '@/lib/plans-view';
import { cn, messageOf, plural } from '@/lib/utils';
import { addNote, addTask, changeProject, useEntries, useGoals, useNotes, useProjects, useTasks, type ProjectWithStatus } from '@/records';
import { useUi } from '@/ui-state';
import { useMoney, useToday, useWorkspace, type Money } from '@/workspace';
import { ProjectIcon, statusOptions } from './projects';
import { PriorityChip, TaskRow } from './tasks';

export function ProjectPage() {
  const { id } = useParams();
  const data = useProjects();
  if (!data) return null;
  const project = data.projects.find((p) => p.id === id);
  if (!project) {
    return (
      <Page title="Projects">
        <Empty action={<Button asChild variant="outline"><Link to="/projects">All projects</Link></Button>}>This project is not on this device. It may be deleted, or still has to sync from another one.</Empty>
      </Page>
    );
  }
  return <ProjectView key={project.id} project={project} milestones={data.milestones.filter((m) => m.project_id === project.id)} />;
}

const failed = (error: unknown) => void toast.error(messageOf(error));

function ProjectView({ project, milestones }: { project: ProjectWithStatus; milestones: Milestone[] }) {
  const { db } = useWorkspace();
  const { set } = useUi();
  const today = useToday();
  const { name, color, tone } = project.look;
  const late = isRunning(project) && project.due_on !== null && project.due_on < today;
  return (
    <Page
      wide
      title={project.name}
      subtitle={`${name} project`}
      actions={<Button variant="outline" onClick={() => set({ project })}><Pencil /> Edit project</Button>}
    >
      <Button asChild variant="ghost" size="sm" className="mb-3 -ml-3 text-muted-foreground"><Link to="/projects">← All projects</Link></Button>
      <Card aria-label="Summary" className={cn('mb-5 grid gap-5', tone)}>
        <div className="flex flex-wrap items-center gap-4">
          <ProjectIcon project={project} />
          <div className="min-w-48 flex-1">
            <p className={cn('font-medium', late && 'text-bad')}>{project.due_on ? dueText(project.due_on, today) : 'No deadline'}</p>
            <p className="text-sm text-muted-foreground">{plural(project.tasks.all - project.tasks.done, 'task')} left{project.milestones.all > 0 && `, ${plural(project.milestones.all - project.milestones.done, 'milestone')} to reach`}</p>
          </div>
          <PriorityChip priority={project.priority} />
          <Select aria-label="Status" className="w-auto" value={project.status} onChange={(event) => void changeProject(db, project, { status: event.target.value as Project['status'] }).catch(failed)}>{statusOptions}</Select>
        </div>
        {project.description && <p className="max-w-prose whitespace-pre-line">{project.description}</p>}
        <div className="grid gap-2">
          <p className="flex justify-between text-sm"><span className="text-muted-foreground">Progress</span><span className="font-medium">{project.progress}%</span></p>
          <ProgressBar title={project.name} value={project.progress} color={color} />
        </div>
      </Card>
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="grid min-w-0 gap-5">
          <Tasks project={project} />
          <Expenses project={project} />
          <History project={project} milestones={milestones} />
        </div>
        <div className="grid min-w-0 gap-5">
          <Milestones project={project} milestones={milestones} />
          <ProjectNotes project={project} />
          <Goals project={project} />
          <Events project={project} />
        </div>
      </div>
    </Page>
  );
}

function Section({ title, count, action, children }: { title: string; count?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <Card aria-label={title} className="grid min-w-0 gap-4">
      <div className="flex min-h-9 items-center justify-between gap-3">
        <h2>{title}{count && <span className="ml-2 text-sm font-normal text-muted-foreground">{count}</span>}</h2>
        {action}
      </div>
      {children}
    </Card>
  );
}

/** One line to add something without leaving the page. */
function QuickAdd({ label, placeholder, add, children }: { label: string; placeholder: string; add: (title: string) => Promise<unknown>; children?: ReactNode }) {
  const [title, setTitle] = useState('');
  return (
    <form className="flex flex-wrap gap-2" onSubmit={(event) => {
      event.preventDefault();
      if (title.trim()) add(title.trim()).then(() => setTitle(''), failed);
    }}>
      <Input aria-label={label} autoComplete="off" placeholder={placeholder} maxLength={200} className={cn('min-w-40 flex-1', children && 'basis-full')} value={title} onChange={(event) => setTitle(event.target.value)} />
      {children}
      <Button type="submit" variant="outline" aria-label={`Add ${label.toLowerCase().replace('new ', '')}`} disabled={!title.trim()}>Add</Button>
    </form>
  );
}

const DONE_SHOWN = 5;

function Tasks({ project }: { project: ProjectWithStatus }) {
  const { db } = useWorkspace();
  const { set } = useUi();
  const tasks = useTasks()?.filter((t) => t.project_id === project.id) ?? [];
  const open = tasks.filter(isOpen).sort((a, b) => (a.due_on ?? '9999').localeCompare(b.due_on ?? '9999') || a.position - b.position);
  return (
    <Section title="Tasks" count={project.tasks.all ? `${project.tasks.done} of ${project.tasks.all} done` : undefined} action={<Button variant="ghost" size="sm" onClick={() => set({ adding: 'task', addingProject: project.id })}><Plus /> With details</Button>}>
      {open.length > 0
        ? <ul className="-my-2 divide-y">{open.map((task) => <TaskRow key={task.id} task={task} inProject />)}</ul>
        : <p className="text-muted-foreground">{tasks.length > 0 ? 'Every task is done.' : 'What has to happen? Add the first task.'}</p>}
      <QuickAdd label="New task" placeholder="Add a task" add={(title) => addTask(db, { title, project_id: project.id })} />
    </Section>
  );
}

function Milestones({ project, milestones }: { project: Project; milestones: Milestone[] }) {
  const { db, preferences } = useWorkspace();
  const today = useToday();
  const [due, setDue] = useState('');
  const sorted = [...milestones].sort((a, b) => (a.due_on ?? '9999').localeCompare(b.due_on ?? '9999') || a.created_at.localeCompare(b.created_at));
  const date = (day: string) => dayName(day, today, preferences);
  const line = 'relative flex min-w-0 items-start gap-3 pb-4 last:pb-0 before:absolute before:top-6 before:bottom-0 before:left-[11px] before:w-0.5 before:bg-border last:before:hidden';
  const dot = 'relative mt-0.5 grid size-6 shrink-0 place-items-center rounded-full';
  const remove = (m: Milestone) => save(db, 'project_milestones', m.id, { deleted_at: new Date().toISOString() })
    .then(() => toast.success('Milestone deleted', { action: { label: 'Undo', onClick: () => void save(db, 'project_milestones', m.id, { deleted_at: null }) } }), failed);
  return (
    <Section title="Timeline">
      <ol>
        {project.start_on && <li className={line}><span aria-hidden className={cn(dot, 'bg-muted')}><span className="size-2 rounded-full bg-foreground" /></span><p>Start<span className="block text-[13px] text-muted-foreground">{date(project.start_on)}</span></p></li>}
        {sorted.map((m) => {
          const finished = m.completed_at !== null;
          return (
            <li key={m.id} className={line}>
              <button
                type="button"
                aria-label={finished ? `Reopen ${m.title}` : `Reach ${m.title}`}
                title={finished ? 'Reopen' : 'Mark as reached'}
                onClick={() => void save(db, 'project_milestones', m.id, { completed_at: finished ? null : new Date().toISOString() }).catch(failed)}
                className={cn(dot, 'border-2 border-muted-foreground/60 bg-card hover:border-foreground', finished && 'border-good bg-good text-background')}
              >
                <Check aria-hidden className={cn('size-3.5', !finished && 'opacity-0')} />
              </button>
              <p className="min-w-0 flex-1 break-words">
                <span className={cn(finished && 'text-muted-foreground line-through')}>{m.title}</span>
                {m.due_on && <span className={cn('block text-[13px] text-muted-foreground', !finished && m.due_on < today && 'font-medium text-bad')}>{!finished && m.due_on < today && 'Overdue, '}{date(m.due_on)}</span>}
              </p>
              <Button variant="ghost" size="icon" aria-label={`Delete ${m.title}`} title="Delete" className="-my-1" onClick={() => void remove(m)}><Trash2 /></Button>
            </li>
          );
        })}
        {project.due_on && <li className={line}><span aria-hidden className={cn(dot, 'bg-foreground text-background')}><Flag className="size-3" /></span><p>Deadline<span className="block text-[13px] text-muted-foreground">{date(project.due_on)}</span></p></li>}
      </ol>
      {milestones.length === 0 && <p className="text-muted-foreground">Milestones are the big steps, such as “Permits ready”.</p>}
      <QuickAdd label="New milestone" placeholder="Add a milestone" add={async (title) => {
        const checked = milestoneSchema.pick({ title: true }).parse({ title });
        await save(db, 'project_milestones', crypto.randomUUID(), { ...checked, project_id: project.id, due_on: due || null, completed_at: null, deleted_at: null });
        setDue('');
      }}>
        <Input type="date" aria-label="Milestone date" className="w-auto flex-1" value={due} onChange={(event) => setDue(event.target.value)} />
      </QuickAdd>
    </Section>
  );
}

function ProjectNotes({ project }: { project: Project }) {
  const { db, preferences } = useWorkspace();
  const navigate = useNavigate();
  const data = useNotes();
  if (!data) return null;
  const mine = data.notes.filter((n) => n.project_id === project.id);
  const others = data.notes.filter((n) => !n.project_id);
  return (
    <Section title="Notes" action={<Button variant="ghost" size="sm" onClick={async () => void navigate(`/mind-space/${(await addNote(db, { title: 'Untitled note', project_id: project.id })).id}`)}><Plus /> New note</Button>}>
      {mine.length === 0 && <p className="text-muted-foreground">Plans, links and ideas for this project.</p>}
      {mine.length > 0 && (
        <ul className="-mx-2 -my-1">
          {mine.map((note) => (
            <li key={note.id}>
              <Link to={`/mind-space/${note.id}`} className="block rounded-md px-2 py-1.5 hover:bg-muted">
                <span className="block truncate">{note.title}</span>
                <span className="block text-[13px] text-muted-foreground">Edited {formatMoment(new Date(note.updated_at), preferences)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {others.length > 0 && (
        <Select aria-label="Add a note you already have" value="" onChange={(event) => void save(db, 'notes', event.target.value, { project_id: project.id }).catch(failed)}>
          <option value="" disabled>Add a note you already have</option>
          {others.map((n) => <option key={n.id} value={n.id}>{n.title}</option>)}
        </Select>
      )}
    </Section>
  );
}

function Expenses({ project }: { project: Project }) {
  const { set } = useUi();
  const money = useMoney();
  if (!money) return null;
  const items = money.all.filter((t) => t.project_id === project.id);
  return (
    <Section title="Money" action={<Button variant="ghost" size="sm" onClick={() => set({ adding: 'expense', addingProject: project.id })}><Plus /> Add expense</Button>}>
      {items.length === 0 ? <p className="text-muted-foreground">What it costs. Income for the project counts here too.</p> : (
        <>
          <Totals items={items} money={money} />
          <div className="[&_li>button]:bg-inset"><TransactionList items={items} money={money} /></div>
        </>
      )}
    </Section>
  );
}

/** One line per currency, because they cannot be added up. */
function Totals({ items, money }: { items: Transaction[]; money: Money }) {
  const { preferences } = useWorkspace();
  const currencies = Map.groupBy(items, (t) => money.byId.get(t.account_id)?.currency ?? preferences.currency);
  const sum = (list: Transaction[], kind: Transaction['kind']) => list.reduce((value, t) => (t.kind === kind ? value + toCents(t.amount) : value), 0);
  return [...currencies].map(([currency, list]) => {
    const earned = sum(list, 'income');
    return (
      <p key={currency}>
        <span className="text-2xl font-medium">{formatMoney(sum(list, 'expense'), currency)}</span> <span className="text-muted-foreground">spent{earned > 0 && `, ${formatMoney(earned, currency)} earned`}</span>
      </p>
    );
  });
}

function Goals({ project }: { project: Project }) {
  const { set } = useUi();
  const goals = useGoals()?.goals.filter((g) => g.project_id === project.id) ?? [];
  return (
    <Section title="Goals" action={<Button variant="ghost" size="sm" onClick={() => set({ goal: 'new', addingProject: project.id })}><Plus /> New goal</Button>}>
      {goals.length === 0 && <p className="text-muted-foreground">The bigger thing this project helps with.</p>}
      {goals.length > 0 && (
        <ul className="grid gap-3">
          {goals.map((goal) => (
            <li key={goal.id} className="grid gap-1.5">
              <button type="button" className="flex justify-between gap-3 text-left hover:underline" onClick={() => set({ goal })}><span className="truncate">{goal.title}</span><span className="text-muted-foreground">{goal.progress}%</span></button>
              <ProgressBar title={goal.title} value={goal.progress} color="var(--hue-orange)" />
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function Events({ project }: { project: Project }) {
  const { set } = useUi();
  const today = useToday();
  const year = String(Number(today.slice(0, 4)) + 1) + today.slice(4);
  const next = (useEntries(today, year) ?? []).filter((e) => e.kind === 'event' && e.item.project_id === project.id).slice(0, DONE_SHOWN);
  const { preferences } = useWorkspace();
  return (
    <Section title="Events" action={<Button variant="ghost" size="sm" onClick={() => set({ event: { day: today }, addingProject: project.id })}><Plus /> New event</Button>}>
      {next.length === 0 && <p className="text-muted-foreground">Nothing coming up.</p>}
      {next.length > 0 && <ul className="grid gap-1">{next.map((e) => <li key={e.key}><p className="text-[13px] text-muted-foreground">{dayName(e.day, today, preferences)}</p><ul><EntryRow entry={e} /></ul></li>)}</ul>}
    </Section>
  );
}

/** What is finished, newest first. */
function History({ project, milestones }: { project: Project; milestones: Milestone[] }) {
  const { preferences } = useWorkspace();
  const [all, setAll] = useState(false);
  const tasks = useTasks()?.filter((t) => t.project_id === project.id && t.status === 'done') ?? [];
  const done = [
    ...tasks.map((t) => ({ id: t.id, title: t.title, at: t.completed_at ?? t.updated_at, what: 'Task done' })),
    ...milestones.filter((m) => m.completed_at).map((m) => ({ id: m.id, title: m.title, at: m.completed_at!, what: 'Milestone reached' })),
    ...(project.completed_at ? [{ id: project.id, title: project.name, at: project.completed_at, what: 'Project completed' }] : []),
  ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  if (done.length === 0) return null;
  return (
    <Section title="Finished" count={String(done.length)}>
      <ul className="-my-2 divide-y">
        {done.slice(0, all ? undefined : DONE_SHOWN).map((item) => (
          <li key={item.id} className="flex items-baseline justify-between gap-4 py-2.5">
            <span className="min-w-0 break-words">{item.title}<span className="block text-[13px] text-muted-foreground">{item.what}</span></span>
            <span className="shrink-0 text-[13px] text-muted-foreground">{formatMoment(new Date(item.at), preferences)}</span>
          </li>
        ))}
      </ul>
      {done.length > DONE_SHOWN && !all && <Button variant="outline" size="sm" className="justify-self-start" onClick={() => setAll(true)}>Show all {done.length}</Button>}
    </Section>
  );
}
