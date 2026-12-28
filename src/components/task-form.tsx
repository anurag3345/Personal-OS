import { zodResolver } from '@hookform/resolvers/zod';
import { isOpen, taskPriorities, taskSchema, taskStatuses, type Repeat, type Task } from '@/shared';
import { Plus, Timer, X } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router';
import { toast } from 'sonner';
import { save } from '@/data';
import { priorityNames, statusNames } from '@/lib/plans-view';
import { changed, cn, messageOf } from '@/lib/utils';
import { addTask, changeTask, parseTags, useGoals, useNotes, useProjects } from '@/records';
import { useUi } from '@/ui-state';
import { useToday, useWorkspace } from '@/workspace';
import { ProjectOptions } from './project-form';
import { RepeatFields } from './repeat-fields';
import { Button } from './ui/button';
import { Field, Input, Label, Select, Textarea } from './ui/fields';

const taskForm = taskSchema.pick({ title: true, description: true, status: true, priority: true, due_on: true, start_on: true, goal_id: true, project_id: true });
const optional = { setValueAs: (value: unknown) => value || null };

export function TaskForm({ existing, done }: { existing?: Task; done: () => void }) {
  const { db } = useWorkspace();
  const navigate = useNavigate();
  const addingTo = useUi((state) => state.addingTo);
  const addingProject = useUi((state) => state.addingProject);
  const today = useToday();
  const goals = useGoals()?.goals;
  const projects = useProjects()?.projects;
  const notes = useNotes();
  const [subtasks, setSubtasks] = useState(existing?.subtasks ?? []);
  const [subtask, setSubtask] = useState('');
  const [tags, setTags] = useState(existing?.tags.join(', ') ?? '');
  const [repeat, setRepeat] = useState<Repeat | null>(existing?.repeats ?? null);
  const form = useForm({
    resolver: zodResolver(taskForm),
    defaultValues: {
      title: existing?.title ?? '', description: existing?.description ?? '', status: existing?.status ?? addingTo, priority: existing?.priority ?? 'medium',
      due_on: existing?.due_on ?? null, start_on: existing?.start_on ?? null, goal_id: existing?.goal_id ?? null,
      project_id: existing ? (existing.project_id ?? null) : addingProject,
    },
  });
  const { errors, isSubmitting } = form.formState;
  const note = notes && existing?.note_id ? [...notes.notes, ...notes.archived].find((n) => n.id === existing.note_id) : undefined;
  // The lists arrive after the form, and a select cannot show a choice it does not have yet.
  if (!goals || !projects) return null;

  function addSubtask() {
    const title = subtask.trim();
    if (title) setSubtasks([...subtasks, { id: crypto.randomUUID(), title: title.slice(0, 200), done: false }]);
    setSubtask('');
  }

  async function remove(task: Task) {
    await save(db, 'tasks', task.id, { deleted_at: new Date().toISOString() });
    toast.success('Task deleted', { action: { label: 'Undo', onClick: () => void save(db, 'tasks', task.id, { deleted_at: null }) } });
    done();
  }

  return (
    <form
      noValidate
      className="grid gap-4"
      onSubmit={form.handleSubmit(async (fields) => {
        try {
          const last = subtask.trim() ? [{ id: crypto.randomUUID(), title: subtask.trim().slice(0, 200), done: false }] : [];
          // A repeat needs a date to count from.
          const due_on = fields.due_on ?? (repeat ? today : null);
          const values = {
            ...fields, due_on, tags: parseTags(tags), subtasks: [...subtasks, ...last],
            repeats: repeat && due_on ? { ...repeat, day: due_on === existing?.due_on ? repeat.day : Number(due_on.slice(8)) } : null,
          };
          if (existing) await changeTask(db, existing, changed(values, existing), today);
          else await addTask(db, { ...values, completed_at: values.status === 'done' ? new Date().toISOString() : null });
          toast.success(existing ? 'Changes saved' : 'Task added');
          done();
        } catch (error) {
          toast.error(messageOf(error));
        }
      })}
    >
      <Field label="Task" error={errors.title?.message}>
        {(props) => <Input autoComplete="off" autoFocus={!existing} {...props} {...form.register('title')} />}
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Status">
          {(props) => <Select {...props} {...form.register('status')}>{taskStatuses.map((s) => <option key={s} value={s}>{statusNames[s]}</option>)}</Select>}
        </Field>
        <Field label="Priority">
          {(props) => <Select {...props} {...form.register('priority')}>{taskPriorities.map((p) => <option key={p} value={p}>{priorityNames[p]}</option>)}</Select>}
        </Field>
        <Field label="Start date" error={errors.start_on?.message}>
          {(props) => <Input type="date" {...props} {...form.register('start_on', optional)} />}
        </Field>
        <Field label="Due date" error={errors.due_on?.message}>
          {(props) => <Input type="date" {...props} {...form.register('due_on', optional)} />}
        </Field>
      </div>

      <RepeatFields repeat={repeat} setRepeat={setRepeat} />

      <div className="grid gap-1.5">
        <Label htmlFor="new-subtask">Subtasks</Label>
        {subtasks.length > 0 && (
          <ul className="grid gap-1">
            {subtasks.map((item) => (
              <li key={item.id} className="flex items-center gap-3">
                <label className="flex min-w-0 flex-1 items-center gap-3 py-1">
                  <input type="checkbox" className="size-4 accent-current" checked={item.done} onChange={() => setSubtasks(subtasks.map((s) => (s.id === item.id ? { ...s, done: !s.done } : s)))} />
                  <span className={cn('min-w-0 break-words', item.done && 'text-muted-foreground line-through')}>{item.title}</span>
                </label>
                <Button variant="ghost" size="icon" aria-label={`Remove ${item.title}`} onClick={() => setSubtasks(subtasks.filter((s) => s.id !== item.id))}><X /></Button>
              </li>
            ))}
          </ul>
        )}
        <div className="flex gap-2">
          <Input id="new-subtask" autoComplete="off" placeholder="Add a step" value={subtask} onChange={(event) => setSubtask(event.target.value)} onKeyDown={(event) => {
            if (event.key !== 'Enter' || !subtask.trim()) return;
            event.preventDefault();
            addSubtask();
          }} />
          <Button variant="outline" size="icon" className="size-11" aria-label="Add step" onClick={addSubtask}><Plus /></Button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Tags" hint="Separate them with commas.">
          {(props) => <Input autoComplete="off" {...props} value={tags} onChange={(event) => setTags(event.target.value)} />}
        </Field>
        <Field label="Project">
          {(props) => <Select {...props} {...form.register('project_id', optional)}><ProjectOptions projects={projects} chosen={existing?.project_id} /></Select>}
        </Field>
        <Field label="Goal">
          {(props) => (
            <Select {...props} {...form.register('goal_id', optional)}>
              <option value="">None</option>
              {goals.filter((g) => !g.achieved_at || g.id === existing?.goal_id).map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}
            </Select>
          )}
        </Field>
      </div>
      <Field label="Details" error={errors.description?.message}>
        {(props) => <Textarea {...props} {...form.register('description')} />}
      </Field>
      {note && <p className="text-sm text-muted-foreground">From the note <Link className="text-accent-ink underline underline-offset-4" to={`/mind-space/${note.id}`} onClick={done}>{note.title}</Link></p>}
      <div className="flex flex-wrap items-center gap-2">
        {existing && <Button variant="destructive" onClick={() => void remove(existing)}>Delete</Button>}
        {existing && isOpen(existing) && <Button variant="outline" onClick={() => {
          done();
          void navigate(`/focus?task=${existing.id}`);
        }}><Timer /> Focus on this</Button>}
        <Button type="submit" className="ml-auto" disabled={isSubmitting}>{existing ? 'Save changes' : 'Add task'}</Button>
      </div>
    </form>
  );
}
