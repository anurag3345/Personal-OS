import { addDays, addMonths, minuteOfDay, sideBySide, type Entry } from '@/shared';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { clock, EntryChip, EntryRow, kindColors, useOpenEntry } from '@/components/entry';
import { Card, Empty, Page } from '@/components/page';
import { Button } from '@/components/ui/button';
import { Segmented } from '@/components/ui/segmented';
import { dayName } from '@/lib/plans-view';
import { monthName } from '@/lib/money-view';
import { cn, plural } from '@/lib/utils';
import { useEntries } from '@/records';
import { useUi } from '@/ui-state';
import { useNow, useToday, useWorkspace } from '@/workspace';

const views = { month: 'Month', week: 'Week', day: 'Day', agenda: 'Agenda' };
type View = keyof typeof views;
const AGENDA_DAYS = 30;
const kinds = { event: 'Events', task: 'Task dates', goal: 'Goal dates', project: 'Project dates' };
type Kind = keyof typeof kinds;

const show = (day: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...options }).format(new Date(day));
const on = (entries: Entry[], day: string) => entries.filter((e) => e.day <= day && e.endDay >= day);

export function CalendarPage() {
  const { set } = useUi();
  const { preferences: { week_start } } = useWorkspace();
  const today = useToday();
  const [params, setParams] = useSearchParams();
  const view = Object.hasOwn(views, params.get('view') ?? '') ? (params.get('view') as View) : 'month';
  const day = /^\d{4}-\d\d-\d\d$/.test(params.get('day') ?? '') ? params.get('day')! : today;
  const go = (next: { view?: View; day?: string }) => setParams({ view: next.view ?? view, day: next.day ?? day }, { replace: true });
  const [hidden, setHidden] = useState<Kind[]>([]);

  const weekOf = (date: string) => addDays(date, -((new Date(date).getUTCDay() - week_start + 7) % 7));
  const from = view === 'month' ? weekOf(`${day.slice(0, 7)}-01`) : view === 'week' ? weekOf(day) : day;
  const length = { month: 42, week: 7, day: 1, agenda: AGENDA_DAYS }[view];
  const days = Array.from({ length }, (_, i) => addDays(from, i));
  const entries = useEntries(from, days.at(-1)!)?.filter((e) => !hidden.includes(e.kind));

  function step(by: 1 | -1) {
    if (view !== 'month') return go({ day: addDays(day, by * length) });
    const month = addMonths(day.slice(0, 7), by);
    go({ day: month === today.slice(0, 7) ? today : `${month}-01` });
  }
  const title = view === 'month' ? monthName(day.slice(0, 7))
    : view === 'day' ? show(day, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
    : `${show(from, { day: 'numeric', month: 'short' })} to ${show(days.at(-1)!, { day: 'numeric', month: 'short', year: 'numeric' })}`;

  return (
    <Page wide title="Calendar" actions={<Button variant="outline" onClick={() => set({ event: { day } })}><Plus /> New event</Button>}>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1.5">
          <Button variant="outline" size="icon" aria-label="Earlier" onClick={() => step(-1)}><ChevronLeft /></Button>
          <Button variant="outline" size="sm" onClick={() => go({ day: today })}>Today</Button>
          <Button variant="outline" size="icon" aria-label="Later" onClick={() => step(1)}><ChevronRight /></Button>
        </div>
        <h2 className="min-w-44 flex-1 text-lg" aria-live="polite">{title}</h2>
        <Segmented label="View" value={view} onChange={(next) => go({ view: next })} options={Object.entries(views).map(([value, label]) => ({ value: value as View, label }))} />
      </div>
      <div role="group" aria-label="Show" className="mb-4 flex flex-wrap gap-2">
        {(Object.keys(kinds) as Kind[]).map((kind) => {
          const visible = !hidden.includes(kind);
          return (
            <button key={kind} type="button" aria-pressed={visible} onClick={() => setHidden(visible ? [...hidden, kind] : hidden.filter((k) => k !== kind))} className={cn('inline-flex items-center gap-2 rounded-full border bg-card px-3.5 py-1 text-sm', !visible && 'text-muted-foreground line-through')}>
              <span aria-hidden className={cn('size-2.5 rounded-full border-2', !visible && 'opacity-40')} style={{ borderColor: kindColors[kind], background: kind === 'event' ? kindColors[kind] : undefined }} />{kinds[kind]}
            </button>
          );
        })}
      </div>
      {entries && view === 'month' && <Month days={days} month={day.slice(0, 7)} chosen={day} today={today} entries={entries} choose={(next) => go({ day: next })} openDay={(next) => go({ day: next, view: 'day' })} />}
      {entries && (view === 'week' || view === 'day') && <Hours days={days} today={today} entries={entries} openDay={(next) => go({ day: next, view: 'day' })} />}
      {entries && view === 'agenda' && <Agenda days={days} today={today} entries={entries} />}
    </Page>
  );
}

const SHOWN = 3;

function Month({ days, month, chosen, today, entries, choose, openDay }: {
  days: string[]; month: string; chosen: string; today: string; entries: Entry[]; choose: (day: string) => void; openDay: (day: string) => void;
}) {
  const { set } = useUi();
  const { preferences } = useWorkspace();
  // A sixth week that is all next month adds nothing.
  const shown = days[35]!.slice(0, 7) === month ? days : days.slice(0, 35);
  const list = on(entries, chosen);
  return (
    <>
      <div className="overflow-hidden rounded-lg bg-card">
        <div aria-hidden className="grid grid-cols-7 border-b text-center text-xs text-muted-foreground">
          {shown.slice(0, 7).map((day) => <span key={day} className="py-2">{show(day, { weekday: 'short' })}</span>)}
        </div>
        <ul className="grid grid-cols-7">
          {shown.map((day, i) => {
            const all = on(entries, day);
            const label = `${show(day, { weekday: 'long', day: 'numeric', month: 'long' })}, ${plural(all.length, 'entry', 'entries')}`;
            const number = cn('grid size-7 place-items-center rounded-full font-num text-[13px]', day === today && 'bg-primary font-semibold text-primary-foreground');
            return (
              <li key={day} className={cn('group min-w-0 border-border p-1 md:min-h-29 md:p-1.5', i % 7 !== 0 && 'border-l', i > 6 && 'border-t', day.slice(0, 7) !== month && 'bg-inset text-muted-foreground')}>
                <div className="flex items-center justify-between max-md:hidden">
                  <button type="button" aria-label={label} onClick={() => openDay(day)} className={cn(number, 'hover:bg-muted', day === today && 'hover:bg-primary')}>{Number(day.slice(8))}</button>
                  <button type="button" aria-label={`Add an event on ${show(day, { day: 'numeric', month: 'long' })}`} onClick={() => set({ event: { day } })} className="grid size-7 place-items-center rounded-md text-muted-foreground opacity-0 group-hover:opacity-100 hover:bg-muted focus-visible:opacity-100"><Plus className="size-4" /></button>
                </div>
                <div className="mt-1 grid gap-1 max-md:hidden">
                  {all.slice(0, all.length > SHOWN ? SHOWN - 1 : SHOWN).map((entry) => <EntryChip key={entry.key} entry={entry} />)}
                  {all.length > SHOWN && <button type="button" className="px-1.5 text-left text-xs text-muted-foreground hover:text-foreground" onClick={() => openDay(day)}>{all.length - SHOWN + 1} more</button>}
                </div>
                {/* On a phone a day shows dots, and its list is below. */}
                <button type="button" aria-label={label} aria-pressed={day === chosen} onClick={() => choose(day)} className={cn('grid h-12 w-full content-start justify-items-center gap-1 rounded-md pt-0.5 md:hidden', day === chosen && 'bg-muted')}>
                  <span className={number}>{Number(day.slice(8))}</span>
                  <span className="flex gap-0.5">{all.slice(0, 3).map((e) => <span key={e.key} className="size-1.5 rounded-full" style={{ background: kindColors[e.kind] }} />)}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
      <Card aria-label="Chosen day" className="mt-4 md:hidden">
        <h2 className="mb-2">{dayName(chosen, today, preferences)}</h2>
        {list.length === 0 ? <Empty>Nothing on this day.</Empty> : <ul className="grid gap-1">{list.map((e) => <EntryRow key={e.key} entry={e} />)}</ul>}
      </Card>
    </>
  );
}

const HOUR = 52;

/** One or more days as columns of hours, with whole-day entries on top. */
function Hours({ days, today, entries, openDay }: { days: string[]; today: string; entries: Entry[]; openDay: (day: string) => void }) {
  const { set } = useUi();
  const { preferences: { timezone } } = useWorkspace();
  const open = useOpenEntry();
  const minute = minuteOfDay(useNow(), timezone);
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Start at the working day, not at midnight.
    if (scroller.current) scroller.current.scrollTop = 7 * HOUR;
  }, []);
  const columns = `3.5rem repeat(${days.length}, minmax(0, 1fr))`;
  // Both rows need the same width, so their columns line up.
  const minWidth = days.length > 1 ? `${3.5 + days.length * 6.5}rem` : undefined;

  return (
    <div ref={scroller} className="max-h-[calc(100dvh-15rem)] min-h-96 overflow-auto rounded-lg bg-card">
      <div className="sticky top-0 z-20 grid border-b bg-card" style={{ gridTemplateColumns: columns, minWidth }}>
        <span className="sticky left-0 bg-card" />
        {days.map((day) => (
          <div key={day} className="min-w-0 border-l p-1.5">
            <button type="button" onClick={() => openDay(day)} className="mb-1 flex w-full items-center justify-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
              {show(day, { weekday: 'short' })}<span className={cn('grid size-7 place-items-center rounded-full font-num text-foreground', day === today && 'bg-primary text-primary-foreground')}>{Number(day.slice(8))}</span>
            </button>
            <div className="grid gap-1">{on(entries, day).filter((e) => e.start === null).map((e) => <EntryChip key={e.key} entry={e} />)}</div>
          </div>
        ))}
      </div>
      <div className="relative grid" style={{ gridTemplateColumns: columns, minWidth, height: 24 * HOUR }}>
        <div className="sticky left-0 z-10 bg-card">
          {Array.from({ length: 23 }, (_, i) => <span key={i} className="absolute right-2 -translate-y-1/2 text-[11px] text-muted-foreground" style={{ top: (i + 1) * HOUR }}>{clock((i + 1) * 60)}</span>)}
        </div>
        {days.map((day) => {
          const timed = on(entries, day).filter((e) => e.start !== null);
          const spans = timed.map((e) => {
            const start = e.day === day ? e.start! : 0;
            const end = e.endDay === day ? (e.end ?? 1440) : 1440;
            // Short events still need room for their name.
            return { start, end: Math.max(end, Math.min(start + 25, 1440)) };
          });
          const places = sideBySide(spans);
          return (
            <div key={day} className="relative border-l">
              {Array.from({ length: 24 }, (_, hour) => (
                <button key={hour} type="button" tabIndex={-1} aria-label={`Add an event on ${show(day, { day: 'numeric', month: 'long' })} at ${clock(hour * 60)}`} onClick={() => set({ event: { day, minute: hour * 60 } })} className={cn('block w-full hover:bg-muted/50', hour > 0 && 'border-t border-border/60')} style={{ height: HOUR }} />
              ))}
              {timed.map((e, i) => (
                <button
                  key={e.key}
                  type="button"
                  onClick={() => open(e)}
                  title={e.title}
                  className="absolute overflow-hidden rounded-sm border-l-3 border-hue-blue px-2 py-1 text-left text-xs leading-4 hover:brightness-110"
                  style={{
                    top: (spans[i]!.start / 60) * HOUR + 1, height: ((spans[i]!.end - spans[i]!.start) / 60) * HOUR - 2,
                    left: `calc(${(places[i]!.column / places[i]!.of) * 100}% + 2px)`, width: `calc(${100 / places[i]!.of}% - 4px)`,
                    background: 'color-mix(in oklab, var(--hue-blue) 24%, var(--card))',
                  }}
                >
                  <span className="block truncate font-medium">{e.title}</span>
                  <span className="block truncate text-muted-foreground">{clock(e.start!)}{e.kind === 'event' && e.item.location && `, ${e.item.location}`}</span>
                </button>
              ))}
              {day === today && <span aria-hidden className="pointer-events-none absolute inset-x-0 z-10 h-0.5 bg-bad" style={{ top: (minute / 60) * HOUR }} />}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Agenda({ days, today, entries }: { days: string[]; today: string; entries: Entry[] }) {
  const { preferences } = useWorkspace();
  const filled = days.map((day) => ({ day, list: on(entries, day) })).filter((d) => d.list.length > 0);
  if (filled.length === 0) return <Card><Empty>Nothing in these {AGENDA_DAYS} days.</Empty></Card>;
  return (
    <div className="grid max-w-3xl gap-4">
      {filled.map(({ day, list }) => (
        <Card key={day} aria-label={show(day, { day: 'numeric', month: 'long' })} className="grid gap-x-6 gap-y-2 sm:grid-cols-[8rem_minmax(0,1fr)]">
          <h2 className="sm:pt-2">{dayName(day, today, preferences)}<span className="block font-sans text-sm font-normal text-muted-foreground">{show(day, { weekday: 'long' })}</span></h2>
          <ul>{list.map((e) => <EntryRow key={e.key} entry={e} />)}</ul>
        </Card>
      ))}
    </div>
  );
}
