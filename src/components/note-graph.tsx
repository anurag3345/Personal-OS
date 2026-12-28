import { forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY, type SimulationNodeDatum } from 'd3-force';
import type { Note, NoteGraph } from '@/shared';
import { LocateFixed, Maximize, ZoomIn, ZoomOut } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { cn, plural } from '@/lib/utils';
import { Button } from './ui/button';

interface Dot extends SimulationNodeDatum {
  id: string;
  r: number;
  x: number;
  y: number;
}
/** The point in the middle of the view, and how far in it is zoomed. */
interface View {
  x: number;
  y: number;
  scale: number;
}

const radius = (links: number) => 11 + Math.min(Math.sqrt(links) * 6, 26);
const clamp = (scale: number) => Math.min(4, Math.max(0.1, scale));

/** Places linked notes near each other. Runs to the end at once, so nothing moves on screen. */
function place(notes: Note[], graph: NoteGraph): Dot[] {
  const dots: Dot[] = notes.map((note, i) => ({
    id: note.id,
    r: radius(graph.out.get(note.id)!.size + graph.back.get(note.id)!.size),
    x: 30 * Math.sqrt(i) * Math.cos(i * 2.4),
    y: 30 * Math.sqrt(i) * Math.sin(i * 2.4),
  }));
  forceSimulation(dots)
    .force('link', forceLink<Dot, { source: string; target: string }>(graph.links.map((l) => ({ source: l.from, target: l.to }))).id((d) => d.id).distance(120))
    .force('charge', forceManyBody().strength(-260))
    .force('collide', forceCollide<Dot>((d) => d.r + 16))
    .force('x', forceX(0).strength(0.05))
    .force('y', forceY(0).strength(0.08))
    .stop()
    .tick(notes.length > 400 ? 120 : 300);
  return dots;
}

export function NoteGraphView({ notes, graph, matches, selected, onSelect, onOpen, colorOf }: {
  notes: Note[];
  graph: NoteGraph;
  /** The notes that fit the filters. The rest are dimmed. */
  matches: Set<string>;
  selected: string | null;
  onSelect: (id: string | null) => void;
  onOpen: (id: string) => void;
  colorOf: (note: Note) => string;
}) {
  // Editing a note's text must not shuffle the picture, only adding, removing or linking notes.
  const shape = JSON.stringify([notes.map((n) => n.id).sort(), graph.links.map((l) => l.from + l.to).sort()]);
  // oxlint-disable-next-line react/exhaustive-deps -- "shape" stands for both
  const dots = useMemo(() => new Map(place([...notes].sort((a, b) => a.created_at.localeCompare(b.created_at)), graph).map((d) => [d.id, d])), [shape]);
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [view, setView] = useState<View | null>(null);
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);

  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => setSize({ width: entry!.contentRect.width, height: entry!.contentRect.height }));
    observer.observe(box.current!);
    return () => observer.disconnect();
  }, []);

  const fitted = useMemo((): View => {
    const all = [...dots.values()];
    if (all.length === 0 || size.width === 0) return { x: 0, y: 0, scale: 1 };
    const pad = 60;
    const [left, right] = [Math.min(...all.map((d) => d.x - d.r)) - pad, Math.max(...all.map((d) => d.x + d.r)) + pad];
    const [top, bottom] = [Math.min(...all.map((d) => d.y - d.r)) - pad, Math.max(...all.map((d) => d.y + d.r)) + pad];
    return { x: (left + right) / 2, y: (top + bottom) / 2, scale: clamp(Math.min(size.width / (right - left), size.height / (bottom - top), 1.4)) };
  }, [dots, size]);
  const { x, y, scale } = view ?? fitted;
  const zoom = (factor: number) => setView({ x, y, scale: clamp(scale * factor) });

  // React listens to the wheel passively, which cannot stop the page from scrolling.
  useEffect(() => {
    const element = box.current!;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = element.getBoundingClientRect();
      const [px, py] = [event.clientX - rect.left - rect.width / 2, event.clientY - rect.top - rect.height / 2];
      setView((current) => {
        const from = current ?? fitted;
        const next = clamp(from.scale * Math.exp(-event.deltaY * (event.ctrlKey ? 0.01 : 0.0015)));
        // Keeps the point under the pointer where it is.
        return { x: from.x + px / from.scale - px / next, y: from.y + py / from.scale - py / next, scale: next };
      });
    };
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => element.removeEventListener('wheel', onWheel);
  }, [fitted]);

  const near = selected ? new Set([selected, ...(graph.out.get(selected) ?? []), ...(graph.back.get(selected) ?? [])]) : null;
  const bright = (id: string) => matches.has(id) && (!near || near.has(id));
  const showNames = notes.length * scale < 60 * Math.max(1, scale * scale);

  const onMove = (event: PointerEvent) => {
    const from = drag.current;
    if (!from) return;
    const [dx, dy] = [event.clientX - from.x, event.clientY - from.y];
    if (!from.moved && Math.hypot(dx, dy) < 4) return;
    if (!from.moved) event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { x: event.clientX, y: event.clientY, moved: true };
    setView((current) => {
      const v = current ?? fitted;
      return { ...v, x: v.x - dx / v.scale, y: v.y - dy / v.scale };
    });
  };

  return (
    <div ref={box} className="relative h-full min-h-96 overflow-hidden rounded-xl bg-card">
      <svg
        role="group"
        aria-label={`Graph of ${plural(notes.length, 'note')} and ${plural(graph.links.length, 'link')}`}
        className="absolute inset-0 size-full cursor-grab touch-none select-none active:cursor-grabbing"
        viewBox={`${x - size.width / 2 / scale} ${y - size.height / 2 / scale} ${Math.max(size.width, 1) / scale} ${Math.max(size.height, 1) / scale}`}
        onPointerDown={(event) => {
          drag.current = { x: event.clientX, y: event.clientY, moved: false };
        }}
        onPointerMove={onMove}
        onPointerUp={() => {
          drag.current = null;
        }}
        onPointerCancel={() => {
          drag.current = null;
        }}
        onClick={() => onSelect(null)}
      >
        <defs>
          <marker id="note-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0.5 7.5 4 0 7.5z" fill="var(--foreground)" /></marker>
        </defs>
        {graph.links.map(({ from, to }) => {
          const [a, b] = [dots.get(from), dots.get(to)];
          if (!a || !b) return null;
          const lit = selected === from || selected === to;
          const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
          const [ux, uy] = [(b.x - a.x) / length, (b.y - a.y) / length];
          return (
            <line
              key={from + to}
              x1={a.x + ux * a.r} y1={a.y + uy * a.r} x2={b.x - ux * (b.r + 3)} y2={b.y - uy * (b.r + 3)}
              stroke={lit ? 'var(--foreground)' : 'var(--input)'}
              strokeWidth={lit ? 1.8 : 1.2}
              opacity={lit ? 1 : near ? 0.25 : 0.7}
              markerEnd={lit ? 'url(#note-arrow)' : undefined}
            />
          );
        })}
        {notes.map((note) => {
          const dot = dots.get(note.id);
          if (!dot) return null;
          const lit = bright(note.id);
          return (
            <g
              key={note.id}
              role="button"
              tabIndex={0}
              aria-label={note.title}
              aria-pressed={selected === note.id}
              className="group cursor-pointer outline-none"
              opacity={lit ? 1 : 0.22}
              transform={`translate(${dot.x} ${dot.y})`}
              onClick={(event) => {
                event.stopPropagation();
                onSelect(note.id);
              }}
              onDoubleClick={() => onOpen(note.id)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') onOpen(note.id);
                if (event.key === ' ') {
                  event.preventDefault();
                  onSelect(note.id);
                }
              }}
            >
              <title>{note.title}</title>
              <circle r={dot.r} fill={colorOf(note)} stroke={selected === note.id ? 'var(--foreground)' : 'var(--card)'} strokeWidth={selected === note.id ? 4 : 2} className="group-focus-visible:stroke-foreground" />
              {(selected === note.id || (lit && (showNames || near))) && (
                <text y={dot.r + 15 / Math.max(scale, 0.6)} textAnchor="middle" fontSize={12.5 / Math.max(scale, 0.6)} fill="var(--foreground)" stroke="var(--card)" strokeWidth={4 / Math.max(scale, 0.6)} paintOrder="stroke">
                  {note.title.length > 28 ? `${note.title.slice(0, 27)}…` : note.title}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <div className="absolute top-3 right-3 grid gap-1.5">
        <Control label="Zoom in" onClick={() => zoom(1.35)}><ZoomIn /></Control>
        <Control label="Zoom out" onClick={() => zoom(1 / 1.35)}><ZoomOut /></Control>
        <Control label="Fit everything" onClick={() => setView(null)}><Maximize /></Control>
        <Control label="Find the selected note" disabled={!selected} onClick={() => {
          const dot = selected && dots.get(selected);
          if (dot) setView({ x: dot.x, y: dot.y, scale: Math.max(scale, 1.2) });
        }}><LocateFixed /></Control>
      </div>
    </div>
  );
}

function Control({ label, children, ...props }: { label: string; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return <Button variant="outline" size="icon" aria-label={label} title={label} className={cn('border bg-popover')} {...props}>{children}</Button>;
}
