import { describe, expect, it } from 'vitest';
import { entryTitle, moments, moneyReport, split, taskReport, unitsFor, type CalendarEvent, type Goal, type JournalEntry, type Project, type Task, type Transaction } from '@/shared';

const zone = 'Asia/Kathmandu';
const today = '2026-12-28';

describe('report periods', () => {
  it('splits a period into parts that cover it once', () => {
    expect(split({ from: '2026-12-30', to: '2027-01-05' }, 'week', 0)).toEqual([{ from: '2026-12-30', to: '2027-01-02' }, { from: '2027-01-03', to: '2027-01-05' }]);
    expect(split({ from: '2026-11-15', to: '2027-01-02' }, 'month', 0)).toEqual([{ from: '2026-11-15', to: '2026-11-30' }, { from: '2026-12-01', to: '2026-12-31' }, { from: '2027-01-01', to: '2027-01-02' }]);
    expect(split({ from: today, to: today }, 'day', 1)).toEqual([{ from: today, to: today }]);
    expect(unitsFor({ from: '2026-01-01', to: '2026-12-31' })[0]).toBe('month');
  });
});

describe('task report', () => {
  const task = (more: Partial<Task>) => ({ status: 'todo', priority: 'medium', due_on: null, completed_at: null, created_at: '2026-12-01T06:00:00.000Z', ...more }) as Task;
  const done = (due_on: string | null, on: string, more: Partial<Task> = {}) => task({ status: 'done', due_on, completed_at: `${on}T06:00:00.000Z`, ...more });
  const period = { from: '2026-12-26', to: today };
  const tasks = [
    done('2026-12-26', '2026-12-26', { priority: 'high' }), done('2026-12-26', '2026-12-28'), task({ due_on: '2026-12-27' }),
    task({ due_on: '2026-12-27', status: 'cancelled' }), task({ due_on: '2027-01-03' }), done(null, '2026-12-20'),
  ];
  const report = taskReport(tasks, period, split(period, 'day', 0), today, zone);

  it('counts finished and late tasks on their days', () => {
    expect(report.finished).toEqual([1, 0, 1]);
    // The second task is late on the 27th and finished on the 28th, when the third becomes late.
    expect(report.overdue).toEqual([0, 1, 1]);
  });

  it('counts what was due, without cancelled and future tasks', () => {
    expect(report.due).toEqual({ all: 3, done: 2, onTime: 1 });
    expect(report.priorities).toMatchObject({ high: { finished: 1, open: 0 }, medium: { finished: 1, open: 2 } });
  });

  it('uses the owner’s day for a task finished near midnight', () => {
    const late = taskReport([task({ status: 'done', completed_at: '2026-12-27T19:00:00.000Z' })], period, split(period, 'day', 0), today, zone);
    expect(late.finished).toEqual([0, 0, 1]);
  });
});

it('adds up money exactly, and compares each category with the period before', () => {
  const spend = (occurred_on: string, amount: string, category = 'food', kind = 'expense') => ({ occurred_on, amount, category, kind }) as Transaction;
  const period = { from: '2026-12-27', to: today };
  const report = moneyReport([spend('2026-12-27', '0.10'), spend('2026-12-28', '0.20'), spend('2026-12-28', '0.90', 'rent'), spend('2026-12-25', '0.15'), spend('2026-12-24', '9.00'), spend('2026-12-28', '5.00', 'salary', 'income')], period, split(period, 'day', 0));
  expect(report).toMatchObject({ income: 500, expense: 120, parts: [{ income: 0, expense: 10 }, { income: 500, expense: 110 }] });
  expect(report.categories).toEqual([{ category: 'rent', total: 90, share: 0.75, before: 0 }, { category: 'food', total: 30, share: 0.25, before: 15 }]);
});

it('gathers the life timeline from what is finished or marked, never from the future', () => {
  const list = moments({
    projects: [{ id: 'p', name: 'Kitchen', completed_at: '2026-11-27T10:00:00.000Z' }, { id: 'q', name: 'Open', completed_at: null }] as Project[],
    goals: [{ id: 'g', title: 'Run', achieved_at: '2026-12-01T10:00:00.000Z' }] as Goal[],
    events: [
      { id: 'e', title: 'Birthday', important: true, all_day: true, starts_at: '2025-12-20T00:00:00Z', ends_at: '2025-12-20T00:00:00Z', repeats: { unit: 'year', every: 1, weekdays: [], day: 20, until: null } },
      { id: 'f', title: 'Wedding', important: true, all_day: true, starts_at: '2027-02-01T00:00:00Z', ends_at: '2027-02-01T00:00:00Z', repeats: null },
      { id: 'd', title: 'Dentist', important: false, all_day: true, starts_at: '2026-12-02T00:00:00Z', ends_at: '2026-12-02T00:00:00Z', repeats: null },
    ] as unknown as CalendarEvent[],
    entries: [{ id: 'j', day: '2026-12-22', title: '', body: '## A good day\nLong walk', important: true }, { id: 'k', day: '2026-12-23', title: 'Plain', body: '', important: false }] as JournalEntry[],
  }, today, zone);
  expect(list.map((m) => [m.day, m.title])).toEqual([['2026-12-22', 'A good day'], ['2026-12-20', 'Birthday'], ['2026-12-01', 'Run'], ['2026-11-27', 'Kitchen'], ['2025-12-20', 'Birthday']]);
  expect(entryTitle({ title: '', body: '\n' })).toBe('Untitled entry');
});
