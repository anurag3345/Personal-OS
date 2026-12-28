import { focusCategories, formatDuration, formatMoment, isOpen, type FocusCategory } from '@/shared';
import { Maximize2, Play, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { focusCategoryLook, FocusSummary, TimerControls, TimerFace, useFocusStats } from '@/components/focus-parts';
import { Card, Empty, Page, Panel } from '@/components/page';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/fields';
import { save } from '@/data';
import { LONG_BREAK, setFocusSettings, startTimer, useFocus } from '@/focus';
import { useFocusSessions, useTasks } from '@/records';
import { useWorkspace } from '@/workspace';

const presets = [[25, 5], [50, 10], [90, 20]] as const;
const minutes = (value: string, most: number) => Math.min(most, Math.max(1, Math.trunc(Number(value)) || 1));

export function FocusPage() {
  const { db, preferences } = useWorkspace();
  const { timer, settings } = useFocus();
  const stats = useFocusStats();
  const sessions = useFocusSessions();
  const tasks = useTasks();
  const [params] = useSearchParams();
  const [taskId, setTaskId] = useState(params.get('task') ?? '');
  const [category, setCategory] = useState<FocusCategory>('work');
  const [limit, setLimit] = useState(10);
  if (!stats || !sessions || !tasks) return null;
  const task = tasks.find((t) => t.id === timer?.taskId);

  return (
    <Page wide title="Focus" actions={<Button variant="outline" onClick={() => useFocus.setState({ fullView: true })}><Maximize2 /> Full view</Button>}>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card aria-label="Timer" className="grid gap-6 tone-butter sm:p-7">
          <TimerFace timer={timer} size={260} idle={settings.focus} />
          {timer ? (
            <>
              <p className="text-center">
                {timer.kind === 'break' ? 'Step away from the screen for a moment.' : <>{task ? <span className="font-medium">{task.title}</span> : focusCategoryLook[timer.category].name}</>}
              </p>
              <TimerControls timer={timer} />
            </>
          ) : (
            <form className="grid gap-4" onSubmit={(event) => {
              event.preventDefault();
              startTimer('focus', settings.focus, { category, taskId: tasks.some((t) => t.id === taskId) ? taskId : null });
            }}>
              <div role="group" aria-label="Length" className="flex flex-wrap justify-center gap-2">
                {presets.map(([focus, rest]) => {
                  const on = settings.focus === focus && settings.rest === rest;
                  return <Button key={focus} size="sm" variant={on ? 'default' : 'outline'} aria-pressed={on} onClick={() => setFocusSettings({ focus, rest })}>{focus} + {rest} min</Button>;
                })}
              </div>
              <div className="grid grid-cols-2 gap-4">
                <Field label="Focus minutes">{(props) => <Input type="number" min={1} max={240} {...props} value={settings.focus} onChange={(event) => setFocusSettings({ ...settings, focus: minutes(event.target.value, 240) })} />}</Field>
                <Field label="Break minutes">{(props) => <Input type="number" min={1} max={60} {...props} value={settings.rest} onChange={(event) => setFocusSettings({ ...settings, rest: minutes(event.target.value, 60) })} />}</Field>
                <Field label="Task">
                  {(props) => (
                    <Select {...props} value={taskId} onChange={(event) => setTaskId(event.target.value)}>
                      <option value="">None</option>
                      {tasks.filter((t) => isOpen(t) || t.id === taskId).map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
                    </Select>
                  )}
                </Field>
                <Field label="Category">
                  {(props) => <Select {...props} value={category} onChange={(event) => setCategory(event.target.value as FocusCategory)}>{focusCategories.map((c) => <option key={c} value={c}>{focusCategoryLook[c].name}</option>)}</Select>}
                </Field>
              </div>
              <Button type="submit"><Play /> Start focus</Button>
              <p className="text-center text-sm text-muted-foreground">Every fourth session of the day ends with a longer break of at least {LONG_BREAK} minutes.</p>
            </form>
          )}
        </Card>
        <div className="grid gap-4">
          <Panel title="Your focus time"><FocusSummary stats={stats} /></Panel>
          <Panel title="Sessions">
            {sessions.length === 0 ? <Empty>Finished sessions show here.</Empty> : (
              <ul className="-my-3 divide-y">
                {sessions.slice(0, limit).map((s) => (
                  <li key={s.id} className="flex items-center gap-3 py-2.5">
                    <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ background: focusCategoryLook[s.category]?.color }} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{tasks.find((t) => t.id === s.task_id)?.title ?? focusCategoryLook[s.category]?.name ?? s.category}</span>
                      <span className="block text-[13px] text-muted-foreground">{formatMoment(new Date(s.started_at), preferences)}</span>
                    </span>
                    <span className="font-num text-sm">{formatDuration(s.seconds)}</span>
                    <Button variant="ghost" size="icon" aria-label="Delete session" title="Delete" onClick={async () => {
                      await save(db, 'focus_sessions', s.id, { deleted_at: new Date().toISOString() });
                      toast.success('Session deleted', { action: { label: 'Undo', onClick: () => void save(db, 'focus_sessions', s.id, { deleted_at: null }) } });
                    }}><Trash2 /></Button>
                  </li>
                ))}
              </ul>
            )}
            {sessions.length > limit && <Button variant="outline" size="sm" className="mt-5" onClick={() => setLimit(limit + 20)}>Show more</Button>}
          </Panel>
        </div>
      </div>
    </Page>
  );
}
