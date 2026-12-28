import { formatMoment, isOpen, relatedNotes, type Note } from '@/shared';
import { ArrowLeft, CircleCheck, Clock, FileText, Link2, Pin, Plus, Search, Trash2, Undo2 } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { NoteGraphView } from '@/components/note-graph';
import { Card, Empty, Page } from '@/components/page';
import { DeleteForever, EmptyTrash, moveToTrash, restore } from '@/components/trash';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/fields';
import { Segmented } from '@/components/ui/segmented';
import { cn, plural } from '@/lib/utils';
import { addNote, useNotes, useTasks, type Notes } from '@/records';
import { useNow, useWorkspace } from '@/workspace';

type Shelf = 'notes' | 'archived' | 'trash';
const hues = ['blue', 'green', 'yellow', 'purple', 'orange'].map((hue) => `var(--hue-${hue})`);
const GREY = 'var(--hue-grey)';

export function MindSpacePage() {
  const { db } = useWorkspace();
  const navigate = useNavigate();
  const now = useNow();
  const data = useNotes();
  const [params, setParams] = useSearchParams();
  const [shelf, setShelf] = useState<Shelf>('notes');
  const [query, setQuery] = useState('');
  const [tag, setTag] = useState('');
  const [days, setDays] = useState(0);

  // A tag keeps its colour: the five that were used first each have one, the rest share grey.
  const tags = useMemo(() => [...new Set([...(data?.notes ?? [])].sort((a, b) => a.created_at.localeCompare(b.created_at)).flatMap((n) => n.tags))], [data]);
  if (!data) return null;
  const view = params.get('view') === 'list' ? 'list' : 'graph';
  const selected = data.notes.find((n) => n.id === params.get('note')) ?? null;
  const update = (changes: Record<string, string | null>) => setParams((current) => {
    const next = new URLSearchParams(current);
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    return next;
  }, { replace: true });

  const words = query.trim().toLowerCase();
  const since = days ? new Date(now.getTime() - days * 86_400_000).toISOString() : '';
  const fits = (n: Note) => (!words || [n.title, n.body, ...n.tags].some((t) => t.toLowerCase().includes(words))) && (!tag || n.tags.includes(tag)) && n.updated_at >= since;
  const source = view === 'graph' ? data.notes : data[shelf];
  const found = source.filter(fits);
  const colorOf = (note: Note) => hues[tags.indexOf(note.tags[0] ?? '')] ?? GREY;
  const create = async () => void navigate(`/mind-space/${(await addNote(db, { title: 'Untitled note' })).id}`);

  return (
    <Page wide title="Mind Space" actions={<Button variant="outline" onClick={() => void create()}><Plus /> New note</Button>}>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <Segmented label="View" value={view} onChange={(next) => update({ view: next === 'list' ? 'list' : null })} options={[{ value: 'graph', label: 'Graph' }, { value: 'list', label: 'Notes' }]} />
        <div className="relative min-w-48 flex-1 sm:max-w-96">
          <Search aria-hidden className="absolute top-3.5 left-3.5 size-4 text-muted-foreground" />
          <Input type="search" aria-label="Search notes" placeholder="Search titles, text and tags" className="bg-card pl-10" value={query} onChange={(event) => setQuery(event.target.value)} />
        </div>
        {tags.length > 0 && (
          <Select aria-label="Tag" className="w-auto max-w-44 bg-card" value={tag} onChange={(event) => setTag(event.target.value)}>
            <option value="">All tags</option>
            {[...tags].sort().map((t) => <option key={t} value={t}>#{t}</option>)}
          </Select>
        )}
        <Select aria-label="Edited" className="w-auto bg-card" value={days} onChange={(event) => setDays(Number(event.target.value))}>
          <option value={0}>All time</option>
          <option value={7}>Last 7 days</option>
          <option value={30}>Last 30 days</option>
          <option value={90}>Last 90 days</option>
        </Select>
        {view === 'list' && <Segmented label="Show" value={shelf} onChange={setShelf} options={[{ value: 'notes', label: 'Notes' }, { value: 'archived', label: 'Archived' }, { value: 'trash', label: 'Trash' }]} />}
        {view === 'list' && shelf === 'trash' && <EmptyTrash entity="notes" ids={data.trash.map((n) => n.id)} what={plural(data.trash.length, 'note')} />}
        {(words || tag || days > 0) && <p role="status" className="text-sm text-muted-foreground">{found.length} of {plural(source.length, 'note')}</p>}
      </div>

      {view === 'list' ? (
        found.length === 0
          ? <Card><NothingHere filtered={source.length > 0} shelf={shelf} create={create} /></Card>
          : <NoteCards notes={found} graph={data.graph} colorOf={colorOf} />
      ) : data.notes.length === 0 ? (
        <Card><NothingHere filtered={false} shelf="notes" create={create} /></Card>
      ) : (
        <div className="grid gap-4 lg:h-[calc(100dvh-13.5rem)] lg:min-h-[480px] lg:grid-cols-[300px_minmax(0,1fr)]">
          <Card className="overflow-y-auto max-lg:order-last">
            {selected ? (
              <NoteSummary note={selected} data={data} select={(id) => update({ note: id })} />
            ) : (
              <>
                <h2>All notes</h2>
                <ul className="-mx-2 mt-3 grid gap-0.5">
                  {found.map((note) => (
                    <li key={note.id} className="flex items-center gap-1">
                      <button type="button" onClick={() => update({ note: note.id })} className="flex min-w-0 flex-1 items-center gap-2.5 rounded-md px-2 py-1.5 text-left hover:bg-muted">
                        <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ background: colorOf(note) }} /><span className="truncate">{note.title}</span>
                      </button>
                      <DeleteNote note={note} />
                    </li>
                  ))}
                </ul>
                {found.length === 0 && <p className="text-muted-foreground">No notes match.</p>}
              </>
            )}
          </Card>
          <div className="relative max-lg:h-[62dvh]">
            <NoteGraphView notes={data.notes} graph={data.graph} matches={new Set(found.map((n) => n.id))} selected={selected?.id ?? null} onSelect={(id) => update({ note: id })} onOpen={(id) => void navigate(`/mind-space/${id}`)} colorOf={colorOf} />
            {tags.length > 0 && (
              <ul aria-label="Colours" className="pointer-events-none absolute bottom-3 left-4 flex max-w-[80%] flex-wrap gap-x-4 gap-y-1 text-[13px] text-muted-foreground">
                {tags.slice(0, hues.length).map((t, i) => <li key={t} className="flex items-center gap-1.5"><span aria-hidden className="size-2.5 rounded-full" style={{ background: hues[i] }} />#{t}</li>)}
                <li className="flex items-center gap-1.5"><span aria-hidden className="size-2.5 rounded-full" style={{ background: GREY }} />Other</li>
              </ul>
            )}
          </div>
        </div>
      )}
    </Page>
  );
}

function NothingHere({ filtered, shelf, create }: { filtered: boolean; shelf: Shelf; create: () => void }) {
  if (filtered) return <Empty>No notes match.</Empty>;
  if (shelf === 'archived') return <Empty>Nothing archived.</Empty>;
  if (shelf === 'trash') return <Empty>Trash is empty. Deleted notes stay here, so you can restore them.</Empty>;
  return <Empty action={<Button onClick={create}><Plus /> New note</Button>}>No notes yet. Write one, then type [[ in it to link to another. Linked notes show up as a graph here.</Empty>;
}

/** What a note is about and connected to, without opening it. */
function NoteSummary({ note, data, select }: { note: Note; data: Notes; select: (id: string | null) => void }) {
  const { db, preferences } = useWorkspace();
  const navigate = useNavigate();
  const tasks = useTasks()?.filter((t) => t.note_id === note.id && isOpen(t)).length ?? 0;
  const pick = (ids?: Set<string>) => data.notes.filter((n) => ids?.has(n.id));
  const back = pick(data.graph.back.get(note.id));
  const out = pick(data.graph.out.get(note.id));
  const related = relatedNotes(note, data.notes, data.graph);
  return (
    <div className="grid gap-4">
      <Button variant="ghost" size="sm" className="-ml-3 justify-self-start text-muted-foreground" onClick={() => select(null)}><ArrowLeft /> All notes</Button>
      <h2 className="text-xl break-words">{note.title}</h2>
      {note.tags.length > 0 && <Tags tags={note.tags} />}
      <ul className="grid gap-2 text-sm text-muted-foreground [&_svg]:size-4">
        <Line icon={<CircleCheck />}>{plural(tasks, 'open task')}</Line>
        <Line icon={<FileText />}>Referenced in {plural(back.length, 'note')}</Line>
        <Line icon={<Link2 />}>Links to {plural(out.length, 'other note')}</Line>
        <Line icon={<Clock />}>Edited {formatMoment(new Date(note.updated_at), preferences)}</Line>
      </ul>
      <div className="flex gap-2">
        <Button className="flex-1" onClick={() => void navigate(`/mind-space/${note.id}`)}>Open note</Button>
        <Button variant="destructive" onClick={() => void moveToTrash(db, 'notes', note.id).then(() => select(null))}><Trash2 /> Delete</Button>
      </div>
      {([['Links to', out], ['Referenced in', back], ['Shares tags with', related]] as const).filter(([, list]) => list.length > 0).map(([name, list]) => (
        <section key={name}>
          <h3 className="mb-1 text-sm font-medium">{name}</h3>
          <ul className="-mx-2">{list.map((n) => <li key={n.id}><button type="button" className="w-full truncate rounded-md px-2 py-1 text-left text-sm text-muted-foreground hover:bg-muted hover:text-foreground" onClick={() => select(n.id)}>{n.title}</button></li>)}</ul>
        </section>
      ))}
    </div>
  );
}

function DeleteNote({ note }: { note: Note }) {
  const { db } = useWorkspace();
  return <Button variant="ghost" size="icon" aria-label={`Delete ${note.title}`} title="Delete" onClick={() => void moveToTrash(db, 'notes', note.id)}><Trash2 /></Button>;
}

function Line({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return <li className="flex items-center gap-2.5">{icon}<span>{children}</span></li>;
}

export function Tags({ tags }: { tags: string[] }) {
  return <ul aria-label="Tags" className="flex flex-wrap gap-1.5">{tags.map((tag) => <li key={tag} className="rounded-full bg-muted px-2.5 py-0.5 text-[13px]">#{tag}</li>)}</ul>;
}

function NoteCards({ notes, graph, colorOf }: { notes: Note[]; graph: Notes['graph']; colorOf: (note: Note) => string }) {
  const { db, preferences } = useWorkspace();
  const navigate = useNavigate();
  const sorted = [...notes.filter((n) => n.pinned), ...notes.filter((n) => !n.pinned)];
  return (
    <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {sorted.map((note) => {
        const links = (graph.out.get(note.id)?.size ?? 0) + (graph.back.get(note.id)?.size ?? 0);
        return (
          <li key={note.id} className="relative flex min-w-0 flex-col gap-3 rounded-lg bg-card p-5 hover:bg-muted">
            <h2 className="flex items-start gap-2.5">
              <span aria-hidden className="mt-1.5 size-2.5 shrink-0 rounded-full" style={{ background: colorOf(note) }} />
              <button type="button" className="min-w-0 flex-1 text-left break-words after:absolute after:inset-0 after:rounded-lg" onClick={() => void navigate(`/mind-space/${note.id}`)}>{note.title}</button>
              {note.pinned && <Pin aria-label="Pinned" className="mt-1 size-4 shrink-0 text-muted-foreground" />}
            </h2>
            <p className={cn('line-clamp-3 text-sm break-words text-muted-foreground')}>{note.body.replaceAll(/\[\[|\]\]|[#*`>]/g, '').slice(0, 300) || 'Empty'}</p>
            {note.tags.length > 0 && <Tags tags={note.tags} />}
            <div className="mt-auto -mr-2 -mb-2 flex items-center">
              <p className="flex-1 text-[13px] text-muted-foreground">{formatMoment(new Date(note.updated_at), preferences)}{links > 0 && `, ${plural(links, 'link')}`}</p>
              {/* Above the button that covers the card. */}
              <div className="relative z-10 flex">
                {note.deleted_at ? (
                  <>
                    <Button variant="ghost" size="icon" aria-label={`Restore ${note.title}`} title="Restore" onClick={() => void restore(db, 'notes', note.id)}><Undo2 /></Button>
                    <DeleteForever entity="notes" ids={[note.id]} title={`Delete “${note.title}” forever?`} trigger={<Button variant="ghost" size="icon" aria-label={`Delete ${note.title} forever`} title="Delete forever"><Trash2 /></Button>} />
                  </>
                ) : <DeleteNote note={note} />}
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
