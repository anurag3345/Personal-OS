import { useState } from 'react';
import { toast } from 'sonner';
import { useAddCapture } from '@/workspace';
import { messageOf } from '@/lib/utils';
import { Button } from './ui/button';
import { Textarea } from './ui/fields';

export function CaptureForm({ autoFocus, onSaved }: { autoFocus?: boolean; onSaved?: () => void }) {
  const add = useAddCapture();
  const [body, setBody] = useState('');

  async function submit() {
    if (!body.trim()) return;
    try {
      await add(body);
      // Keep anything typed while the save was running.
      setBody((current) => (current === body ? '' : current));
      toast.success('Saved to Inbox');
      onSaved?.();
    } catch (error) {
      toast.error(messageOf(error));
    }
  }

  return (
    <form
      className="grid gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <Textarea
        aria-label="Capture"
        placeholder="A thought, a task, a link…"
        autoFocus={autoFocus}
        value={body}
        maxLength={10_000}
        onChange={(event) => setBody(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
            event.preventDefault();
            void submit();
          }
        }}
      />
      <div className="flex items-center justify-between gap-3">
        <p className="hidden text-sm text-muted-foreground md:block">⌘ or Ctrl + Enter saves</p>
        <Button type="submit" size="sm" className="ml-auto" disabled={!body.trim()}>Save to Inbox</Button>
      </div>
    </form>
  );
}
