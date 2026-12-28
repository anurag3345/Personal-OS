import { dayKey, daysBetween, formatTime, minuteOfDay, type Capture } from '@/shared';
import { useMemo, useState } from 'react';
import { cn, plural } from '@/lib/utils';
import { useCaptures, useNow, useWorkspace } from '@/workspace';
import { Panel } from './page';

const DAY_MS = 86_400_000;
const HOURS = [6, 12, 18];

/** The week, and the chosen day as a line from midnight to midnight with a mark per capture. */
export function DayWidget() {
  const { preferences } = useWorkspace();
  const { timezone, week_start } = preferences;
  const now = useNow();
  const today = dayKey(now, timezone);
  const [chosen, setChosen] = useState<string | null>(null);
  const captures = useCaptures('inbox');
  const archived = useCaptures('archived');

  const byDay = useMemo(() => {
    const groups = new Map<string, Capture[]>();
    for (const capture of [...(captures ?? []), ...(archived ?? [])]) {
      const key = dayKey(new Date(capture.captured_at), timezone);
      groups.set(key, [...(groups.get(key) ?? []), capture]);
    }
    return groups;
  }, [captures, archived, timezone]);

  const weekday = new Date(today).getUTCDay();
  const start = Date.parse(today) - ((weekday - week_start + 7) % 7) * DAY_MS;
  const week = Array.from({ length: 7 }, (_, i) => new Date(start + i * DAY_MS));
  const selected = chosen && week.some((d) => iso(d) === chosen) ? chosen : today;
  const items = [...(byDay.get(selected) ?? [])].sort((a, b) => a.captured_at.localeCompare(b.captured_at));
  const age = daysBetween(selected, today);
  const elapsed = age > 0 ? 100 : age < 0 ? 0 : (minuteOfDay(now, timezone) / 1440) * 100;

  return (
    <Panel title="This week">
      <div className="grid grid-cols-7 gap-1">
        {week.map((date) => {
          const key = iso(date);
          const count = byDay.get(key)?.length ?? 0;
          const name = (style: 'short' | 'long') => new Intl.DateTimeFormat('en', { weekday: style, timeZone: 'UTC' }).format(date);
          return (
            <button
              key={key}
              type="button"
              aria-pressed={key === selected}
              aria-label={`${name('long')} ${date.getUTCDate()}, ${plural(count, 'capture')}`}
              aria-current={key === today ? 'date' : undefined}
              onClick={() => setChosen(key)}
              className={cn('grid justify-items-center gap-0.5 rounded-md py-2 text-muted-foreground transition-colors hover:bg-muted', key === selected && 'bg-muted text-foreground')}
            >
              <span className="text-xs">{name('short')}</span>
              <span className={cn('text-lg leading-tight font-semibold tabular-nums', key === today && 'text-accent-ink')}>{date.getUTCDate()}</span>
              <span aria-hidden className={cn('size-1 rounded-full', count ? 'bg-foreground/60' : 'bg-transparent')} />
            </button>
          );
        })}
      </div>

      <div className="pt-10">
        <div className="relative h-6">
          <div className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-muted" />
          <div className="absolute top-1/2 left-0 h-1 -translate-y-1/2 rounded-full bg-muted-foreground/60" style={{ width: `${elapsed}%` }} />
          {items.map((capture) => {
            const at = new Date(capture.captured_at);
            return (
              <span
                key={capture.id}
                title={`${formatTime(at, timezone)}  ${capture.body.slice(0, 120)}`}
                className="absolute top-1/2 h-3.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-card bg-foreground box-content"
                style={{ left: `${(minuteOfDay(at, timezone) / 1440) * 100}%` }}
              />
            );
          })}
          {age === 0 && (
            <div className="absolute -top-6 bottom-0 w-0.5 -translate-x-1/2 rounded-full bg-accent-ink" style={{ left: `${elapsed}%` }}>
              <span className={cn('absolute -top-1 px-2 text-sm leading-none font-semibold whitespace-nowrap text-accent-ink tabular-nums', elapsed > 75 ? 'right-0' : 'left-0')}>
                {formatTime(now, timezone)}
              </span>
            </div>
          )}
        </div>
        <div aria-hidden className="relative mt-1 h-5 text-xs text-muted-foreground">
          {HOURS.map((hour) => (
            <span key={hour} className="absolute -translate-x-1/2" style={{ left: `${(hour / 24) * 100}%` }}>
              {hour === 12 ? 'Noon' : hour < 12 ? `${hour} AM` : `${hour - 12} PM`}
            </span>
          ))}
        </div>
      </div>
    </Panel>
  );
}

const iso = (date: Date) => date.toISOString().slice(0, 10);
