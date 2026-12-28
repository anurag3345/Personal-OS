import { zodResolver } from '@hookform/resolvers/zod';
import { goalCategories, habitSchema, type Habit } from '@/shared';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { save } from '@/data';
import { goalCategoryLook } from '@/lib/plans-view';
import { changed, messageOf } from '@/lib/utils';
import { useGoals } from '@/records';
import { useToday, useWorkspace } from '@/workspace';
import { Weekdays } from './repeat-fields';
import { Button } from './ui/button';
import { Field, Input, Select, Textarea } from './ui/fields';

const habitForm = habitSchema.pick({ title: true, description: true, category: true, start_on: true, goal_id: true });
type HowOften = 'daily' | 'weekdays' | 'times';

export function HabitForm({ existing, done }: { existing?: Habit; done: () => void }) {
  const { db } = useWorkspace();
  const today = useToday();
  const goals = useGoals()?.goals;
  const [often, setOften] = useState<HowOften>(existing?.weekdays.length ? 'weekdays' : existing && existing.per_week < 7 ? 'times' : 'daily');
  const [weekdays, setWeekdays] = useState(existing?.weekdays ?? []);
  const [times, setTimes] = useState(existing && existing.per_week < 7 ? existing.per_week : 3);
  const [problem, setProblem] = useState('');
  const form = useForm({
    resolver: zodResolver(habitForm),
    defaultValues: {
      title: existing?.title ?? '', description: existing?.description ?? '', category: existing?.category ?? 'personal', start_on: existing?.start_on ?? today, goal_id: existing?.goal_id ?? null,
    },
  });
  const { errors, isSubmitting } = form.formState;
  // A select cannot show a choice it does not have yet.
  if (!goals) return null;

  const change = async (patch: Partial<Habit>, message: string, undo: Partial<Habit>) => {
    try {
      await save(db, 'habits', existing!.id, patch);
      toast.success(message, { action: { label: 'Undo', onClick: () => void save(db, 'habits', existing!.id, undo) } });
      done();
    } catch (error) {
      toast.error(messageOf(error));
    }
  };

  return (
    <form
      noValidate
      className="grid gap-4"
      onSubmit={form.handleSubmit(async (fields) => {
        if (often === 'weekdays' && weekdays.length === 0) return setProblem('Choose at least one day');
        // All seven days is the same as every day.
        const values = { ...fields, weekdays: often === 'weekdays' && weekdays.length < 7 ? weekdays : [], per_week: often === 'times' ? times : 7 };
        try {
          await save(db, 'habits', existing?.id ?? crypto.randomUUID(), existing ? changed(values, existing) : { ...values, archived_at: null, deleted_at: null });
          toast.success(existing ? 'Changes saved' : 'Habit added');
          done();
        } catch (error) {
          toast.error(messageOf(error));
        }
      })}
    >
      <Field label="Habit" error={errors.title?.message}>
        {(props) => <Input autoComplete="off" autoFocus={!existing} placeholder="Such as Read for 20 minutes" {...props} {...form.register('title')} />}
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label="How often">
          {(props) => (
            <Select {...props} value={often} onChange={(event) => setOften(event.target.value as HowOften)}>
              <option value="daily">Every day</option>
              <option value="weekdays">On chosen days</option>
              <option value="times">Some days a week</option>
            </Select>
          )}
        </Field>
        {often === 'times' && (
          <Field label="Times a week">
            {(props) => <Select {...props} value={times} onChange={(event) => setTimes(Number(event.target.value))}>{[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n}</option>)}</Select>}
          </Field>
        )}
      </div>
      {often === 'weekdays' && (
        <div className="grid gap-1.5">
          <Weekdays chosen={weekdays} choose={(days) => {
            setWeekdays(days);
            setProblem('');
          }} />
          {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
        </div>
      )}
      <div className="grid grid-cols-2 gap-4">
        <Field label="Category">
          {(props) => <Select {...props} {...form.register('category')}>{goalCategories.map((c) => <option key={c} value={c}>{goalCategoryLook[c].name}</option>)}</Select>}
        </Field>
        <Field label="Starts" error={errors.start_on?.message}>
          {(props) => <Input type="date" {...props} {...form.register('start_on')} />}
        </Field>
      </div>
      {goals.length > 0 && (
        <Field label="Goal it helps with">
          {(props) => (
            <Select {...props} {...form.register('goal_id', { setValueAs: (value: unknown) => value || null })}>
              <option value="">None</option>
              {goals.filter((g) => !g.achieved_at || g.id === existing?.goal_id).map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}
            </Select>
          )}
        </Field>
      )}
      <Field label="Details" error={errors.description?.message}>
        {(props) => <Textarea {...props} {...form.register('description')} />}
      </Field>
      <div className="flex flex-wrap items-center gap-2">
        {existing && <Button variant="destructive" onClick={() => void change({ deleted_at: new Date().toISOString() }, 'Habit deleted', { deleted_at: null })}>Delete</Button>}
        {existing && (existing.archived_at
          ? <Button variant="outline" onClick={() => void change({ archived_at: null }, 'Habit started again', { archived_at: existing.archived_at })}>Start again</Button>
          : <Button variant="outline" onClick={() => void change({ archived_at: new Date().toISOString() }, 'Habit stopped', { archived_at: null })}>Stop this habit</Button>)}
        <Button type="submit" className="ml-auto" disabled={isSubmitting}>{existing ? 'Save changes' : 'Add habit'}</Button>
      </div>
    </form>
  );
}
