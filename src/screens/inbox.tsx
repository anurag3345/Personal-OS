import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { CaptureForm } from '@/components/capture-form';
import { CaptureItem } from '@/components/capture-item';
import { Card, Empty, Page } from '@/components/page';
import { EmptyTrash } from '@/components/trash';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/fields';
import { Segmented } from '@/components/ui/segmented';
import { plural } from '@/lib/utils';
import { useCaptures, type CaptureView } from '@/workspace';

const PAGE = 100;

const emptyText: Record<CaptureView, string> = {
  inbox: 'Nothing to sort. Capture something above, or press C anywhere.',
  archived: 'Nothing archived. Archive a capture when you are done with it but want to keep it.',
  trash: 'Trash is empty. Deleted captures stay here, so you can restore them.',
};

export function InboxPage() {
  const [params, setParams] = useSearchParams();
  const [view, setView] = useState<CaptureView>('inbox');
  const [limit, setLimit] = useState(PAGE);
  const captures = useCaptures(view);
  const query = params.get('q') ?? '';
  const found = captures?.filter((capture) => capture.body.toLowerCase().includes(query.trim().toLowerCase()));

  return (
    <Page title="Inbox">
      <div className="grid gap-6">
        <Card><CaptureForm /></Card>
        <div className="flex flex-wrap items-center gap-3">
          <Segmented
            label="Show"
            value={view}
            onChange={(next) => {
              setView(next);
              setLimit(PAGE);
            }}
            options={[{ value: 'inbox', label: 'Inbox' }, { value: 'archived', label: 'Archived' }, { value: 'trash', label: 'Trash' }]}
          />
          <Input
            type="search"
            aria-label="Search captures"
            placeholder="Search"
            className="max-w-60 rounded-control bg-card"
            value={query}
            onChange={(event) => setParams(event.target.value ? { q: event.target.value } : {}, { replace: true })}
          />
          {view === 'trash' && captures && <EmptyTrash entity="captures" ids={captures.map((c) => c.id)} what={plural(captures.length, 'capture')} />}
        </div>
        {found && found.length === 0 && <Empty>{query ? `No captures here match “${query}”.` : emptyText[view]}</Empty>}
        {found && found.length > 0 && (
          <ul className="divide-y rounded-lg bg-card px-5 py-1">{found.slice(0, limit).map((capture) => <CaptureItem key={capture.id} capture={capture} />)}</ul>
        )}
        {found && found.length > limit && (
          <Button variant="outline" className="justify-self-start" onClick={() => setLimit(limit + PAGE)}>Show more</Button>
        )}
      </div>
    </Page>
  );
}
