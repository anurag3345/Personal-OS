import { save } from '@/data';
import { formatMoment, type Capture, type EntityPatch } from '@/shared';
import { Archive, ArchiveRestore, CircleCheck, FileText, Pencil, Trash2, Undo2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { messageOf } from '@/lib/utils';
import { addNote, addTask, splitTitle } from '@/records';
import { useWorkspace } from '@/workspace';
import { DeleteForever, moveToTrash } from './trash';
import { Button } from './ui/button';
import { Textarea } from './ui/fields';

export function CaptureItem({ capture }: { capture: Capture }) {
  const { db, preferences } = useWorkspace();
  const navigate = useNavigate();
  const [draft, setDraft] = useState<string | null>(null);

  async function change(patch: EntityPatch<'captures'>, done: string, undo?: EntityPatch<'captures'>) {
    try {
      await save(db, 'captures', capture.id, patch);
      toast.success(done, undo && { action: { label: 'Undo', onClick: () => void save(db, 'captures', capture.id, undo) } });
      return true;
    } catch (error) {
      toast.error(messageOf(error));
      return false;
    }
  }
  const now = () => new Date().toISOString();

  /** The capture is archived, not deleted, so nothing is lost. */
  async function convert(to: 'task' | 'note') {
    try {
      const { title, body } = splitTitle(capture.body);
      if (to === 'task' && body.length > 5000) throw new Error('This is too long for a task. Make a note instead.');
      const note = to === 'note' ? await addNote(db, { title, body }) : await addTask(db, { title, description: body }).then(() => null);
      await save(db, 'captures', capture.id, { archived_at: now() });
      toast.success(note ? 'Added to Mind Space' : 'Added to Tasks', { action: { label: 'Open', onClick: () => void navigate(note ? `/mind-space/${note.id}` : '/tasks') } });
    } catch (error) {
      toast.error(messageOf(error));
    }
  }

  if (draft !== null) {
    return (
      <li className="grid gap-2 py-3">
        <Textarea aria-label="Edit capture" autoFocus value={draft} maxLength={10_000} onChange={(event) => setDraft(event.target.value)} />
        <div className="flex justify-end gap-2">
          <Button variant="ghost" size="sm" onClick={() => setDraft(null)}>Cancel</Button>
          <Button size="sm" disabled={!draft.trim()} onClick={async () => {
            if (draft.trim() === capture.body || (await change({ body: draft }, 'Changes saved'))) setDraft(null);
          }}>
            Save changes
          </Button>
        </div>
      </li>
    );
  }

  return (
    <li className="group flex items-start gap-3 py-3">
      <div className="min-w-0 flex-1">
        <p className="max-w-prose break-words whitespace-pre-wrap">{capture.body}</p>
        <time dateTime={capture.captured_at} className="text-sm text-muted-foreground tabular-nums">
          {formatMoment(new Date(capture.captured_at), preferences)}
        </time>
      </div>
      <div className="flex shrink-0">
        {capture.deleted_at ? (
          <>
            <Action label="Restore" onClick={() => change({ deleted_at: null }, 'Restored')}><Undo2 /></Action>
            <DeleteForever entity="captures" ids={[capture.id]} title="Delete this capture forever?" trigger={<Button variant="ghost" size="icon" aria-label="Delete forever" title="Delete forever"><Trash2 /></Button>} />
          </>
        ) : (
          <>
            <div className="flex transition-opacity md:opacity-0 md:group-focus-within:opacity-100 md:group-hover:opacity-100">
            <Action label="Edit" onClick={() => setDraft(capture.body)}><Pencil /></Action>
            <Action label="Make a task" onClick={() => convert('task')}><CircleCheck /></Action>
            <Action label="Make a note" onClick={() => convert('note')}><FileText /></Action>
            {capture.archived_at ? (
              <Action label="Move to Inbox" onClick={() => change({ archived_at: null }, 'Moved to Inbox')}><ArchiveRestore /></Action>
            ) : (
              <Action label="Archive" onClick={() => change({ archived_at: now() }, 'Archived', { archived_at: null })}><Archive /></Action>
            )}
            </div>
            <Action label="Delete" onClick={() => void moveToTrash(db, 'captures', capture.id)}><Trash2 /></Action>
          </>
        )}
      </div>
    </li>
  );
}

function Action({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return <Button variant="ghost" size="icon" aria-label={label} title={label} onClick={onClick}>{children}</Button>;
}
