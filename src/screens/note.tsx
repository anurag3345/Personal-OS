import { findByTitle, isOpen, linksToMarkdown, noteSchema, relatedNotes, type EntityPatch, type Note } from '@/shared';
import { Archive, ArchiveRestore, ArrowLeft, Bold, Code, Heading2, Italic, Link2, List, ListChecks, Pin, PinOff, Trash2, Undo2, type LucideIcon } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import Markdown from 'react-markdown';
import { Link, useNavigate, useParams } from 'react-router';
import remarkGfm from 'remark-gfm';
import { toast } from 'sonner';
import { Card, Empty, Page } from '@/components/page';
import { ProjectOptions } from '@/components/project-form';
import { DeleteForever, moveToTrash } from '@/components/trash';
import { Button } from '@/components/ui/button';
import { Field, Input, Label, Select, Textarea } from '@/components/ui/fields';
import { Segmented } from '@/components/ui/segmented';
import { messageOf } from '@/lib/utils';
import { addNote, addTask, changeNote, parseTags, useNotes, useProjects, useTasks, type Notes } from '@/records';
import { useWorkspace } from '@/workspace';
import { TaskRow } from './tasks';

export function NotePage() {
  const { id } = useParams();
  const data = useNotes();
  if (!data) return null;
  const note = [...data.notes, ...data.archived, ...data.trash].find((n) => n.id === id);
  if (!note) {
    return (
      <Page title="Mind Space">
        <Empty action={<Button asChild variant="outline"><Link to="/mind-space">All notes</Link></Button>}>This note is not on this device. If you made it on another one, wait for it to sync.</Empty>
      </Page>
    );
  }
  return <Editor key={note.id} note={note} data={data} />;
}

const SAVE_AFTER = 1200;

function Editor({ note, data }: { note: Note; data: Notes }) {
  const { db } = useWorkspace();
  const navigate = useNavigate();
  const [mode, setMode] = useState<'write' | 'read'>(note.body ? 'read' : 'write');
  const [draft, setDraft] = useState<{ title?: string; body?: string; tags?: string }>({});
  const [problem, setProblem] = useState('');
  const area = useRef<HTMLTextAreaElement>(null);
  const title = draft.title ?? note.title;
  const body = draft.body ?? note.body;
  const tags = draft.tags ?? note.tags.join(', ');
  const tasks = useTasks()?.filter((t) => t.note_id === note.id) ?? [];
  const projects = useProjects()?.projects ?? [];

  const latest = useRef({ note, draft });
  useEffect(() => {
    latest.current = { note, draft };
  });
  const flush = useCallback(async () => {
    const { note: saved, draft: edits } = latest.current;
    const patch: EntityPatch<'notes'> = {};
    if (edits.title?.trim() && edits.title.trim() !== saved.title) patch.title = edits.title.trim();
    if (edits.body !== undefined && edits.body !== saved.body) patch.body = edits.body;
    if (edits.tags !== undefined && parseTags(edits.tags).join() !== saved.tags.join()) patch.tags = parseTags(edits.tags);
    if (Object.keys(patch).length === 0) return;
    const checked = noteSchema.partial().safeParse(patch);
    if (!checked.success) return setProblem(checked.error.issues[0]!.message);
    try {
      await changeNote(db, saved, patch);
      setProblem('');
      // Anything typed since then stays, and saves next.
      setDraft((now) => Object.fromEntries(Object.entries(now).filter(([key, value]) => value !== edits[key as keyof typeof edits])));
    } catch (error) {
      setProblem(messageOf(error));
    }
  }, [db]);

  // Titles wait until you leave the field: every rename also updates the notes that link here.
  useEffect(() => {
    if (draft.body === undefined) return;
    const timer = setTimeout(() => void flush(), SAVE_AFTER);
    return () => clearTimeout(timer);
  }, [draft.body, flush]);
  useEffect(() => {
    const leave = () => void flush();
    window.addEventListener('pagehide', leave);
    return () => {
      window.removeEventListener('pagehide', leave);
      leave();
    };
  }, [flush]);

  async function change(patch: EntityPatch<'notes'>, message: string, undo?: EntityPatch<'notes'>) {
    await flush();
    await changeNote(db, note, patch);
    toast.success(message, undo && { action: { label: 'Undo', onClick: () => void changeNote(db, note, undo) } });
  }

  /** Puts text around the selection, or at the start of its line. */
  function insert(before: string, after = '', line = false) {
    const field = area.current;
    if (!field) return;
    const { selectionStart: start, selectionEnd: end } = field;
    const from = line ? body.lastIndexOf('\n', start - 1) + 1 : start;
    setDraft({ ...draft, body: body.slice(0, from) + before + body.slice(from, end) + after + body.slice(end) });
    const cursor = end + before.length;
    requestAnimationFrame(() => {
      field.focus();
      field.setSelectionRange(cursor, cursor);
    });
  }

  async function openTitle(wanted: string) {
    await flush();
    const target = findByTitle([...data.notes, ...data.archived], wanted) ?? (await addNote(db, { title: wanted }));
    void navigate(`/mind-space/${target.id}`);
  }

  const now = () => new Date().toISOString();
  const status = problem || (Object.keys(draft).length > 0 ? 'Saving…' : 'Saved');
  return (
    <Page
      wide
      title={note.title}
      actions={
        <div className="flex flex-wrap items-center gap-1">
          {note.deleted_at ? (
            <>
              <Button variant="outline" onClick={() => void change({ deleted_at: null }, 'Restored')}><Undo2 /> Restore</Button>
              <DeleteForever entity="notes" ids={[note.id]} title={`Delete “${note.title}” forever?`} onDone={() => void navigate('/mind-space?view=list')} trigger={<Button variant="destructive"><Trash2 /> Delete forever</Button>} />
            </>
          ) : (
            <>
              <Tool icon={note.pinned ? PinOff : Pin} label={note.pinned ? 'Unpin' : 'Pin'} onClick={() => void change({ pinned: !note.pinned }, note.pinned ? 'Unpinned' : 'Pinned')} />
              {note.archived_at
                ? <Tool icon={ArchiveRestore} label="Move out of Archived" onClick={() => void change({ archived_at: null }, 'Moved to Notes')} />
                : <Tool icon={Archive} label="Archive" onClick={() => void change({ archived_at: now() }, 'Archived', { archived_at: null })} />}
              <Button variant="destructive" onClick={() => void flush().then(() => moveToTrash(db, 'notes', note.id)).then(() => navigate('/mind-space'))}><Trash2 /> Delete</Button>
            </>
          )}
        </div>
      }
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Button asChild variant="ghost" size="sm" className="-ml-3 text-muted-foreground"><Link to={`/mind-space?note=${note.id}`}><ArrowLeft /> All notes</Link></Button>
        <div className="flex items-center gap-4">
          <p role="status" className={problem ? 'text-sm text-destructive' : 'text-sm text-muted-foreground'}>{status}</p>
          <Segmented label="Mode" value={mode} onChange={setMode} options={[{ value: 'write', label: 'Write' }, { value: 'read', label: 'Read' }]} />
        </div>
      </div>
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <Card className="grid min-w-0 gap-4 sm:p-7">
          {mode === 'write' ? (
            <>
              <Input aria-label="Title" className="h-auto border-none bg-transparent px-0 font-head text-2xl font-semibold md:text-2xl" value={title} maxLength={200} autoFocus={note.title === 'Untitled note'} onFocus={(event) => note.title === 'Untitled note' && event.target.select()} onChange={(event) => setDraft({ ...draft, title: event.target.value })} onBlur={() => (title.trim() ? void flush() : setDraft({ ...draft, title: undefined }))} />
              <div role="group" aria-label="Formatting" className="-ml-2 flex flex-wrap">
                <Tool icon={Heading2} label="Heading" onClick={() => insert('## ', '', true)} />
                <Tool icon={Bold} label="Bold" onClick={() => insert('**', '**')} />
                <Tool icon={Italic} label="Italic" onClick={() => insert('_', '_')} />
                <Tool icon={List} label="List" onClick={() => insert('- ', '', true)} />
                <Tool icon={ListChecks} label="Checklist" onClick={() => insert('- [ ] ', '', true)} />
                <Tool icon={Code} label="Code" onClick={() => insert('`', '`')} />
                <Tool icon={Link2} label="Link to a note" onClick={() => insert('[[', '')} />
              </div>
              <div className="relative">
                <Textarea ref={area} aria-label="Note" placeholder="Write in Markdown. Type [[ to link to another note." className="min-h-[46dvh] border-none bg-transparent px-0 leading-relaxed" value={body} maxLength={100_000} onChange={(event) => setDraft({ ...draft, body: event.target.value })} onBlur={() => void flush()} />
                <LinkChoices area={area} body={body} notes={data.notes.filter((n) => n.id !== note.id)} choose={(next, cursor) => {
                  setDraft({ ...draft, body: next });
                  requestAnimationFrame(() => {
                    area.current?.focus();
                    area.current?.setSelectionRange(cursor, cursor);
                  });
                }} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="note-tags">Tags</Label>
                <Input id="note-tags" autoComplete="off" placeholder="ideas, reading" value={tags} onChange={(event) => setDraft({ ...draft, tags: event.target.value })} onBlur={() => void flush()} />
              </div>
            </>
          ) : (
            <article className="prose-note max-w-prose">
              <h1>{title}</h1>
              {body.trim() ? (
                <Markdown
                  remarkPlugins={[remarkGfm]}
                  components={{
                    a: ({ href = '', children }) => {
                      const wanted = href.startsWith('#note=') ? decodeURIComponent(href.slice(6)) : null;
                      if (wanted === null) return <a href={href} target="_blank" rel="noreferrer">{children}</a>;
                      const known = findByTitle([...data.notes, ...data.archived], wanted);
                      return <a href={known ? `/mind-space/${known.id}` : '#'} title={known ? undefined : 'Create this note'} className={known ? undefined : 'text-muted-foreground decoration-dashed'} onClick={(event) => {
                        event.preventDefault();
                        void openTitle(wanted);
                      }}>{children}</a>;
                    },
                  }}
                >
                  {linksToMarkdown(body)}
                </Markdown>
              ) : <p className="text-muted-foreground">This note is empty. Choose Write to start.</p>}
            </article>
          )}
        </Card>
        <Connections note={note} data={data}>
          {projects.length > 0 && (
            <Field label="Project">
              {(props) => <Select {...props} value={note.project_id ?? ''} onChange={(event) => void changeNote(db, note, { project_id: event.target.value || null }).catch((error) => toast.error(messageOf(error)))}><ProjectOptions projects={projects} chosen={note.project_id} /></Select>}
            </Field>
          )}
          <section>
            <h2 className="mb-1">Tasks</h2>
            {tasks.length > 0 && <ul className="divide-y">{tasks.sort((a, b) => Number(isOpen(b)) - Number(isOpen(a))).map((task) => <TaskRow key={task.id} task={task} />)}</ul>}
            <NewTask add={(name) => addTask(db, { title: name, note_id: note.id, project_id: note.project_id ?? null })} />
          </section>
        </Connections>
      </div>
    </Page>
  );
}

function Tool({ icon: Icon, label, onClick }: { icon: LucideIcon; label: string; onClick: () => void }) {
  return <Button variant="ghost" size="icon" aria-label={label} title={label} onClick={onClick}><Icon /></Button>;
}

function NewTask({ add }: { add: (title: string) => Promise<unknown> }) {
  const [title, setTitle] = useState('');
  return (
    <form className="mt-2 flex gap-2" onSubmit={(event) => {
      event.preventDefault();
      if (!title.trim()) return;
      add(title).then(() => setTitle(''), (error) => void toast.error(messageOf(error)));
    }}>
      <Input aria-label="New task from this note" autoComplete="off" placeholder="Add a task" maxLength={200} value={title} onChange={(event) => setTitle(event.target.value)} />
      <Button type="submit" variant="outline" disabled={!title.trim()}>Add</Button>
    </form>
  );
}

/** Notes to choose from while a [[ link is being typed. */
function LinkChoices({ area, body, notes, choose }: { area: { current: HTMLTextAreaElement | null }; body: string; notes: Note[]; choose: (body: string, cursor: number) => void }) {
  const [cursor, setCursor] = useState(0);
  useEffect(() => {
    const onChange = () => setCursor(area.current?.selectionStart ?? 0);
    document.addEventListener('selectionchange', onChange);
    onChange();
    return () => document.removeEventListener('selectionchange', onChange);
  }, [area, body]);
  const typed = /\[\[([^[\]\n]*)$/.exec(body.slice(0, cursor))?.[1];
  if (typed === undefined) return null;
  const found = notes.filter((n) => n.title.toLowerCase().includes(typed.trim().toLowerCase())).slice(0, 6);
  const titles = [...found.map((n) => n.title), ...(typed.trim() && !findByTitle(found, typed) ? [typed.trim()] : [])];
  if (titles.length === 0) return null;
  return (
    <ul aria-label="Link to" className="sticky bottom-4 mt-2 grid w-full max-w-sm rounded-md border bg-popover p-1 shadow-lg shadow-black/20">
      {titles.map((title, i) => (
        <li key={title}>
          <button type="button" className="w-full truncate rounded-sm px-3 py-1.5 text-left hover:bg-muted" onMouseDown={(event) => event.preventDefault()} onClick={() => {
            const start = cursor - typed.length;
            const rest = body.slice(cursor).replace(/^\]\]/, '');
            choose(`${body.slice(0, start)}${title}]]${rest}`, start + title.length + 2);
          }}>
            {title}{i >= found.length && <span className="text-muted-foreground"> (new note)</span>}
          </button>
        </li>
      ))}
    </ul>
  );
}

function Connections({ note, data, children }: { note: Note; data: Notes; children: ReactNode }) {
  const pick = (ids?: Set<string>) => data.notes.filter((n) => ids?.has(n.id));
  const lists = [
    ['Referenced in', pick(data.graph.back.get(note.id))],
    ['Links to', pick(data.graph.out.get(note.id))],
    ['Shares tags with', data.graph.out.has(note.id) ? relatedNotes(note, data.notes, data.graph) : []],
  ] as const;
  return (
    <Card className="grid gap-6">
      {children}
      {lists.filter(([, list]) => list.length > 0).map(([name, list]) => (
        <section key={name}>
          <h2 className="mb-1">{name}</h2>
          <ul className="-mx-2">{list.map((n) => <li key={n.id}><Link className="block truncate rounded-md px-2 py-1.5 text-muted-foreground hover:bg-muted hover:text-foreground" to={`/mind-space/${n.id}`}>{n.title}</Link></li>)}</ul>
        </section>
      ))}
    </Card>
  );
}
