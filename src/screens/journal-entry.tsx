import { journalSchema, type EntityPatch, type JournalEntry } from '@/shared';
import { ArrowLeft, Star, Trash2, Undo2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import Markdown from 'react-markdown';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import remarkGfm from 'remark-gfm';
import { save } from '@/data';
import { Card, Empty, Page } from '@/components/page';
import { DeleteForever, moveToTrash, restore } from '@/components/trash';
import { Button } from '@/components/ui/button';
import { Field, Input, Textarea } from '@/components/ui/fields';
import { Segmented } from '@/components/ui/segmented';
import { moods } from '@/lib/journal-view';
import { changed, cn, messageOf } from '@/lib/utils';
import { parseTags, useJournal } from '@/records';
import { useToday, useWorkspace } from '@/workspace';

type Fields = Pick<JournalEntry, 'day' | 'title' | 'body' | 'mood' | 'tags' | 'important'>;
const SAVE_AFTER = 1200;
/** Questions to write from. Each one becomes a heading in the entry. */
const prompts = ['What went well?', 'What was hard?', 'What am I grateful for?', 'What did I learn?', 'A memory to keep'];

export function JournalEntryPage() {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const today = useToday();
  const journal = useJournal();
  if (!journal) return null;
  const entry = [...journal.entries, ...journal.trash].find((e) => e.id === id);
  const wanted = journalSchema.shape.day.safeParse(params.get('day')).data;
  if (!entry && !wanted) {
    return (
      <Page title="Journal">
        <Empty action={<Button asChild variant="outline"><Link to="/journal">All entries</Link></Button>}>This entry is not on this device. If you wrote it on another one, wait for it to sync.</Empty>
      </Page>
    );
  }
  return <Editor key={id} id={id} entry={entry} start={wanted ?? today} />;
}

function Editor({ id, entry, start }: { id: string; entry?: JournalEntry; start: string }) {
  const { db } = useWorkspace();
  const navigate = useNavigate();
  const [mode, setMode] = useState<'write' | 'read'>(entry?.body ? 'read' : 'write');
  const [draft, setDraft] = useState<Partial<Fields>>({});
  const [tagText, setTagText] = useState(entry?.tags.join(', ') ?? '');
  const [problem, setProblem] = useState('');
  const area = useRef<HTMLTextAreaElement>(null);
  const blank: Fields = { day: start, title: '', body: '', mood: null, tags: [], important: false };
  const saved: Fields = entry ?? blank;
  const values: Fields = { ...saved, ...draft };
  const unsaved = Object.keys(changed(draft, saved)).length > 0;

  // What reached the database is no longer a draft, so a change from another device can show.
  const [seen, setSeen] = useState(entry);
  if (entry !== seen) {
    setSeen(entry);
    setDraft(changed(draft, saved));
  }

  const latest = useRef({ draft, blank });
  useEffect(() => {
    latest.current = { draft, blank };
  });
  const flush = useCallback(async () => {
    const { draft: edits, blank: empty } = latest.current;
    const checked = journalSchema.partial().safeParse(edits);
    if (!checked.success) return setProblem(checked.error.issues[0]!.message);
    try {
      // The screen can be a moment behind, so compare with what is stored.
      const stored = await db.journal_entries.get(id);
      const patch: EntityPatch<'journal_entries'> = changed(edits, stored ?? empty);
      if (stored ? Object.keys(patch).length > 0 : patch.title || patch.body || patch.mood || patch.tags) {
        await save(db, 'journal_entries', id, stored ? patch : { ...empty, ...patch, deleted_at: null });
      }
      setProblem('');
    } catch (error) {
      setProblem(messageOf(error));
    }
  }, [db, id]);
  useEffect(() => {
    if (Object.keys(draft).length === 0) return;
    const timer = setTimeout(() => void flush(), SAVE_AFTER);
    return () => clearTimeout(timer);
  }, [draft, flush]);
  useEffect(() => {
    const leave = () => void flush();
    window.addEventListener('pagehide', leave);
    return () => {
      window.removeEventListener('pagehide', leave);
      leave();
    };
  }, [flush]);

  const change = (patch: Partial<Fields>) => setDraft((now) => ({ ...now, ...patch }));
  const ask = (question: string) => {
    const body = `${values.body.trimEnd()}${values.body.trim() ? '\n\n' : ''}## ${question}\n`;
    // The text has to be there first, so the cursor can go after it before the next key.
    flushSync(() => change({ body }));
    area.current?.focus();
    area.current?.setSelectionRange(body.length, body.length);
  };
  const date = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(values.day));
  const status = problem || (unsaved ? (entry || values.title || values.body || values.mood || values.tags.length ? 'Saving…' : 'Not saved yet') : entry ? 'Saved' : 'Not saved yet');

  return (
    <Page
      wide
      title={date}
      subtitle="Journal"
      actions={entry && (entry.deleted_at ? (
        <>
          <Button variant="outline" onClick={() => void restore(db, 'journal_entries', id)}><Undo2 /> Restore</Button>
          <DeleteForever entity="journal_entries" ids={[id]} title="Delete this entry forever?" onDone={() => void navigate('/journal?view=trash')} trigger={<Button variant="destructive"><Trash2 /> Delete forever</Button>} />
        </>
      ) : <Button variant="destructive" onClick={() => void flush().then(() => moveToTrash(db, 'journal_entries', id)).then(() => navigate('/journal'))}><Trash2 /> Delete</Button>)}
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Button asChild variant="ghost" size="sm" className="-ml-3 text-muted-foreground"><Link to="/journal"><ArrowLeft /> All entries</Link></Button>
        <div className="flex items-center gap-4">
          <p role="status" className={cn('text-sm', problem ? 'text-destructive' : 'text-muted-foreground')}>{status}</p>
          <Segmented label="Mode" value={mode} onChange={setMode} options={[{ value: 'write', label: 'Write' }, { value: 'read', label: 'Read' }]} />
        </div>
      </div>
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <Card className="grid min-w-0 gap-4 sm:p-7">
          {mode === 'write' ? (
            <>
              <Input aria-label="Title" placeholder="Title, if you want one" autoComplete="off" className="h-auto border-none bg-transparent px-0 font-head text-2xl font-semibold md:text-2xl" value={values.title} maxLength={200} onChange={(event) => change({ title: event.target.value })} onBlur={() => void flush()} />
              <Textarea ref={area} aria-label="Entry" autoFocus placeholder="Write freely. Nobody else sees this." className="min-h-[46dvh] border-none bg-transparent px-0 leading-relaxed" value={values.body} maxLength={100_000} onChange={(event) => change({ body: event.target.value })} onBlur={() => void flush()} />
              <div role="group" aria-label="Questions to write from" className="flex flex-wrap gap-2">
                {prompts.filter((q) => !values.body.includes(`## ${q}`)).map((question) => <Button key={question} variant="outline" size="sm" onClick={() => ask(question)}>{question}</Button>)}
              </div>
            </>
          ) : (
            <article className="prose-note max-w-prose">
              {values.title && <h2 className="text-[1.35rem]!">{values.title}</h2>}
              {values.body.trim() ? <Markdown remarkPlugins={[remarkGfm]} components={{ a: ({ href, children }) => <a href={href} target="_blank" rel="noreferrer">{children}</a> }}>{values.body}</Markdown> : <p className="text-muted-foreground">Nothing written yet. Choose Write to start.</p>}
            </article>
          )}
        </Card>
        <Card className="grid gap-5">
          <fieldset className="min-w-0">
            <legend className="mb-1.5 text-sm font-medium">Mood</legend>
            <div className="grid grid-cols-5 gap-1.5">
              {moods.map(({ value, name, icon: Icon, tone }) => (
                <button key={value} type="button" aria-pressed={values.mood === value} onClick={() => change({ mood: values.mood === value ? null : value })} className={cn('grid justify-items-center gap-1 rounded-md bg-muted py-2 text-[13px]', values.mood === value && [tone, 'bg-card font-medium ring-2 ring-foreground'])}>
                  <Icon aria-hidden className="size-5" />{name}
                </button>
              ))}
            </div>
          </fieldset>
          <Field label="Date" error={values.day ? undefined : 'Choose a date'}>
            {(props) => <Input type="date" {...props} value={values.day} onChange={(event) => event.target.value && change({ day: event.target.value })} />}
          </Field>
          <Field label="Tags">
            {(props) => <Input autoComplete="off" placeholder="family, travel" {...props} value={tagText} onChange={(event) => {
              setTagText(event.target.value);
              change({ tags: parseTags(event.target.value) });
            }} onBlur={() => void flush()} />}
          </Field>
          <button type="button" aria-pressed={values.important} onClick={() => change({ important: !values.important })} className={cn('flex items-center gap-3 rounded-md bg-muted px-4 py-3 text-left', values.important && 'tone-butter bg-card')}>
            <Star aria-hidden className={cn('size-5 shrink-0', values.important && 'fill-current text-[var(--hue-yellow)]')} />
            <span><span className="block font-medium">A moment to remember</span><span className="block text-[13px] text-muted-foreground">Shows on your life timeline</span></span>
          </button>
        </Card>
      </div>
    </Page>
  );
}
