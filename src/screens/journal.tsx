import { addDays, addMonths, entryTitle, moments, weekStart, type JournalEntry, type Moment } from '@/shared';
import { CalendarDays, ChevronLeft, ChevronRight, Folder, NotebookPen, Plus, Search, Star, Target, Trash2, Undo2, type LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { Card, Empty, Page } from '@/components/page';
import { DeleteForever, EmptyTrash, moveToTrash, restore } from '@/components/trash';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/fields';
import { Segmented } from '@/components/ui/segmented';
import { moodOf, moods, newEntryPath } from '@/lib/journal-view';
import { monthName } from '@/lib/money-view';
import { cn, plural } from '@/lib/utils';
import { useEvents, useGoals, useJournal, useProjects } from '@/records';
import { useUi } from '@/ui-state';
import { useToday, useWorkspace } from '@/workspace';

type View = 'entries' | 'timeline' | 'trash';
const show = (day: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...options }).format(new Date(day));
const longDay = (day: string) => show(day, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

export function JournalPage() {
  const navigate = useNavigate();
  const today = useToday();
  const [params, setParams] = useSearchParams();
  const journal = useJournal();
  if (!journal) return null;
  const view = (['timeline', 'trash'] as const).find((v) => v === params.get('view')) ?? 'entries';
  return (
    <Page wide title="Journal" actions={<Button variant="outline" onClick={() => void navigate(newEntryPath(today))}><Plus /> New entry</Button>}>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <Segmented<View> label="Show" value={view} onChange={(next) => setParams(next === 'entries' ? {} : { view: next }, { replace: true })} options={[{ value: 'entries', label: 'Entries' }, { value: 'timeline', label: 'Life timeline' }, { value: 'trash', label: 'Trash' }]} />
        {view === 'trash' && <EmptyTrash entity="journal_entries" ids={journal.trash.map((e) => e.id)} what={plural(journal.trash.length, 'entry', 'entries')} />}
      </div>
      {view === 'entries' && <Entries entries={journal.entries} today={today} />}
      {view === 'timeline' && <Timeline entries={journal.entries} today={today} />}
      {view === 'trash' && <Trash entries={journal.trash} />}
    </Page>
  );
}

const STEP = 30;

function Entries({ entries, today }: { entries: JournalEntry[]; today: string }) {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [mood, setMood] = useState(0);
  const [tag, setTag] = useState('');
  const [day, setDay] = useState<string | null>(null);
  const [limit, setLimit] = useState(STEP);
  const tags = [...new Set(entries.flatMap((e) => e.tags))].sort();
  const words = query.trim().toLowerCase();
  const found = entries.filter((e) => (!day || e.day === day) && (!mood || e.mood === mood) && (!tag || e.tags.includes(tag)) && (!words || [e.title, e.body, ...e.tags].some((text) => text.toLowerCase().includes(words))));
  const write = (on: string) => void navigate(newEntryPath(on));
  return (
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
      <div className="grid min-w-0 gap-4">
        {entries.length > 0 && (
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative min-w-48 flex-1">
              <Search aria-hidden className="absolute top-3.5 left-3.5 size-4 text-muted-foreground" />
              <Input type="search" aria-label="Search your journal" placeholder="Search your journal" className="bg-card pl-10" value={query} onChange={(event) => setQuery(event.target.value)} />
            </div>
            <Select aria-label="Mood" className="w-auto bg-card" value={mood} onChange={(event) => setMood(Number(event.target.value))}>
              <option value={0}>Any mood</option>
              {[...moods].reverse().map((m) => <option key={m.value} value={m.value}>{m.name}</option>)}
            </Select>
            {tags.length > 0 && (
              <Select aria-label="Tag" className="w-auto max-w-44 bg-card" value={tag} onChange={(event) => setTag(event.target.value)}>
                <option value="">All tags</option>
                {tags.map((t) => <option key={t} value={t}>#{t}</option>)}
              </Select>
            )}
          </div>
        )}
        {day && (
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="flex-1">{longDay(day)}</h2>
            <Button variant="outline" size="sm" onClick={() => write(day)}><Plus /> Write for this day</Button>
            <Button variant="ghost" size="sm" onClick={() => setDay(null)}>Show all days</Button>
          </div>
        )}
        {!day && !words && !mood && !tag && !entries.some((e) => e.day === today) && (
          <Card className="grid justify-items-start gap-3 tone-butter">
            <h2 className="text-xl">How is today going?</h2>
            <p className="text-muted-foreground">A line or two is enough. Entries can also have a mood and tags.</p>
            <Button onClick={() => write(today)}><NotebookPen /> Write about today</Button>
          </Card>
        )}
        {found.length === 0 && (entries.length > 0 || day) && <Card><Empty>{day && !words && !mood && !tag ? 'Nothing written for this day.' : 'No entries match.'}</Empty></Card>}
        <ul className="grid gap-4">{found.slice(0, limit).map((entry) => <EntryCard key={entry.id} entry={entry} />)}</ul>
        {found.length > limit && <Button variant="outline" className="justify-self-start" onClick={() => setLimit(limit + STEP)}>Show more</Button>}
      </div>
      <Month entries={entries} today={today} chosen={day} choose={(next) => setDay(next === day ? null : next)} />
    </div>
  );
}

function EntryCard({ entry }: { entry: JournalEntry }) {
  const { db } = useWorkspace();
  const mood = moodOf(entry.mood);
  const title = entryTitle(entry);
  const text = entry.body.replace(/^#+\s+/gm, '').trim();
  return (
    <li>
      <Card className="relative flex gap-4 transition-colors hover:bg-muted sm:gap-5">
        <p className="w-11 shrink-0 text-center"><span className="block text-2xl leading-tight font-medium">{Number(entry.day.slice(8))}</span><span className="block text-[13px] text-muted-foreground">{show(entry.day, { month: 'short' })}</span><span className="block text-[13px] text-muted-foreground">{entry.day.slice(0, 4)}</span></p>
        <div className="grid min-w-0 flex-1 gap-1.5">
          <h2 className="flex items-start gap-2 break-words"><Link to={`/journal/${entry.id}`} className="min-w-0 after:absolute after:inset-0 after:rounded-lg">{title}</Link>{entry.important && <Star aria-label="A moment to remember" className="mt-1 size-4 shrink-0 fill-current text-[var(--hue-yellow)]" />}</h2>
          {entry.title && text && <p className="line-clamp-3 text-muted-foreground">{text}</p>}
          {(mood || entry.tags.length > 0) && (
            <p className="flex flex-wrap items-center gap-2 text-[13px]">
              {mood && <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2.5 py-1', mood.tone, 'bg-card')}><mood.icon aria-hidden className="size-4" />{mood.name}</span>}
              {entry.tags.map((t) => <span key={t} className="text-muted-foreground">#{t}</span>)}
            </p>
          )}
        </div>
        <Button variant="ghost" size="icon" className="relative z-10 -mt-1 -mr-2 text-muted-foreground" aria-label={`Delete ${title}`} title="Delete" onClick={() => void moveToTrash(db, 'journal_entries', entry.id)}><Trash2 /></Button>
      </Card>
    </li>
  );
}

function Month({ entries, today, chosen, choose }: { entries: JournalEntry[]; today: string; chosen: string | null; choose: (day: string) => void }) {
  const { preferences: { week_start } } = useWorkspace();
  const [month, setMonth] = useState(today.slice(0, 7));
  const first = weekStart(`${month}-01`, week_start);
  const after = `${addMonths(month, 1)}-01`;
  const days = Array.from({ length: 42 }, (_, i) => addDays(first, i)).filter((_, i) => addDays(first, Math.floor(i / 7) * 7) < after);
  const written = new Map(entries.map((e) => [e.day, e.mood]));
  const count = entries.filter((e) => e.day.startsWith(month)).length;
  return (
    <Card aria-label="Calendar" className="max-xl:order-first">
      <div className="mb-2 flex items-center justify-between">
        <Button variant="ghost" size="icon" aria-label="Month before" onClick={() => setMonth(addMonths(month, -1))}><ChevronLeft /></Button>
        <h2 aria-live="polite">{monthName(month)}</h2>
        <Button variant="ghost" size="icon" aria-label="Month after" disabled={month >= today.slice(0, 7)} onClick={() => setMonth(addMonths(month, 1))}><ChevronRight /></Button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-sm">
        {days.slice(0, 7).map((day) => <span key={day} aria-hidden className="text-xs text-muted-foreground">{show(day, { weekday: 'narrow' })}</span>)}
        {days.map((day) => {
          if (!day.startsWith(month)) return <span key={day} />;
          const has = written.has(day);
          return (
            <button key={day} type="button" disabled={day > today} aria-pressed={day === chosen} aria-label={`${show(day, { day: 'numeric', month: 'long' })}, ${has ? 'written' : 'nothing written'}`} onClick={() => choose(day)} className={cn('mx-auto grid size-9 place-items-center rounded-full hover:ring-2 hover:ring-input disabled:opacity-40 disabled:hover:ring-0', has && 'bg-brand font-medium text-[#1f1a17]', day === today && 'ring-2 ring-foreground', day === chosen && 'bg-primary text-primary-foreground')}>
              {Number(day.slice(8))}
            </button>
          );
        })}
      </div>
      <p className="mt-3 text-sm text-muted-foreground">{count > 0 ? `${plural(count, 'entry', 'entries')} this month. ` : ''}Pick a day to read or write it.</p>
    </Card>
  );
}

const kinds: Record<Moment['kind'], { name: string; icon: LucideIcon; color: string }> = {
  project: { name: 'Project completed', icon: Folder, color: 'var(--hue-blue)' },
  goal: { name: 'Goal achieved', icon: Target, color: 'var(--hue-green)' },
  event: { name: 'Event', icon: CalendarDays, color: 'var(--hue-purple)' },
  entry: { name: 'Journal entry', icon: NotebookPen, color: 'var(--hue-orange)' },
};
type Grouping = 'day' | 'month' | 'year';

function Timeline({ entries, today }: { entries: JournalEntry[]; today: string }) {
  const { preferences: { timezone } } = useWorkspace();
  const { set } = useUi();
  const projects = useProjects()?.projects;
  const goals = useGoals()?.goals;
  const events = useEvents();
  const [by, setBy] = useState<Grouping>('month');
  if (!projects || !goals || !events) return null;
  const all = moments({ projects, goals, events, entries }, today, timezone);
  if (all.length === 0) {
    return <Card><Empty>Nothing here yet. Projects you complete and goals you achieve appear by themselves. To add an event or a journal entry, mark it as one to remember.</Empty></Card>;
  }
  const key = (m: Moment) => m.day.slice(0, { day: 10, month: 7, year: 4 }[by]);
  const name = (group: string) => (by === 'day' ? longDay(group) : by === 'month' ? monthName(group) : group);
  return (
    <div className="grid max-w-3xl gap-6">
      <Segmented<Grouping> label="Group by" className="justify-self-start" value={by} onChange={setBy} options={[{ value: 'day', label: 'By day' }, { value: 'month', label: 'By month' }, { value: 'year', label: 'By year' }]} />
      {[...new Set(all.map(key))].map((group) => (
        <section key={group} aria-label={name(group)}>
          <h2 className="mb-3 text-xl">{name(group)}</h2>
          <ol>
            {all.filter((m) => key(m) === group).map((moment) => {
              const { name: kind, icon: Icon, color } = kinds[moment.kind];
              const open = () => (moment.kind === 'event' ? set({ event: moment.item }) : set({ goal: goals.find((g) => g.id === moment.item.id) ?? null }));
              const to = moment.kind === 'project' ? `/projects/${moment.item.id}` : `/journal/${moment.item.id}`;
              const style = 'text-left font-medium break-words hover:underline';
              return (
                <li key={moment.key} className="group relative flex gap-4 pb-5">
                  <span aria-hidden className="absolute top-9 bottom-0 left-[17px] w-0.5 bg-border group-last:hidden" />
                  <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-card" style={{ color }}><Icon className="size-4.5" /></span>
                  <div className="min-w-0 pt-0.5">
                    {moment.kind === 'project' || moment.kind === 'entry' ? <Link to={to} className={style}>{moment.title}</Link> : <button type="button" className={style} onClick={open}>{moment.title}</button>}
                    <p className="text-sm text-muted-foreground">{kind}{by !== 'day' && `, ${show(moment.day, { day: 'numeric', month: 'long' })}`}</p>
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
      ))}
    </div>
  );
}

function Trash({ entries }: { entries: JournalEntry[] }) {
  const { db } = useWorkspace();
  if (entries.length === 0) return <Card><Empty>Trash is empty. Deleted entries stay here, so you can restore them.</Empty></Card>;
  return (
    <Card>
      <ul className="-my-2 divide-y">
        {entries.map((entry) => (
          <li key={entry.id} className="flex flex-wrap items-center gap-2 py-3">
            <div className="min-w-40 flex-1"><p className="break-words">{entryTitle(entry)}</p><p className="text-sm text-muted-foreground">{longDay(entry.day)}</p></div>
            <Button variant="outline" size="sm" onClick={() => void restore(db, 'journal_entries', entry.id)}><Undo2 /> Restore</Button>
            <DeleteForever entity="journal_entries" ids={[entry.id]} title={`Delete “${entryTitle(entry)}” forever?`} trigger={<Button variant="destructive" size="sm">Delete forever</Button>} />
          </li>
        ))}
      </ul>
    </Card>
  );
}
