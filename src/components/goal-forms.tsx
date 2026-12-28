import { zodResolver } from '@hookform/resolvers/zod';
import { formatMoment, goalCategories, goalPriorities, goalSchema } from '@/shared';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { save } from '@/data';
import { goalCategoryLook, priorityNames } from '@/lib/plans-view';
import { changed, messageOf } from '@/lib/utils';
import { useGoals, useProjects, type GoalWithStatus } from '@/records';
import { useUi } from '@/ui-state';
import { useWorkspace } from '@/workspace';
import { ProjectOptions } from './project-form';
import { Button } from './ui/button';
import { Field, Input, Select, Textarea } from './ui/fields';

const goalForm = goalSchema.pick({ title: true, description: true, category: true, priority: true, due_on: true, project_id: true });

export function GoalForm({ existing, done }: { existing?: GoalWithStatus; done: () => void }) {
  const { db, preferences } = useWorkspace();
  const checkins = useGoals()?.checkins.filter((c) => c.goal_id === existing?.id).sort((a, b) => b.checked_at.localeCompare(a.checked_at)) ?? [];
  const projects = useProjects()?.projects;
  const addingProject = useUi((state) => state.addingProject);
  const form = useForm({
    resolver: zodResolver(goalForm),
    defaultValues: {
      title: existing?.title ?? '', description: existing?.description ?? '', category: existing?.category ?? 'personal',
      priority: existing?.priority ?? 'medium', due_on: existing?.due_on ?? null,
      project_id: existing ? (existing.project_id ?? null) : addingProject,
    },
  });
  const { errors, isSubmitting } = form.formState;
  // A select cannot show a choice it does not have yet.
  if (!projects) return null;

  async function mark(goal: GoalWithStatus, achieved: boolean) {
    await save(db, 'goals', goal.id, { achieved_at: achieved ? new Date().toISOString() : null });
    toast.success(achieved ? 'Goal achieved' : 'Moved back to Active');
    done();
  }
  async function remove(goal: GoalWithStatus) {
    await save(db, 'goals', goal.id, { deleted_at: new Date().toISOString() });
    toast.success('Goal deleted', { action: { label: 'Undo', onClick: () => void save(db, 'goals', goal.id, { deleted_at: null }) } });
    done();
  }

  return (
    <form
      noValidate
      className="grid gap-4"
      onSubmit={form.handleSubmit(async (values) => {
        try {
          await save(db, 'goals', existing?.id ?? crypto.randomUUID(), existing ? changed(values, existing) : { ...values, achieved_at: null, deleted_at: null });
          toast.success(existing ? 'Changes saved' : 'Goal added');
          done();
        } catch (error) {
          toast.error(messageOf(error));
        }
      })}
    >
      <Field label="Goal" error={errors.title?.message}>
        {(props) => <Input autoComplete="off" autoFocus={!existing} placeholder="Such as Run a half marathon" {...props} {...form.register('title')} />}
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Category">
          {(props) => <Select {...props} {...form.register('category')}>{goalCategories.map((c) => <option key={c} value={c}>{goalCategoryLook[c].name}</option>)}</Select>}
        </Field>
        <Field label="Priority">
          {(props) => <Select {...props} {...form.register('priority')}>{goalPriorities.map((p) => <option key={p} value={p}>{priorityNames[p]}</option>)}</Select>}
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Due date" error={errors.due_on?.message}>
          {(props) => <Input type="date" {...props} {...form.register('due_on', { setValueAs: (value: unknown) => value || null })} />}
        </Field>
        <Field label="Project">
          {(props) => <Select {...props} {...form.register('project_id', { setValueAs: (value: unknown) => value || null })}><ProjectOptions projects={projects} chosen={existing?.project_id} /></Select>}
        </Field>
      </div>
      <Field label="Why it matters, or what done looks like" error={errors.description?.message}>
        {(props) => <Textarea {...props} {...form.register('description')} />}
      </Field>
      {checkins.length > 0 && (
        <section className="grid gap-2">
          <h3 className="text-sm font-medium">Check-ins</h3>
          <ul className="grid max-h-44 gap-2 overflow-y-auto rounded-md bg-inset p-3 text-sm">
            {checkins.map((c) => (
              <li key={c.id} className="flex gap-3">
                <span className="w-10 shrink-0 font-num">{c.progress}%</span>
                <span className="min-w-0"><span className="block text-muted-foreground">{formatMoment(new Date(c.checked_at), preferences)}</span>{c.note}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {existing && <Button variant="destructive" onClick={() => void remove(existing)}>Delete</Button>}
        {existing && <Button variant="outline" onClick={() => void mark(existing, !existing.achieved_at)}>{existing.achieved_at ? 'Move to Active' : 'Mark achieved'}</Button>}
        <Button type="submit" className="ml-auto" disabled={isSubmitting}>{existing ? 'Save changes' : 'Add goal'}</Button>
      </div>
    </form>
  );
}

export function CheckinForm({ goal, done }: { goal: GoalWithStatus; done: () => void }) {
  const { db } = useWorkspace();
  const [progress, setProgress] = useState(goal.progress);
  const [note, setNote] = useState('');
  return (
    <form
      className="grid gap-4"
      onSubmit={async (event) => {
        event.preventDefault();
        try {
          await save(db, 'goal_checkins', crypto.randomUUID(), { goal_id: goal.id, checked_at: new Date().toISOString(), progress, note, deleted_at: null });
          toast.success('Checked in', progress === 100 ? { action: { label: 'Mark achieved', onClick: () => void save(db, 'goals', goal.id, { achieved_at: new Date().toISOString() }) } } : undefined);
          done();
        } catch (error) {
          toast.error(messageOf(error));
        }
      }}
    >
      <Field label="How far along are you?">
        {(props) => (
          <div className="flex items-center gap-4">
            <input type="range" min={0} max={100} className="h-11 flex-1 accent-foreground" {...props} value={progress} onChange={(event) => setProgress(Number(event.target.value))} />
            <output htmlFor={props.id} className="w-14 text-right font-num text-xl font-semibold">{progress}%</output>
          </div>
        )}
      </Field>
      <Field label="What did you do?" hint="Optional">
        {(props) => <Textarea autoFocus maxLength={500} {...props} value={note} onChange={(event) => setNote(event.target.value)} />}
      </Field>
      <Button type="submit" className="justify-self-end">Check in</Button>
    </form>
  );
}
