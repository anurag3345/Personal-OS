import { LocalDb, SyncEngine } from '@/data';
import { dayKey, type WidgetId } from '@/shared';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { sampleRecords } from '@/lib/sample-records';
import { cn } from '@/lib/utils';
import { OverviewGrid, widgets } from '@/screens/overview';
import { useWorkspace, WorkspaceContext, type Workspace } from '@/workspace';

/** A workspace filled with made-up records, in a local database of its own that never syncs. Null while it opens. */
export function useSampleWorkspace(): Workspace | null {
  const { user, api, preferences } = useWorkspace();
  const { currency, timezone } = preferences;
  const [services, setServices] = useState<Pick<Workspace, 'db' | 'engine'> | null>(null);
  useEffect(() => {
    const db = new LocalDb('preview');
    const fill = async () => {
      const now = new Date();
      const records = sampleRecords(now, dayKey(now, timezone), currency);
      await db.transaction('rw', db.tables, async () => {
        await Promise.all(db.tables.map((table) => table.clear()));
        for (const [entity, list] of Map.groupBy(records, (r) => r.entity)) await db.records(entity).bulkPut(list.map((r) => r.record));
        await db.setMeta({ last_synced_at: now.toISOString() });
      });
      // Never started, so nothing here reaches the server.
      setServices({ db, engine: new SyncEngine(db, api) });
    };
    fill().catch((error) => {
      if (db.isOpen()) console.error(error);
    });
    return () => db.close();
  }, [api, currency, timezone]);
  return useMemo(() => services && { user, api, preferences, ...services }, [services, user, api, preferences]);
}

/** Draws its content at the width it has on Overview, then shrinks it to fit. It is a picture: nothing in it can be used. */
function Mockup({ sample, span, height, fixed, children }: {
  sample: Workspace | null;
  /** How many of the three columns it takes. */
  span: 1 | 2 | 3;
  /** The most room it may take from top to bottom. "fixed" always takes that. */
  height: number;
  fixed?: boolean;
  children: ReactNode;
}) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ room: 0, tall: 0, view: 0 });
  useEffect(() => {
    const observer = new ResizeObserver(() => setSize({ room: outer.current!.clientWidth, tall: inner.current!.offsetHeight, view: window.innerWidth }));
    observer.observe(outer.current!);
    observer.observe(inner.current!);
    return () => observer.disconnect();
  }, []);
  // The same three layouts as Overview: one, two or three columns.
  const width = size.view < 640 ? 360 : size.view < 1280 ? [370, 760, 760][span - 1]! : [373, 767, 1160][span - 1]!;
  const scale = size.tall ? Math.min(size.room / width, height / size.tall, 1) : 0;
  return (
    <div ref={outer} aria-hidden inert className="relative overflow-hidden" style={{ height: fixed ? height : size.tall * scale }}>
      <div ref={inner} className={cn('absolute top-1/2 left-1/2 transition-opacity', !scale && 'opacity-0')} style={{ width, transform: `translate(-50%, -50%) scale(${scale || 1})` }}>
        {sample && <WorkspaceContext value={sample}>{children}</WorkspaceContext>}
      </div>
    </div>
  );
}

const spans = { narrow: 1, wide: 2, full: 3 } as const;

export function WidgetMockup({ id, sample }: { id: WidgetId; sample: Workspace | null }) {
  const { size, component: Widget } = widgets[id];
  return <Mockup sample={sample} span={spans[size]} height={210} fixed><Widget days={30} /></Mockup>;
}

/** The whole Overview, small. */
export function OverviewMockup({ ids, sample }: { ids: WidgetId[]; sample: Workspace | null }) {
  return <Mockup sample={sample} span={3} height={620}><OverviewGrid ids={ids} days={30} /></Mockup>;
}
