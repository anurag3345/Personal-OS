import type { Account, Transaction } from './entities.ts';

/** All sums use whole cents, so decimal amounts never pick up rounding errors. */
export function toCents(amount: string): number {
  const [whole = '0', fraction = ''] = amount.replace('-', '').split('.');
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0').slice(0, 2));
  return amount.startsWith('-') ? -cents : cents;
}

export function fromCents(cents: number): string {
  const digits = String(Math.abs(cents)).padStart(3, '0');
  return `${cents < 0 ? '-' : ''}${digits.slice(0, -2)}.${digits.slice(-2)}`;
}

/** "Rs 12,500", with cents only when there are some. Uses Nepali digit grouping for NPR. */
export function formatMoney(cents: number, currency: string, sign: 'auto' | 'always' = 'auto'): string {
  const symbol = currency === 'NPR' ? 'Rs' : currency;
  const digits = new Intl.NumberFormat(currency === 'NPR' ? 'en-IN' : 'en', {
    minimumFractionDigits: cents % 100 ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(Math.abs(cents) / 100);
  const mark = cents < 0 ? '−' : sign === 'always' && cents > 0 ? '+' : '';
  return `${mark}${symbol} ${digits}`;
}

const signed = (t: Transaction) => (t.kind === 'income' ? 1 : -1) * toCents(t.amount);

export function accountBalance(account: Account, transactions: Transaction[]): number {
  return transactions.reduce((sum, t) => (t.account_id === account.id ? sum + signed(t) : sum), toCents(account.opening_balance));
}

export interface MonthTotals {
  /** YYYY-MM */
  month: string;
  income: number;
  expense: number;
}

/** Income and expenses for consecutive months, oldest first, including empty ones. */
export function monthlyTotals(transactions: Transaction[], lastMonth: string, count: number): MonthTotals[] {
  const months = Array.from({ length: count }, (_, i) => ({ month: addMonths(lastMonth, i - count + 1), income: 0, expense: 0 }));
  const byMonth = new Map(months.map((m) => [m.month, m]));
  for (const t of transactions) {
    const totals = byMonth.get(t.occurred_on.slice(0, 7));
    if (totals) totals[t.kind] += toCents(t.amount);
  }
  return months;
}

export function addMonths(month: string, count: number): string {
  const [year = 0, index = 1] = month.split('-').map(Number);
  const total = year * 12 + index - 1 + count;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`;
}

export interface CategoryTotal {
  category: string;
  total: number;
  count: number;
  /** Share of all spending in the month, 0 to 1. */
  share: number;
  /** Change from the month before, or null when nothing was spent then. */
  change: number | null;
}

/** Spending by category in a month, largest first. */
export function spendingByCategory(transactions: Transaction[], month: string): CategoryTotal[] {
  const sums = (key: string) => {
    const map = new Map<string, { total: number; count: number }>();
    for (const t of transactions) {
      if (t.kind !== 'expense' || !t.occurred_on.startsWith(key)) continue;
      const entry = map.get(t.category) ?? { total: 0, count: 0 };
      map.set(t.category, { total: entry.total + toCents(t.amount), count: entry.count + 1 });
    }
    return map;
  };
  const now = sums(month);
  const before = sums(addMonths(month, -1));
  const all = [...now.values()].reduce((sum, entry) => sum + entry.total, 0);
  return [...now]
    .map(([category, { total, count }]) => {
      const previous = before.get(category)?.total;
      return { category, total, count, share: total / all, change: previous ? (total - previous) / previous : null };
    })
    .sort((a, b) => b.total - a.total);
}

export interface DayTotal {
  /** YYYY-MM-DD */
  day: string;
  total: number;
}

/** Spending on each of the last days up to and including `today`, oldest first. */
export function dailySpending(transactions: Transaction[], today: string, count: number): DayTotal[] {
  const days = Array.from({ length: count }, (_, i) => ({ day: addDays(today, i - count + 1), total: 0 }));
  const byDay = new Map(days.map((d) => [d.day, d]));
  for (const t of transactions) {
    const entry = t.kind === 'expense' && byDay.get(t.occurred_on);
    if (entry) entry.total += toCents(t.amount);
  }
  return days;
}

export function addDays(day: string, count: number): string {
  return new Date(Date.parse(day) + count * 86_400_000).toISOString().slice(0, 10);
}
