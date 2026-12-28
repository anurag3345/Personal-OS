import { isRunning, projectStatuses, type Project } from '@/shared';
import { CalendarDays, CircleCheck, Flag, Plus, Search, Tags } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { CategoryFilter, CategoryManager } from '@/components/category-parts';
import { ProgressBar } from '@/components/goal-parts';
import { Card, Empty, Page } from '@/components/page';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/fields';
import { Segmented } from '@/components/ui/segmented';
import { dueText, projectIconLook, projectStatusNames } from '@/lib/plans-view';
import { cn } from '@/lib/utils';
import { useProjects, type ProjectWithStatus } from '@/records';
import { useUi } from '@/ui-state';
import { useToday } from '@/workspace';
import { PriorityChip } from './tasks';

const shelves = {
  current: { name: 'Current', holds: isRunning, empty: 'No projects are running.' },
  completed: { name: 'Completed', holds: (p: Project) => p.status === 'completed', empty: 'Nothing completed yet. Open a project and set its status to Completed when it is finished.' },
  archived: { name: 'Archived', holds: (p: Project) => p.status === 'archived', empty: 'Nothing archived.' },
};
type Shelf = keyof typeof shelves;
/** What is being worked on comes before plans, and paused projects go last. */
const rank = (p: Project) => ['active', 'planning', 'on_hold'].indexOf(p.status);

export function ProjectsPage() {
  const { set } = useUi();
  const today = useToday();
  const data = useProjects();
  const [shelf, setShelf] = useState<Shelf>('current');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  if (!data) return null;
  const { projects } = data;
  // Each category in use once, in order of name. The ones without a record share Other.
  const options = [...new Map(projects.map((p) => [p.look.name, { id: p.look.name, name: p.look.name, color: p.look.color }])).values()].sort((a, b) => a.name.localeCompare(b.name));
  const chosen = options.some((o) => o.id === category) ? category : 'all';
  const words = query.trim().toLowerCase();
  const inShelf = projects.filter(shelves[shelf].holds);
  const shown = inShelf
    .filter((p) => chosen === 'all' || p.look.name === chosen)
    .filter((p) => !words || [p.name, p.description, p.look.name].some((text) => text.toLowerCase().includes(words)))
    .sort((a, b) => rank(a) - rank(b) || (a.due_on ?? '9999').localeCompare(b.due_on ?? '9999') || a.name.localeCompare(b.name));
  const create = <Button onClick={() => set({ project: 'new' })}><Plus /> New project</Button>;

  if (projects.length === 0) {
    return (
      <Page wide title="Projects">
        <Card className="grid justify-items-start gap-4 tone-sky sm:p-8">
          <h2 className="text-2xl">Start your first project</h2>
          <p className="max-w-prose text-muted-foreground">Give it a name, and a deadline if it has one. Then add its tasks, milestones, notes and expenses, and see how far along it is.</p>
          {create}
        </Card>
      </Page>
    );
  }
  return (
    <Page wide title="Projects" actions={<Button variant="outline" onClick={() => set({ project: 'new' })}><Plus /> New project</Button>}>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <Segmented label="Show" value={shelf} onChange={setShelf} options={Object.entries(shelves).map(([value, { name }]) => ({ value: value as Shelf, label: name }))} />
        <div className="relative min-w-48 flex-1 sm:max-w-80">
          <Search aria-hidden className="absolute top-3.5 left-3.5 size-4 text-muted-foreground" />
          <Input type="search" aria-label="Search projects" placeholder="Search projects" className="bg-card pl-10" value={query} onChange={(event) => setQuery(event.target.value)} />
        </div>
      </div>
      <div role="group" aria-label="Category" className="mb-5 flex flex-wrap items-center gap-2">
        {options.length > 1 && <CategoryFilter options={options} value={chosen} onChange={setCategory} />}
        <Dialog>
          <DialogTrigger asChild><Button variant="ghost" size="sm" className="text-muted-foreground"><Tags /> Edit categories</Button></DialogTrigger>
          <DialogContent title="Your categories" description="These come on top of the built-in ones. Projects of a category you delete move to Other.">
            <CategoryManager />
          </DialogContent>
        </Dialog>
      </div>
      {shown.length === 0
        ? <Card><Empty action={shelf === 'current' && !words ? create : undefined}>{inShelf.length > 0 ? 'No projects match.' : shelves[shelf].empty}</Empty></Card>
        : <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{shown.map((project) => <li key={project.id} className="grid min-w-0"><ProjectCard project={project} today={today} /></li>)}</ul>}
    </Page>
  );
}

export function ProjectIcon({ project, className }: { project: Project; className?: string }) {
  const Icon = projectIconLook[project.icon]?.icon ?? projectIconLook.folder.icon;
  return <span aria-hidden className={cn('grid size-11 shrink-0 place-items-center rounded-md bg-muted', className)}><Icon className="size-5" /></span>;
}

function ProjectCard({ project, today }: { project: ProjectWithStatus; today: string }) {
  const { name, color, tone } = project.look;
  const running = isRunning(project);
  const late = running && project.due_on !== null && project.due_on < today;
  return (
    <article className={cn('relative flex min-w-0 flex-col gap-4 rounded-xl bg-card p-5', tone)}>
      <div className="flex items-start gap-3.5">
        <ProjectIcon project={project} />
        <div className="min-w-0 flex-1">
          <p className="text-sm text-muted-foreground">{name}{project.status !== 'active' && `, ${projectStatusNames[project.status].toLowerCase()}`}</p>
          <h2 className="text-xl break-words"><Link to={`/projects/${project.id}`} className="after:absolute after:inset-0 after:rounded-xl">{project.name}</Link></h2>
        </div>
      </div>
      {project.description && <p className="line-clamp-2 text-sm text-muted-foreground">{project.description}</p>}
      <div className="mt-auto grid gap-2">
        <div className="flex items-center gap-4 text-[13px] text-muted-foreground [&_svg]:size-4">
          {project.tasks.all > 0 && <span className="inline-flex items-center gap-1.5"><CircleCheck aria-hidden />{project.tasks.done} of {project.tasks.all} tasks</span>}
          {project.milestones.all > 0 && <span className="inline-flex items-center gap-1.5"><Flag aria-hidden />{project.milestones.done} of {project.milestones.all}<span className="sr-only"> milestones</span></span>}
          <span className="ml-auto text-sm font-medium text-foreground">{project.progress}%</span>
        </div>
        <ProgressBar title={project.name} value={project.progress} color={color} />
      </div>
      <div className="flex items-center justify-between gap-3">
        <span className={cn('inline-flex items-center gap-1.5 text-sm text-muted-foreground', late && 'font-medium text-bad')}>
          <CalendarDays aria-hidden className="size-4" />{running ? (project.due_on ? dueText(project.due_on, today) : 'No deadline') : projectStatusNames[project.status]}
        </span>
        <PriorityChip priority={project.priority} />
      </div>
    </article>
  );
}

export const statusOptions = projectStatuses.map((s) => <option key={s} value={s}>{projectStatusNames[s]}</option>);
