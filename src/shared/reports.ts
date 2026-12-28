import { dayKey, daysBetween } from './dates.ts';
import type { Task, Transaction } from './entities.ts';
import { weekStart } from './habits.ts';
import { addDays, addMonths, toCents } from './money.ts';
import { isOpen } from './tasks.ts';

export type Unit = 'day' | 'week' | 'month';
export interface Span {
  from: string;
  to: string;
}

/** Splits a period into days, weeks or months. The first and last can be shorter. */
export function split({ from, to }: Span, unit: Unit, startsOn: number): Span[] {
  const spans: Span[] = [];
  for (let day = from; day <= to;) {
    const next = unit === 'day' ? addDays(day, 1) : unit === 'week' ? addDays(weekStart(day, startsOn), 7) : `${addMonths(day.slice(0, 7), 1)}-01`;
    const last = addDays(next, -1);
    spans.push({ from: day, to: last < to ? last : to });
    day = next;
  }
  return spans;
}

/** The units that give a readable number of bars, the best one first. */
export function unitsFor({ from, to }: Span): Unit[] {
  const days = daysBetween(from, to) + 1;
  if (days < 14) return ['day'];
  if (days <= 31) return ['week', 'day'];
  if (days <= 92) return ['week', 'day', 'month'];
  return days <= 366 ? ['month', 'week'] : ['month'];
}

const within = (day: string, { from, to }: Span) => day >= from && day <= to;

export interface TaskReport {
  /** Finished in each part of the period. */
  finished: number[];
  /** Late at the end of each part, or today for the part that is still running. */
  overdue: number[];
  /** Tasks that were due in the period up to today, and what became of them. */
  due: { all: number; done: number; onTime: number };
  priorities: Record<Task['priority'], { finished: number; open: number }>;
}

/** Cancelled tasks never count. A task whose date moved counts for its new date only. */
export function taskReport(tasks: Task[], period: Span, spans: Span[], today: string, timezone: string): TaskReport {
  const list = tasks.filter((t) => t.status !== 'cancelled').map((t) => ({
    ...t,
    doneOn: t.status === 'done' && t.completed_at ? dayKey(new Date(t.completed_at), timezone) : null,
  }));
  const due = list.filter((t) => t.due_on && t.due_on <= today && within(t.due_on, period));
  const count = (priority: Task['priority']) => ({
    finished: list.filter((t) => t.priority === priority && t.doneOn && within(t.doneOn, period)).length,
    open: list.filter((t) => t.priority === priority && isOpen(t)).length,
  });
  return {
    finished: spans.map((span) => list.filter((t) => t.doneOn && within(t.doneOn, span)).length),
    overdue: spans.map(({ to }) => {
      const day = to < today ? to : today;
      return list.filter((t) => t.due_on && t.due_on < day && (t.doneOn ? t.doneOn > day : isOpen(t))).length;
    }),
    due: { all: due.length, done: due.filter((t) => t.doneOn).length, onTime: due.filter((t) => t.doneOn && t.doneOn <= t.due_on!).length },
    priorities: { urgent: count('urgent'), high: count('high'), medium: count('medium'), low: count('low') },
  };
}

export interface MoneyReport {
  income: number;
  expense: number;
  /** In cents, for each part of the period. */
  parts: { income: number; expense: number }[];
  /** Largest first, next to what the same number of days before had. */
  categories: { category: string; total: number; share: number; before: number }[];
}

export function moneyReport(transactions: Transaction[], period: Span, spans: Span[]): MoneyReport {
  const sum = (list: Transaction[]) => list.reduce((total, t) => total + toCents(t.amount), 0);
  const of = (kind: Transaction['kind'], span: Span) => transactions.filter((t) => t.kind === kind && within(t.occurred_on, span));
  const days = daysBetween(period.from, period.to) + 1;
  const earlier = of('expense', { from: addDays(period.from, -days), to: addDays(period.from, -1) });
  const spent = of('expense', period);
  const expense = sum(spent);
  const categories = [...new Set(spent.map((t) => t.category))].map((category) => {
    const total = sum(spent.filter((t) => t.category === category));
    return { category, total, share: total / expense, before: sum(earlier.filter((t) => t.category === category)) };
  });
  return {
    income: sum(of('income', period)),
    expense,
    parts: spans.map((span) => ({ income: sum(of('income', span)), expense: sum(of('expense', span)) })),
    categories: categories.sort((a, b) => b.total - a.total),
  };
}
