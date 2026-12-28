import { addDays, dayKey, daysBetween, eventSchema, isOpen, minuteOfDay, zonedTime, type CalendarEvent, type Repeat } from '@/shared';
import { useState } from 'react';
import { toast } from 'sonner';
import { save } from '@/data';
import { changed, messageOf } from '@/lib/utils';
import { useProjects, useTasks } from '@/records';
import { useUi } from '@/ui-state';
import { useNow, useWorkspace } from '@/workspace';
import { ProjectOptions } from './project-form';
import { RepeatFields } from './repeat-fields';
import { Button } from './ui/button';
import { Field, Input, Select, Textarea } from './ui/fields';
import { Switch } from './ui/switch';

const toTime = (minute: number) => `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
const toMinute = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

export function EventForm({ start, done }: { start: CalendarEvent | { day: string; minute?: number }; done: () => void }) {
  const { db, preferences: { timezone } } = useWorkspace();
  const now = useNow();
  const tasks = useTasks();
  const projects = useProjects()?.projects;
  const addingProject = useUi((state) => state.addingProject);
  const existing = 'id' in start ? start : null;
  const [when, setWhen] = useState(() => {
    if (existing) {
      const zone = existing.all_day ? 'UTC' : timezone;
      const [from, to] = [new Date(existing.starts_at), new Date(existing.ends_at)];
      return { from: dayKey(from, zone), to: dayKey(to, zone), startTime: existing.all_day ? '09:00' : toTime(minuteOfDay(from, zone)), endTime: existing.all_day ? '10:00' : toTime(minuteOfDay(to, zone)) };
    }
    const { day, minute = Math.min(22, Math.floor(minuteOfDay(now, timezone) / 60) + 1) * 60 } = start as { day: string; minute?: number };
    const end = minute + 60;
    return { from: day, to: end >= 1440 ? addDays(day, 1) : day, startTime: toTime(minute), endTime: toTime(end % 1440) };
  });
  const [text, setText] = useState({ title: existing?.title ?? '', location: existing?.location ?? '', description: existing?.description ?? '' });
  const [allDay, setAllDay] = useState(existing?.all_day ?? false);
  const [repeat, setRepeat] = useState<Repeat | null>(existing?.repeats ?? null);
  const [taskId, setTaskId] = useState(existing?.task_id ?? '');
  const [projectId, setProjectId] = useState((existing ? existing.project_id : addingProject) ?? '');
  const [important, setImportant] = useState(existing?.important ?? false);
  const [error, setError] = useState<{ field: 'title' | 'when'; message: string } | null>(null);
  // A select cannot show a choice it does not have yet.
  if (!tasks || !projects) return null;

  /** Moving the start keeps the length in days. */
  const moveStart = (from: string) => setWhen(from ? { ...when, from, to: addDays(from, Math.max(0, daysBetween(when.from, when.to))) } : when);

  async function submit() {
    if (!text.title.trim()) return setError({ field: 'title', message: 'Name this event' });
    if (!when.to || (!allDay && (!when.startTime || !when.endTime))) return setError({ field: 'when', message: 'Fill in when it starts and ends' });
    const moment = (day: string, time: string) => (allDay ? new Date(day) : zonedTime(day, toMinute(time), timezone));
    const [starts, ends] = [moment(when.from, when.startTime), moment(when.to, when.endTime)];
    if (ends < starts) return setError({ field: 'when', message: 'It has to end after it starts' });
    const values = {
      ...text, all_day: allDay, starts_at: starts.toISOString(), ends_at: ends.toISOString(), task_id: taskId || null,
      project_id: projectId || null, important,
      repeats: repeat && { ...repeat, day: Number(when.from.slice(8)) },
    };
    const checked = eventSchema.pick({ title: true, location: true, description: true }).safeParse(values);
    if (!checked.success) return setError({ field: 'title', message: checked.error.issues[0]!.message });
    try {
      // The server writes the same moment differently, so compare moments, not text.
      const same = existing && { ...existing, starts_at: new Date(existing.starts_at).toISOString(), ends_at: new Date(existing.ends_at).toISOString(), project_id: existing.project_id ?? null, important: existing.important ?? false };
      await save(db, 'events', existing?.id ?? crypto.randomUUID(), same ? changed(values, same) : { ...values, deleted_at: null });
      toast.success(existing ? 'Changes saved' : 'Event added');
      done();
    } catch (failure) {
      toast.error(messageOf(failure));
    }
  }

  async function remove(event: CalendarEvent) {
    await save(db, 'events', event.id, { deleted_at: new Date().toISOString() });
    toast.success('Event deleted', { action: { label: 'Undo', onClick: () => void save(db, 'events', event.id, { deleted_at: null }) } });
    done();
  }

  return (
    <form noValidate className="grid gap-4" onSubmit={(event) => {
      event.preventDefault();
      void submit();
    }}>
      <Field label="Event" error={error?.field === 'title' ? error.message : undefined}>
        {(props) => <Input autoComplete="off" autoFocus={!existing} maxLength={200} {...props} value={text.title} onChange={(event) => setText({ ...text, title: event.target.value })} />}
      </Field>
      <label className="flex items-center justify-between gap-3 text-sm font-medium">All day<Switch checked={allDay} onCheckedChange={setAllDay} /></label>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Starts">{(props) => <Input type="date" {...props} value={when.from} onChange={(event) => moveStart(event.target.value)} />}</Field>
        {!allDay && <Field label="Start time">{(props) => <Input type="time" {...props} value={when.startTime} onChange={(event) => setWhen({ ...when, startTime: event.target.value })} />}</Field>}
        <Field label="Ends" error={error?.field === 'when' ? error.message : undefined}>{(props) => <Input type="date" min={when.from} {...props} value={when.to} onChange={(event) => setWhen({ ...when, to: event.target.value })} />}</Field>
        {!allDay && <Field label="End time">{(props) => <Input type="time" {...props} value={when.endTime} onChange={(event) => setWhen({ ...when, endTime: event.target.value })} />}</Field>}
      </div>
      <RepeatFields repeat={repeat} setRepeat={setRepeat} />
      <Field label="Place">{(props) => <Input autoComplete="off" maxLength={200} {...props} value={text.location} onChange={(event) => setText({ ...text, location: event.target.value })} />}</Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Task">
          {(props) => (
            <Select {...props} value={taskId} onChange={(event) => setTaskId(event.target.value)}>
              <option value="">None</option>
              {tasks.filter((t) => isOpen(t) || t.id === taskId).map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
            </Select>
          )}
        </Field>
        <Field label="Project">
          {(props) => <Select {...props} value={projectId} onChange={(event) => setProjectId(event.target.value)}><ProjectOptions projects={projects} chosen={existing?.project_id} /></Select>}
        </Field>
      </div>
      <Field label="Details">{(props) => <Textarea maxLength={5000} {...props} value={text.description} onChange={(event) => setText({ ...text, description: event.target.value })} />}</Field>
      <label className="flex items-center justify-between gap-3 text-sm font-medium">Remember it on my life timeline<Switch checked={important} onCheckedChange={setImportant} /></label>
      {existing?.repeats && <p className="text-sm text-muted-foreground">Changing or deleting this event applies to every time it repeats.</p>}
      <div className="flex flex-wrap items-center gap-2">
        {existing && <Button variant="destructive" onClick={() => void remove(existing)}>Delete</Button>}
        <Button type="submit" className="ml-auto">{existing ? 'Save changes' : 'Add event'}</Button>
      </div>
    </form>
  );
}
