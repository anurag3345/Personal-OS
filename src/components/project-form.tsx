import { zodResolver } from '@hookform/resolvers/zod';
import { goalPriorities, isRunning, projectCategories, projectIcons, projectSchema, projectStatuses, type Project, type ProjectCategory } from '@/shared';
import { useId, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { save } from '@/data';
import { priorityNames, projectCategoryLook, projectIconLook, projectStatusNames } from '@/lib/plans-view';
import { changed, cn, messageOf } from '@/lib/utils';
import { addCategory, changeProject, useProjects } from '@/records';
import { useWorkspace } from '@/workspace';
import { categoryNameError, ColorChoice } from './category-parts';
import { Button } from './ui/button';
import { Field, Input, Select, Textarea } from './ui/fields';
import { Switch } from './ui/switch';

/** The choices of a project list: the ones still running, and the one already chosen. */
export function ProjectOptions({ projects, chosen }: { projects: Project[]; chosen?: string | null }) {
  return (
    <>
      <option value="">None</option>
      {projects.filter((p) => isRunning(p) || p.id === chosen).sort((a, b) => a.name.localeCompare(b.name)).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
    </>
  );
}

const projectForm = projectSchema.pick({ name: true, description: true, category: true, status: true, priority: true, icon: true, start_on: true, due_on: true });
/** The choice in the category list that opens the fields for a new one. */
const NEW = 'new';
const optional = { setValueAs: (value: unknown) => value || null };

export function ProjectForm({ existing, done }: { existing?: Project; done: () => void }) {
  const { db } = useWorkspace();
  const navigate = useNavigate();
  const iconsId = useId();
  const [progress, setProgress] = useState(existing?.progress ?? null);
  const form = useForm({
    resolver: zodResolver(projectForm),
    defaultValues: {
      name: existing?.name ?? '', description: existing?.description ?? '', category: existing?.category ?? 'personal', status: existing?.status ?? 'active',
      priority: existing?.priority ?? 'medium', icon: existing?.icon ?? 'folder', start_on: existing?.start_on ?? null, due_on: existing?.due_on ?? null,
    },
  });
  const { errors, isSubmitting } = form.formState;
  const icon = useWatch({ control: form.control, name: 'icon' });
  const category = useWatch({ control: form.control, name: 'category' });
  const own = useProjects()?.categories ?? [];
  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState<ProjectCategory['color']>('blue');
  // A deleted category is not in the list any more, so its projects show Other.
  const known = category === NEW || own.some((c) => c.id === category) || Object.hasOwn(projectCategoryLook, category);

  async function remove(project: Project) {
    await save(db, 'projects', project.id, { deleted_at: new Date().toISOString() });
    toast.success('Project deleted. Its tasks, notes and expenses are still in their own places.', { action: { label: 'Undo', onClick: () => void save(db, 'projects', project.id, { deleted_at: null }) } });
    done();
    void navigate('/projects');
  }

  return (
    <form
      noValidate
      className="grid gap-4"
      onSubmit={form.handleSubmit(async (fields) => {
        if (fields.start_on && fields.due_on && fields.due_on < fields.start_on) return form.setError('due_on', { message: 'The deadline is before the start' });
        const wrong = fields.category === NEW && categoryNameError(newName);
        if (wrong) return form.setError('category', { message: wrong });
        try {
          const values = { ...fields, progress, category: fields.category === NEW ? await addCategory(db, newName, newColor) : fields.category };
          if (existing) await changeProject(db, existing, changed(values, existing));
          const project = existing ?? (await save(db, 'projects', crypto.randomUUID(), { ...values, completed_at: values.status === 'completed' ? new Date().toISOString() : null, deleted_at: null }));
          toast.success(existing ? 'Changes saved' : 'Project created');
          done();
          if (!existing) void navigate(`/projects/${project.id}`);
        } catch (error) {
          toast.error(messageOf(error));
        }
      })}
    >
      <Field label="Project name" error={errors.name?.message}>
        {(props) => <Input autoComplete="off" autoFocus={!existing} placeholder="Such as Trip to Mustang" {...props} {...form.register('name')} />}
      </Field>
      <Field label="What it is about" error={errors.description?.message}>
        {(props) => <Textarea {...props} {...form.register('description')} />}
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Start date" error={errors.start_on?.message}>
          {(props) => <Input type="date" {...props} {...form.register('start_on', optional)} />}
        </Field>
        <Field label="Deadline" error={errors.due_on?.message}>
          {(props) => <Input type="date" {...props} {...form.register('due_on', optional)} />}
        </Field>
        <Field label="Status">
          {(props) => <Select {...props} {...form.register('status')}>{projectStatuses.map((s) => <option key={s} value={s}>{projectStatusNames[s]}</option>)}</Select>}
        </Field>
        <Field label="Priority">
          {(props) => <Select {...props} {...form.register('priority')}>{goalPriorities.map((p) => <option key={p} value={p}>{priorityNames[p]}</option>)}</Select>}
        </Field>
        <Field label="Category">
          {(props) => (
            <Select {...props} value={known ? category : 'other'} onChange={(event) => { form.clearErrors('category'); form.setValue('category', event.target.value); }}>
              {projectCategories.map((c) => <option key={c} value={c}>{projectCategoryLook[c].name}</option>)}
              {own.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              <option value={NEW}>+ New category</option>
            </Select>
          )}
        </Field>
      </div>
      {category === NEW && (
        <div className="grid gap-3 rounded-md bg-muted p-4">
          <Field label="Name of the new category" error={errors.category?.message}>
            {(props) => <Input autoComplete="off" autoFocus placeholder="Such as Client work" {...props} value={newName} onChange={(event) => { form.clearErrors('category'); setNewName(event.target.value); }} />}
          </Field>
          <ColorChoice value={newColor} onChange={setNewColor} />
        </div>
      )}
      <fieldset className="grid gap-1.5">
        <legend id={iconsId} className="mb-1.5 text-sm font-medium">Icon</legend>
        <div role="group" aria-labelledby={iconsId} className="flex flex-wrap gap-1.5">
          {projectIcons.map((id) => {
            const { name, icon: Icon } = projectIconLook[id];
            return (
              <button key={id} type="button" aria-label={name} title={name} aria-pressed={icon === id} onClick={() => form.setValue('icon', id)} className={cn('grid size-10 place-items-center rounded-md bg-muted text-muted-foreground hover:text-foreground', icon === id && 'bg-foreground text-background hover:text-background')}>
                <Icon className="size-[18px]" />
              </button>
            );
          })}
        </div>
      </fieldset>
      <div className="grid gap-2">
        <label className="flex items-center justify-between gap-3 text-sm font-medium">
          Work out progress from tasks and milestones
          <Switch checked={progress === null} onCheckedChange={(on) => setProgress(on ? null : 0)} />
        </label>
        {progress !== null && (
          <div className="flex items-center gap-4">
            <input type="range" aria-label="Progress" min={0} max={100} className="h-11 flex-1 accent-foreground" value={progress} onChange={(event) => setProgress(Number(event.target.value))} />
            <output className="w-14 text-right text-xl font-semibold">{progress}%</output>
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {existing && <Button variant="destructive" onClick={() => void remove(existing)}>Delete</Button>}
        <Button type="submit" className="ml-auto" disabled={isSubmitting}>{existing ? 'Save changes' : 'Create project'}</Button>
      </div>
    </form>
  );
}
