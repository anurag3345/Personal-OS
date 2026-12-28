import type { FocusSession } from '@/shared';
import { toast } from 'sonner';
import { create } from 'zustand';
import { save, type LocalDb } from '@/data';
import { storage } from '@/lib/storage';

/** The running timer. It lives in this browser only; a finished session is saved like any other record. */
export interface Timer {
  /** Becomes the id of the saved session, so two open tabs cannot save it twice. */
  id: string;
  kind: 'focus' | 'break';
  planned: number;
  startedAt: string;
  /** When it last started running, in milliseconds. Null while paused. */
  since: number | null;
  /** Seconds from before the last pause. */
  banked: number;
  category: FocusSession['category'];
  taskId: string | null;
}
export interface FocusSettings {
  focus: number;
  rest: number;
}

const TIMER = 'pos-focus';
const SETTINGS = 'pos-focus-settings';
/** Shorter than this is a false start, and is not saved. */
const SHORTEST = 60;
export const LONG_BREAK = 15;

function read<T>(key: string, fallback: T): T {
  try {
    return (JSON.parse(storage.get(key) ?? 'null') as T | null) ?? fallback;
  } catch {
    return fallback;
  }
}

export const useFocus = create<{ timer: Timer | null; settings: FocusSettings; fullView: boolean }>(() => ({
  timer: read<Timer | null>(TIMER, null), settings: read(SETTINGS, { focus: 25, rest: 5 }), fullView: false,
}));

function setTimer(timer: Timer | null) {
  storage.set(TIMER, JSON.stringify(timer));
  useFocus.setState({ timer });
}
/** Drops a running timer without saving it, because it belongs to the account that is leaving. */
export const clearTimer = () => setTimer(null);
export function setFocusSettings(settings: FocusSettings) {
  storage.set(SETTINGS, JSON.stringify(settings));
  useFocus.setState({ settings });
}
/** Follows a timer that was started or stopped in another tab. */
export function followOtherTabs(): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key === TIMER) useFocus.setState({ timer: read<Timer | null>(TIMER, null) });
  };
  window.addEventListener('storage', onStorage);
  return () => window.removeEventListener('storage', onStorage);
}

export const elapsed = (timer: Timer, now = Date.now()) => Math.min(timer.planned, Math.max(0, timer.banked + (timer.since === null ? 0 : (now - timer.since) / 1000)));

export function startTimer(kind: Timer['kind'], minutes: number, { category, taskId }: Pick<Timer, 'category' | 'taskId'>) {
  setTimer({ id: crypto.randomUUID(), kind, planned: minutes * 60, startedAt: new Date().toISOString(), since: Date.now(), banked: 0, category, taskId });
}
export function pauseTimer(timer: Timer) {
  setTimer({ ...timer, banked: elapsed(timer), since: null });
}
export function resumeTimer(timer: Timer) {
  setTimer({ ...timer, since: Date.now() });
}

/** Ends the timer, early or on time. Focus time is saved, and a finished session moves on to a break. */
export async function endTimer(db: LocalDb, timer: Timer, sessionsToday: number): Promise<void> {
  // Another tab may have ended it already.
  if (useFocus.getState().timer?.id !== timer.id) return;
  const seconds = Math.round(elapsed(timer));
  const finished = seconds >= timer.planned;
  const { settings } = useFocus.getState();
  const again = { action: { label: 'Start focus', onClick: () => startTimer('focus', settings.focus, timer) } };
  if (timer.kind === 'break') {
    setTimer(null);
    if (finished) toast('Break is over', again);
    return;
  }
  if (seconds < SHORTEST) {
    setTimer(null);
    toast('Stopped. Sessions under a minute are not saved.');
    return;
  }
  if (finished) {
    const rest = (sessionsToday + 1) % 4 === 0 ? Math.max(LONG_BREAK, settings.rest) : settings.rest;
    startTimer('break', rest, timer);
    toast.success(`Session done. Time for a ${rest}-minute break.`);
  } else {
    setTimer(null);
    toast.success('Session saved');
  }
  await save(db, 'focus_sessions', timer.id, { started_at: timer.startedAt, seconds, planned_seconds: timer.planned, category: timer.category, task_id: timer.taskId, deleted_at: null });
}

/** Two soft notes. Stays silent when the browser does not allow sound yet. */
export function chime() {
  try {
    const audio = new AudioContext();
    [660, 880].forEach((pitch, i) => {
      const [tone, volume] = [audio.createOscillator(), audio.createGain()];
      const at = audio.currentTime + i * 0.22;
      tone.frequency.value = pitch;
      volume.gain.setValueAtTime(0.0001, at);
      volume.gain.exponentialRampToValueAtTime(0.15, at + 0.02);
      volume.gain.exponentialRampToValueAtTime(0.0001, at + 0.7);
      tone.connect(volume).connect(audio.destination);
      tone.start(at);
      tone.stop(at + 0.75);
    });
    setTimeout(() => void audio.close(), 1500);
  } catch { /* No sound on this device. */ }
}
