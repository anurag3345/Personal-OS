import { focusStats, formatDuration, type FocusCategory, type FocusStats } from '@/shared';
import { CircleCheck, Flame, Minimize2, Pause, Play, Square, Timer as TimerIcon } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { chime, elapsed, endTimer, followOtherTabs, pauseTimer, resumeTimer, useFocus, type Timer } from '@/focus';
import { messageOf } from '@/lib/utils';
import { useFocusSessions, useTasks } from '@/records';
import { useToday, useWorkspace } from '@/workspace';
import { Button } from './ui/button';

export const focusCategoryLook: Record<FocusCategory, { name: string; color: string }> = {
  work: { name: 'Work', color: 'var(--hue-blue)' },
  learning: { name: 'Learning', color: 'var(--hue-green)' },
  creative: { name: 'Creative', color: 'var(--hue-purple)' },
  personal: { name: 'Personal', color: 'var(--hue-orange)' },
  other: { name: 'Other', color: 'var(--hue-grey)' },
};

export function useFocusStats(): FocusStats | undefined {
  const { preferences: { timezone, week_start } } = useWorkspace();
  const today = useToday();
  const sessions = useFocusSessions();
  return useMemo(() => sessions && focusStats(sessions, today, timezone, week_start), [sessions, today, timezone, week_start]);
}

/** Seconds left, counted again every second while the timer runs. */
function useLeft(timer: Timer | null): number {
  const [, tick] = useState(0);
  const running = timer !== null && timer.since !== null;
  useEffect(() => {
    if (!running) return;
    const interval = setInterval(() => tick((n) => n + 1), 500);
    return () => clearInterval(interval);
  }, [running]);
  return timer ? Math.ceil(timer.planned - elapsed(timer)) : 0;
}

export const clockFace = (seconds: number) => `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;

/** Ends the timer on time, whichever screen is open. */
export function FocusRunner() {
  const { db } = useWorkspace();
  const { timer, fullView } = useFocus();
  const stats = useFocusStats();
  const left = useLeft(timer);
  useEffect(followOtherTabs, []);
  const due = timer !== null && timer.since !== null && left <= 0;
  const ready = stats !== undefined;
  useEffect(() => {
    if (!due || !ready || !timer) return;
    chime();
    endTimer(db, timer, stats.sessionsToday).catch((error) => void toast.error(messageOf(error)));
    // oxlint-disable-next-line react/exhaustive-deps -- once for each timer, when its time is up
  }, [due, ready, timer?.id]);
  return fullView ? <FullView /> : null;
}

/** The time left, on every screen while a timer runs. */
export function FocusPill() {
  const timer = useFocus((state) => state.timer);
  const left = useLeft(timer);
  if (!timer) return null;
  return (
    <Button asChild variant="outline" className="px-3.5 font-num">
      <Link to="/focus" title="Open Focus">
        {timer.since === null ? <Pause /> : <TimerIcon style={{ color: timer.kind === 'focus' ? 'var(--good)' : 'var(--hue-blue)' }} />}
        {clockFace(left)}<span className="sr-only">{timer.kind === 'focus' ? 'left in this session' : 'left in this break'}</span>
      </Link>
    </Button>
  );
}

export function TimerFace({ timer, size, idle }: { timer: Timer | null; size: number; idle: number }) {
  const left = useLeft(timer);
  const color = timer?.kind === 'break' ? 'var(--hue-blue)' : 'var(--good)';
  const stroke = 10;
  const radius = (size - stroke) / 2;
  const length = 2 * Math.PI * radius;
  const share = timer ? left / timer.planned : 1;
  return (
    <div role="timer" className="relative mx-auto grid aspect-square w-full place-content-center text-center" style={{ maxWidth: size }}>
      <svg aria-hidden viewBox={`0 0 ${size} ${size}`} className="absolute inset-0 size-full -rotate-90">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="var(--muted)" strokeWidth={stroke} />
        {timer && share > 0 && <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={`${share * length} ${length}`} />}
      </svg>
      <span className="font-num font-semibold tracking-tight" style={{ fontSize: size / 5 }}>{clockFace(timer ? left : idle * 60)}</span>
      <span className="text-muted-foreground">{!timer ? 'Ready' : timer.since === null ? 'Paused' : timer.kind === 'break' ? 'Break' : 'Focus'}</span>
    </div>
  );
}

export function TimerControls({ timer }: { timer: Timer }) {
  const { db } = useWorkspace();
  const sessions = useFocusStats()?.sessionsToday ?? 0;
  return (
    <div className="flex flex-wrap justify-center gap-3">
      {timer.since === null
        ? <Button onClick={() => resumeTimer(timer)}><Play /> Resume</Button>
        : <Button onClick={() => pauseTimer(timer)}><Pause /> Pause</Button>}
      <Button variant="outline" onClick={() => void endTimer(db, timer, sessions).catch((error) => void toast.error(messageOf(error)))}><Square /> {timer.kind === 'break' ? 'Skip break' : 'Stop'}</Button>
    </div>
  );
}

/** Only the timer and what you are working on. */
function FullView() {
  const timer = useFocus((state) => state.timer);
  const { settings } = useFocus();
  const task = useTasks()?.find((t) => t.id === timer?.taskId);
  const close = () => useFocus.setState({ fullView: false });
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && close();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return (
    <div role="dialog" aria-modal="true" aria-label="Focus" className="fixed inset-0 z-45 grid place-content-center gap-8 bg-background p-6 text-center">
      <Button autoFocus variant="ghost" className="absolute top-4 right-4 text-muted-foreground" onClick={close}><Minimize2 /> Exit full view</Button>
      {task && timer?.kind === 'focus' && <p className="max-w-xl font-head text-2xl font-semibold text-balance">{task.title}</p>}
      <div className="mx-auto w-[min(76vw,360px)]"><TimerFace timer={timer} size={360} idle={settings.focus} /></div>
      {timer ? <TimerControls timer={timer} /> : <p className="text-muted-foreground">No timer is running.</p>}
    </div>
  );
}

export function FocusSummary({ stats }: { stats: FocusStats }) {
  const most = stats.categories[0]?.seconds ?? 1;
  return (
    <>
      <dl className="grid grid-cols-3 divide-x rounded-md bg-muted">
        {[['Today', stats.today], ['This week', stats.week], ['This month', stats.month]].map(([label, seconds]) => (
          <div key={label} className="flex min-w-0 flex-col-reverse px-2 py-3 text-center">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="font-num text-[clamp(0.85rem,3.6vw,1.1rem)] font-semibold tracking-tight">{formatDuration(seconds as number)}</dd>
          </div>
        ))}
      </dl>
      <h3 className="mt-5 mb-3 text-sm font-medium text-muted-foreground">Categories this week</h3>
      <ul className="mb-5 grid gap-3 text-sm">
        {stats.categories.length === 0 && <li className="text-muted-foreground">No focus time this week yet.</li>}
        {stats.categories.map(({ category, seconds }) => {
          const { name, color } = focusCategoryLook[category] ?? focusCategoryLook.other;
          return (
            <li key={category} className="grid grid-cols-[5.5rem_minmax(0,1fr)_4.5rem] items-center gap-3">
              <span className="truncate text-muted-foreground">{name}</span>
              <span aria-hidden className="h-1 overflow-hidden rounded-full bg-muted"><span className="block h-full rounded-full" style={{ width: `${(seconds / most) * 100}%`, background: color }} /></span>
              <span className="text-right font-num text-[13px]">{formatDuration(seconds)}</span>
            </li>
          );
        })}
      </ul>
      <dl className="grid grid-cols-2 divide-x rounded-md border">
        <div className="flex flex-col-reverse items-center px-2 py-3"><dt className="text-xs text-muted-foreground">Sessions today</dt><dd className="flex items-center gap-1.5 font-num font-semibold"><CircleCheck aria-hidden className="size-4 text-good" />{stats.sessionsToday}</dd></div>
        <div className="flex flex-col-reverse items-center px-2 py-3"><dt className="text-xs text-muted-foreground">Daily streak</dt><dd className="flex items-center gap-1.5 font-num font-semibold"><Flame aria-hidden className="size-4 text-[var(--hue-orange)]" />{stats.streak} {stats.streak === 1 ? 'day' : 'days'}</dd></div>
      </dl>
    </>
  );
}
