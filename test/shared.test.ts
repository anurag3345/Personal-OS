import { describe, expect, it } from 'vitest';
import {
  accountBalance, accountSchema, addMonths, dailySpending, dayKey, defaultPreferences, formatDate, formatMoment, formatMoney, fromCents, minuteOfDay, monthlyTotals, resolveWidgets,
  spendingByCategory, toCents, transactionSchema, widgetIds, type Transaction,
} from '@/shared';

const prefs = defaultPreferences;

describe('dates in Kathmandu (UTC+5:45)', () => {
  it('changes day at 18:15 UTC', () => {
    expect(dayKey(new Date('2026-12-27T18:14:59Z'), prefs.timezone)).toBe('2026-12-27');
    expect(dayKey(new Date('2026-12-27T18:15:00Z'), prefs.timezone)).toBe('2026-12-28');
    expect(minuteOfDay(new Date('2026-12-27T18:15:00Z'), prefs.timezone)).toBe(0);
  });

  it('formats dates in each style', () => {
    const date = new Date('2026-12-28T04:00:00Z');
    expect(formatDate(date, prefs, { weekday: true })).toBe('Monday, 28 December');
    expect(formatDate(date, { ...prefs, date_format: 'month-day' }, { year: true })).toBe('Dec 28, 2026');
    expect(formatDate(date, { ...prefs, date_format: 'iso' })).toBe('2026-12-28');
  });

  it('describes recent moments by local day', () => {
    const now = new Date('2027-01-01T02:00:00Z');
    expect(formatMoment(new Date('2026-12-31T18:20:00Z'), prefs, now)).toMatch(/^12:05\sAM$/);
    expect(formatMoment(new Date('2026-12-31T18:00:00Z'), prefs, now)).toMatch(/^Yesterday, 11:45\sPM$/);
    expect(formatMoment(new Date('2026-12-28T04:00:00Z'), prefs, now)).toMatch(/^28 Dec 2026, 9:45\sAM$/);
  });
});

it('keeps saved widget order, drops unknown widgets and adds new ones', () => {
  const widgets = resolveWidgets([{ id: 'sync', visible: false }, { id: 'gone', visible: true }, { id: 'day', visible: true }]);
  expect(widgets.map((w) => w.id)).toEqual(['welcome', 'sync', 'day', ...widgetIds.filter((id) => !['welcome', 'sync', 'day'].includes(id))]);
  expect(widgets.filter((w) => w.visible).map((w) => w.id)).toEqual(['welcome', 'day', 'trend', 'focus', 'tasks', 'agenda']);
});

describe('money', () => {
  const system = { rev: 0, created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z', deleted_at: null };
  const accountId = crypto.randomUUID();
  const entry = (kind: string, amount: string | number, category: string, occurred_on: string) =>
    transactionSchema.parse({ ...system, id: crypto.randomUUID(), account_id: accountId, kind, amount, category, occurred_on, note: '', project_id: null }) as Transaction;

  it('adds amounts without rounding errors', () => {
    const account = accountSchema.parse({ ...system, id: accountId, name: 'Cash', kind: 'cash', currency: 'NPR', opening_balance: 0.1, archived_at: null });
    const list = [entry('income', '0.20', 'salary', '2026-12-01'), entry('expense', 0.3, 'food', '2026-12-02')];
    expect(accountBalance(account, list)).toBe(0);
    expect(['1250', '1250.5', '-0.05'].map(toCents)).toEqual([125000, 125050, -5]);
    expect([125050, -5, 0].map(fromCents)).toEqual(['1250.50', '-0.05', '0.00']);
  });

  it('rejects amounts that are not money', () => {
    for (const amount of ['', '0', '-5', '1.234', '1e5', 'abc', '1,000']) {
      expect(() => entry('expense', amount, 'food', '2026-12-01')).toThrow();
    }
    expect(() => entry('expense', '5', 'food', '2026-02-30')).toThrow();
  });

  it('formats rupees with Nepali grouping', () => {
    expect(formatMoney(12500000, 'NPR')).toBe('Rs 1,25,000');
    expect(formatMoney(-125050, 'NPR')).toBe('−Rs 1,250.50');
    expect(formatMoney(100000, 'USD', 'always')).toBe('+USD 1,000');
  });

  it('totals months and categories, across a new year', () => {
    const list = [
      entry('income', '100', 'salary', '2026-12-31'), entry('expense', '30', 'food', '2027-01-01'),
      entry('expense', '20', 'food', '2026-12-05'), entry('expense', '10', 'transport', '2027-01-09'),
    ];
    expect(addMonths('2027-01', -1)).toBe('2026-12');
    expect(monthlyTotals(list, '2027-01', 3)).toEqual([
      { month: '2026-11', income: 0, expense: 0 }, { month: '2026-12', income: 10000, expense: 2000 }, { month: '2027-01', income: 0, expense: 4000 },
    ]);
    expect(spendingByCategory(list, '2027-01')).toEqual([
      { category: 'food', total: 3000, count: 1, share: 0.75, change: 0.5 },
      { category: 'transport', total: 1000, count: 1, share: 0.25, change: null },
    ]);
  });
});

it('adds up spending for each of the last days, including empty ones', () => {
  const base = { id: crypto.randomUUID(), rev: 0, created_at: '', updated_at: '', deleted_at: null, account_id: '', category: 'food', note: '', project_id: null };
  const days = dailySpending([
    { ...base, kind: 'expense', amount: '10.10', occurred_on: '2027-01-01' },
    { ...base, kind: 'expense', amount: '0.20', occurred_on: '2027-01-01' },
    { ...base, kind: 'income', amount: '99.00', occurred_on: '2027-01-01' },
    { ...base, kind: 'expense', amount: '5.00', occurred_on: '2026-12-30' },
    { ...base, kind: 'expense', amount: '7.00', occurred_on: '2027-01-02' },
  ], '2027-01-01', 2);
  expect(days).toEqual([{ day: '2026-12-31', total: 0 }, { day: '2027-01-01', total: 1030 }]);
});
