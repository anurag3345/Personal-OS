import { purge, save, type LocalDb } from '@/data';
import type { PurgeableEntity } from '@/shared';
import { Trash2 } from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { toast } from 'sonner';
import { messageOf } from '@/lib/utils';
import { useWorkspace } from '@/workspace';
import { Button } from './ui/button';
import { Dialog, DialogClose, DialogContent, DialogTrigger } from './ui/dialog';

/** Moves a note or capture to Trash, with a way back. */
export async function moveToTrash(db: LocalDb, entity: PurgeableEntity, id: string): Promise<void> {
  const mark = (deleted_at: string | null) => save(db, entity, id, { deleted_at });
  try {
    await mark(new Date().toISOString());
    toast.success('Moved to Trash', { action: { label: 'Undo', onClick: () => void mark(null).catch((error) => toast.error(messageOf(error))) } });
  } catch (error) {
    toast.error(messageOf(error));
  }
}

export async function restore(db: LocalDb, entity: PurgeableEntity, id: string): Promise<void> {
  await save(db, entity, id, { deleted_at: null }).then(() => toast.success('Restored'), (error) => toast.error(messageOf(error)));
}

/** Asks first, because nothing brings these back. */
export function DeleteForever({ entity, ids, title, trigger, onDone }: { entity: PurgeableEntity; ids: string[]; title: string; trigger: ReactElement; onDone?: () => void }) {
  const { db } = useWorkspace();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent title={title} description="It goes from all your devices the next time they sync, and you can’t undo it. Backups and exports you made earlier may still have it.">
        <div className="flex flex-wrap justify-end gap-2">
          <DialogClose asChild><Button variant="outline">Cancel</Button></DialogClose>
          <Button variant="destructive" disabled={busy} onClick={async () => {
            setBusy(true);
            try {
              await purge(db, entity, ids);
              setOpen(false);
              toast.success('Deleted forever');
              onDone?.();
            } catch (error) {
              toast.error(messageOf(error));
            } finally {
              setBusy(false);
            }
          }}>Delete forever</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function EmptyTrash({ entity, ids, what }: { entity: PurgeableEntity; ids: string[]; what: string }) {
  if (ids.length === 0) return null;
  return <DeleteForever entity={entity} ids={ids} title={`Delete ${what} forever?`} trigger={<Button variant="destructive"><Trash2 /> Empty trash</Button>} />;
}
