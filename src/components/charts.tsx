import { formatMoney, type CategoryTotal, type DayTotal, type MonthTotals } from '@/shared';
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { categoryOf, expenseCategories, monthName } from '@/lib/money-view';

const TAU = Math.PI * 2;
const at = (turn: number, r: number) => [Math.sin(turn * TAU) * r, -Math.cos(turn * TAU) * r] as const;

function arc(from: number, to: number, r: number) {
  const [x1, y1] = at(from, r);
  const [x2, y2] = at(to, r);
  return `M${x1} ${y1}A${r} ${r} 0 ${to - from > 0.5 ? 1 : 0} 1 ${x2} ${y2}`;
}

/** The month's spending as a ring. Categories without their own color are drawn together. */
export function SpendingRing({ totals, currency, caption }: { totals: CategoryTotal[]; currency: string; caption: string }) {
  const sum = totals.reduce((value, entry) => value + entry.total, 0);
  const grey = totals.filter((t) => categoryOf(t.category).color === 'var(--hue-grey)');
  const greyShare = grey.reduce((value, entry) => value + entry.share, 0);
  const slices = [
    // Always the same order, so neighbours do not swap from month to month.
    ...Object.keys(expenseCategories).flatMap((id) => totals.filter((t) => t.category === id && !grey.includes(t))),
    ...(greyShare > 0 ? [{ category: grey.length === 1 ? grey[0]!.category : 'other', share: greyShare }] : []),
  ];
  const gap = slices.length > 1 ? 0.012 : 0.0001;
  let turn = 0;
  const label = totals.map((t) => `${categoryOf(t.category).name} ${Math.round(t.share * 100)}%`).join(', ');

  return (
    <div className="relative mx-auto aspect-square w-full max-w-[340px]">
      <svg viewBox="-170 -170 340 340" role="img" aria-label={sum ? `Spending in ${caption}: ${label}` : `No spending in ${caption}`} className="size-full">
        <circle r="158" fill="none" stroke="var(--income)" strokeOpacity="0.4" strokeWidth="11" strokeDasharray="3.2 5.07" />
        {sum === 0 && <circle r="128" fill="none" stroke="var(--muted)" strokeWidth="11" />}
        {slices.map(({ category, share }) => {
          const { color, icon: Icon } = categoryOf(category);
          const [from, to] = [turn + gap, turn + share - gap];
          const [x, y] = at(turn + share / 2, 128);
          turn += share;
          return (
            <g key={category}>
              <path d={arc(from, Math.max(to, from + 0.001), 128)} fill="none" stroke={color} strokeWidth="11" strokeLinecap="round" />
              {share >= 0.06 && (
                <>
                  <circle cx={x} cy={y} r="17" fill="var(--background)" stroke={color} strokeWidth="2.5" />
                  <Icon x={x - 8} y={y - 8} width={16} height={16} color={color} />
                </>
              )}
            </g>
          );
        })}
      </svg>
      <div className="absolute inset-0 grid place-content-center text-center">
        <p className="text-[1.7rem] leading-tight font-semibold tracking-tight">{formatMoney(sum, currency)}</p>
        <p className="text-muted-foreground">{caption}</p>
      </div>
    </div>
  );
}

export function ShareRing({ share, color }: { share: number; color: string }) {
  return (
    <span className="relative grid size-14 shrink-0 place-items-center text-xs max-sm:size-11 max-sm:text-[11px] font-medium">
      <svg viewBox="-28 -28 56 56" aria-hidden className="absolute inset-0">
        <circle r="23" fill="none" stroke="var(--inset)" strokeWidth="6" />
        <path d={arc(0, Math.min(Math.max(share, 0.01), 0.9999), 23)} fill="none" stroke={color} strokeWidth="6" strokeLinecap="round" />
      </svg>
      {Math.round(share * 100)}%
    </span>
  );
}

const HEIGHT = 230;
const PAD = { top: 12, right: 14, bottom: 30, left: 46 };

/** Income and expenses by month, on one scale. Point, tap or use the arrow keys to read a month. */
export function MoneyLines({ months, currency }: { months: MonthTotals[]; currency: string }) {
  const { width, index, x, slider } = useReadout(months.length);
  const top = niceTop(Math.max(...months.flatMap((m) => [m.income, m.expense]), 100_00));
  const y = (value: number) => PAD.top + (1 - value / top) * (HEIGHT - PAD.top - PAD.bottom);
  const path = (key: 'income' | 'expense') => months.map((m, i) => `${i ? 'L' : 'M'}${x(i)} ${y(m[key])}`).join('');
  const month = months[index]!;
  const every = Math.ceil(months.length / Math.max(Math.floor(width / 52), 1));
  const tipLeft = Math.min(Math.max(x(index), 92), Math.max(width - 92, 92));

  return (
    <div>
      <ul className="mb-2 flex justify-end gap-5 text-sm text-muted-foreground">
        {[['Income', 'var(--income)'], ['Expenses', 'var(--expense)']].map(([name, color]) => (
          <li key={name} className="flex items-center gap-2"><span className="size-3 rounded-full border-[2.5px]" style={{ borderColor: color }} />{name}</li>
        ))}
      </ul>
      <div
        {...slider}
        aria-label="Month"
        aria-valuetext={`${monthName(month.month)}: income ${formatMoney(month.income, currency)}, expenses ${formatMoney(month.expense, currency)}`}
      >
        {width > 0 && (
          <>
            <svg width={width} height={HEIGHT} aria-hidden className="absolute inset-0">
              {[0, 0.25, 0.5, 0.75, 1].map((part) => (
                <g key={part}>
                  <line x1={PAD.left} x2={width - PAD.right} y1={y(top * part)} y2={y(top * part)} stroke="var(--border)" strokeDasharray="6 6" />
                  <text x={PAD.left - 10} y={y(top * part) + 4} textAnchor="end" fontSize="12" fill="var(--muted-foreground)">{short(top * part)}</text>
                </g>
              ))}
              {months.map((m, i) => (i % every === (months.length - 1) % every) && (
                <text key={m.month} x={x(i)} y={HEIGHT - 6} textAnchor="middle" fontSize="12.5" fontWeight={i === index ? 600 : 400} fill={i === index ? 'var(--foreground)' : 'var(--muted-foreground)'}>
                  {monthName(m.month, 'short')}
                </text>
              ))}
              <line x1={x(index)} x2={x(index)} y1={PAD.top} y2={HEIGHT - PAD.bottom} stroke="var(--muted-foreground)" strokeWidth="1.5" />
              {(['income', 'expense'] as const).map((key) => (
                <g key={key} stroke={`var(--${key})`} strokeWidth="2.5" fill="none" strokeLinejoin="round" strokeLinecap="round">
                  <path d={path(key)} />
                  <circle cx={x(index)} cy={y(month[key])} r="5.5" fill="var(--card)" />
                </g>
              ))}
            </svg>
            <div className="pointer-events-none absolute -top-1 -translate-x-1/2 rounded-sm bg-foreground px-3 py-1.5 text-xs whitespace-nowrap text-background" style={{ left: tipLeft }}>
              <p>Income: {formatMoney(month.income, currency)}</p>
              <p>Expenses: {formatMoney(month.expense, currency)}</p>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

const BARS = { left: 0, right: 0, top: 48, bottom: 26 };

/** The top of the scale. One day far above the rest, such as rent, would flatten every other bar, so it is cut off there. */
function barTop(totals: number[]): number {
  const spent = totals.filter((total) => total > 0).sort((a, b) => a - b);
  const most = spent.at(-1) ?? 1;
  const usual = spent[Math.floor((spent.length - 1) * 0.8)] ?? most;
  return most > usual * 2.5 ? usual * 1.25 : most;
}

/** Spending per day as capsules that fill up. A cut-off day is full and has its amount above it. Point, tap or use the arrow keys to read a day. */
export function DayBars({ days, currency, height, name }: { days: DayTotal[]; currency: string; height: number; name: (day: string, style: 'short' | 'long') => string }) {
  const { width, index, slider } = useReadout(days.length, height, BARS, true);
  const top = barTop(days.map((d) => d.total));
  const slot = width / days.length;
  const bar = Math.min(slot * 0.68, 44);
  const round = Math.min(bar / 2, 14);
  const tall = height - BARS.top - BARS.bottom;
  const middle = (i: number) => (i + 0.5) * slot;
  const day = days[index]!;
  const every = Math.ceil(days.length / Math.max(Math.floor(width / 64), 1));
  return (
    <div {...slider} aria-label="Day" aria-valuetext={`${name(day.day, 'long')}: ${formatMoney(day.total, currency)}`}>
      {width > 0 && (
        <>
          <svg width={width} height={height} aria-hidden className="absolute inset-0">
            {days.map((d, i) => {
              const filled = d.total > 0 ? Math.max(Math.min(d.total / top, 1) * tall, 6) : 0;
              return (
                <g key={d.day}>
                  <rect x={middle(i) - bar / 2} y={BARS.top} width={bar} height={tall} rx={round} fill="var(--muted)" />
                  <rect x={middle(i) - bar / 2} y={BARS.top + tall - filled} width={bar} height={filled} rx={round} fill={i === index ? 'var(--foreground)' : 'var(--brand)'} />
                  {d.total > top && i !== index && <text x={Math.min(Math.max(middle(i), 14), width - 14)} y={BARS.top - 7} textAnchor="middle" fontSize="13" fontWeight="500" fill="var(--foreground)">{short(d.total)}</text>}
                  {(days.length - 1 - i) % every === 0 && (
                    <text x={middle(i)} y={height - 4} textAnchor={i === days.length - 1 && slot < 50 ? 'end' : 'middle'} dx={i === days.length - 1 && slot < 50 ? slot / 2 : 0} fontSize="13" fill="var(--muted-foreground)">{name(d.day, 'short')}</text>
                  )}
                </g>
              );
            })}
          </svg>
          <div className="pointer-events-none absolute top-0 -translate-x-1/2 rounded-sm bg-foreground px-3 py-1 text-[13px] whitespace-nowrap text-(--card)" style={{ left: Math.min(Math.max(middle(index), 84), Math.max(width - 84, 84)) }}>
            {name(day.day, 'long')}: {formatMoney(day.total, currency)}
          </div>
        </>
      )}
    </div>
  );
}

const PARTS = { top: 44, right: 0, bottom: 26, left: 40 };

interface Series {
  name: string;
  color: string;
  values: number[];
}

/** One or two bars for each part of a period, on one scale. Point, tap or use the arrow keys to read a part. Give "money" for amounts in cents. */
export function Bars({ parts, series, money, empty }: { parts: { short: string; long: string }[]; series: Series[]; money?: (cents: number) => string; empty: string }) {
  const { width, index, slider } = useReadout(parts.length, HEIGHT, PARTS, true);
  const most = Math.max(...series.flatMap((s) => s.values), 0);
  const top = money ? niceTop(Math.max(most * 0.8, 100_00)) : countTop(most);
  const slot = (width - PARTS.left) / Math.max(parts.length, 1);
  const gap = series.length > 1 ? 2 : 0;
  const bar = Math.max(Math.min((slot * 0.7 - gap) / series.length, 24), 1.5);
  const y = (value: number) => PARTS.top + (1 - value / top) * (HEIGHT - PARTS.top - PARTS.bottom);
  const middle = (i: number) => PARTS.left + (i + 0.5) * slot;
  const every = Math.ceil(parts.length / Math.max(Math.floor((width - PARTS.left) / 58), 1));
  const say = (value: number) => (money ? money(value) : String(value));
  const reading = (i: number) => series.map((s) => (series.length > 1 ? `${s.name} ${say(s.values[i]!)}` : say(s.values[i]!))).join(', ');
  return (
    <div>
      {series.length > 1 && <ul className="mb-2 flex justify-end gap-5 text-sm text-muted-foreground">{series.map((s) => <li key={s.name} className="flex items-center gap-2"><span aria-hidden className="size-2.5 rounded-[3px]" style={{ background: s.color }} />{s.name}</li>)}</ul>}
      {most === 0 && <p className="text-muted-foreground">{empty}</p>}
      <div {...slider} hidden={most === 0} aria-label="Read the chart" aria-valuetext={`${parts[index]!.long}: ${reading(index)}`}>
        {width > 0 && (
          <>
            <svg width={width} height={HEIGHT} aria-hidden className="absolute inset-0">
              {[0, 0.5, 1].map((part) => (
                <g key={part}>
                  <line x1={PARTS.left} x2={width} y1={y(top * part)} y2={y(top * part)} stroke="var(--border)" />
                  <text x={PARTS.left - 8} y={y(top * part) + 4} textAnchor="end" fontSize="12" fill="var(--muted-foreground)">{money ? short(top * part) : top * part}</text>
                </g>
              ))}
              <rect x={middle(index) - slot / 2} y={PARTS.top} width={slot} height={HEIGHT - PARTS.top - PARTS.bottom} fill="var(--muted)" />
              {parts.map((part, i) => (
                <g key={part.long}>
                  {series.map((s, n) => s.values[i]! > 0 && <path key={s.name} d={column(middle(i) - (bar * series.length + gap * (series.length - 1)) / 2 + n * (bar + gap), Math.min(y(s.values[i]!), y(0) - 2), bar, y(0))} fill={s.color} />)}
                  {i % every === (parts.length - 1) % every && <text x={Math.min(middle(i), width - 20)} y={HEIGHT - 6} textAnchor="middle" fontSize="12.5" fill="var(--muted-foreground)">{part.short}</text>}
                </g>
              ))}
            </svg>
            <div className="pointer-events-none absolute top-0 -translate-x-1/2 rounded-sm bg-foreground px-3 py-1 text-[13px] whitespace-nowrap text-(--card)" style={{ left: Math.min(Math.max(middle(index), 110), Math.max(width - 110, 110)) }}>
              {series.length > 1 ? <><p>{parts[index]!.long}</p>{series.map((s) => <p key={s.name}>{s.name}: {say(s.values[index]!)}</p>)}</> : `${parts[index]!.long}: ${reading(index)}`}
            </div>
          </>
        )}
      </div>
      {most > 0 && (
        <details className="mt-3">
          <summary className="cursor-pointer text-sm text-muted-foreground">Show as a table</summary>
          <table className="mt-3 w-full text-sm tabular-nums">
            <thead><tr className="text-left text-muted-foreground"><th className="py-1.5 font-medium">When</th>{series.map((s) => <th key={s.name} className="text-right font-medium">{s.name}</th>)}</tr></thead>
            <tbody>{parts.map((part, i) => <tr key={part.long} className="border-t"><td className="py-1.5">{part.long}</td>{series.map((s) => <td key={s.name} className="text-right">{say(s.values[i]!)}</td>)}</tr>)}</tbody>
          </table>
        </details>
      )}
    </div>
  );
}

/** A bar with a round top that stands flat on the line. */
function column(x: number, y: number, width: number, base: number): string {
  const r = Math.min(4, width / 2, base - y);
  return `M${x} ${base}V${y + r}a${r} ${r} 0 0 1 ${r} ${-r}h${width - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}V${base}Z`;
}

/** An even whole number at or above a count, so half of it is whole too. */
function countTop(most: number): number {
  for (let unit = 1; ; unit *= 10) {
    const step = [2, 4, 6, 8, 10].find((s) => s * unit >= most);
    if (step) return step * unit;
  }
}

/** Width of a chart and the point being read, by pointer or arrow keys. Starts on the newest point. With "slots" every point is as wide as its bar, instead of a line's corner. */
function useReadout(count: number, height = HEIGHT, pad = PAD, slots = false) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [chosen, setChosen] = useState<number | null>(null);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(entry!.contentRect.width));
    observer.observe(box.current!);
    return () => observer.disconnect();
  }, []);
  const last = count - 1;
  const index = Math.min(chosen ?? last, last);
  const plot = width - pad.left - pad.right;
  const move = (to: number) => setChosen(Math.min(Math.max(to, 0), last));
  const point = (event: PointerEvent) => {
    const share = (event.clientX - box.current!.getBoundingClientRect().left - pad.left) / plot;
    move(slots ? Math.floor(share * count) : Math.round(share * last));
  };
  return {
    width,
    index,
    x: (i: number) => pad.left + (i * plot) / Math.max(last, 1),
    slider: {
      ref: box,
      tabIndex: 0,
      role: 'slider' as const,
      'aria-valuemin': 0,
      'aria-valuemax': last,
      'aria-valuenow': index,
      className: 'relative touch-pan-y rounded-sm',
      style: { height },
      onKeyDown: (event: KeyboardEvent) => {
        const step = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
        if (!step) return;
        event.preventDefault();
        move(index + step);
      },
      onPointerMove: point,
      onPointerDown: point,
    },
  };
}

/** A round number at or above the largest value, that also splits into four round steps. */
function niceTop(cents: number): number {
  const unit = 10 ** Math.floor(Math.log10(cents));
  // The tooltip sits over the top quarter, so leave room for it.
  return ([1, 2, 4, 6, 8, 10, 12].find((step) => step * unit >= cents * 1.25) ?? 20) * unit;
}

function short(cents: number): string {
  const value = cents / 100;
  if (value >= 100_000) return `${+(value / 100_000).toFixed(2)}L`;
  if (value >= 1000) return `${+(value / 1000).toFixed(1)}k`;
  return String(value);
}

