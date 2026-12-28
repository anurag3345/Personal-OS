import { addMonths, formatMoney, monthlyTotals, spendingByCategory, type Transaction } from '@/shared';
import { ChevronLeft, ChevronRight, PiggyBank, TrendingDown, TrendingUp, type LucideIcon } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router';
import { MoneyLines, ShareRing, SpendingRing } from '@/components/charts';
import { Card, Empty, Page } from '@/components/page';
import { TransactionList } from '@/components/transaction-list';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/fields';
import { Segmented } from '@/components/ui/segmented';
import { categoryOf, monthName } from '@/lib/money-view';
import { cn, plural } from '@/lib/utils';
import { useUi } from '@/ui-state';
import { useMoney, useToday, useWorkspace, type Money } from '@/workspace';
import { FinanceHome } from './finance-home';

const views = { home: FinanceHome, categories: Categories, monthly: Monthly, transactions: Transactions };
type View = keyof typeof views;

export function FinancePage() {
  const { view = '' } = useParams();
  const navigate = useNavigate();
  const { set } = useUi();
  const money = useMoney();
  if (!Object.hasOwn(views, view)) return <Navigate to="/finance/home" replace />;
  const Current = views[view as View];
  return (
    <Page wide title="Finance">
      <Segmented
        label="Show"
        className="mb-6 flex w-full max-w-xl"
        value={view as View}
        onChange={(next) => navigate(`/finance/${next}`, { replace: true })}
        options={[{ value: 'home', label: 'Home' }, { value: 'categories', label: 'Categories' }, { value: 'monthly', label: 'Monthly' }, { value: 'transactions', label: 'History' }]}
      />
      {money && (money.all.length === 0 && view !== 'home' ? (
        <Card>
          <Empty action={<Button onClick={() => set({ adding: 'expense' })}>Add expense</Button>}>
            Add an account and your first expense to see where your money goes.
          </Empty>
        </Card>
      ) : <Current money={money} />)}
    </Page>
  );
}

function Categories({ money }: { money: Money }) {
  const { preferences: { currency } } = useWorkspace();
  const current = useToday().slice(0, 7);
  const [month, setMonth] = useState(current);
  const totals = spendingByCategory(money.transactions, month);
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
      <div>
        <SpendingRing totals={totals} currency={currency} caption={monthName(month)} />
        <div className="mt-3 flex justify-center gap-3">
          <Button variant="ghost" size="icon" className="size-11 bg-card" aria-label="Month before" onClick={() => setMonth(addMonths(month, -1))}><ChevronLeft /></Button>
          <Button variant="ghost" size="icon" className="size-11 bg-card" aria-label="Month after" disabled={month >= current} onClick={() => setMonth(addMonths(month, 1))}><ChevronRight /></Button>
        </div>
      </div>
      {totals.length === 0 ? (
        <Empty>No spending recorded in {monthName(month)}.</Empty>
      ) : (
        <ul className="grid grid-cols-2 gap-3 max-[359px]:grid-cols-1">
          {totals.map(({ category, total, count, share, change }) => {
            const { name, icon: Icon, color } = categoryOf(category);
            const percent = Math.round((change ?? 0) * 100);
            const up = percent > 0;
            return (
              <li key={category} className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-between gap-6 rounded-lg bg-card p-4">
                <div className="flex items-center gap-2.5">
                  <span className="grid size-11 shrink-0 place-items-center rounded-md bg-muted" style={{ color }}><Icon aria-hidden className="size-5" /></span>
                  <div className="min-w-0">
                    <p className="truncate font-medium">{name}</p>
                    <p className="truncate text-xs text-muted-foreground">{plural(count, 'transaction')}</p>
                  </div>
                </div>
                <div className="flex items-end justify-between gap-1">
                  <div>
                    <p className="font-num text-[clamp(0.85rem,3.8vw,1.05rem)] font-semibold tracking-tight whitespace-nowrap">{formatMoney(-total, currency)}</p>
                    {change === null
                      ? <p className="text-xs text-muted-foreground">New this month</p>
                      : percent === 0
                      ? <p className="text-xs text-muted-foreground">No change</p>
                      : (
                        <p className={cn('flex items-center gap-1 text-xs', up ? 'text-bad' : 'text-good')} title={`${up ? 'More' : 'Less'} than the month before`}>
                          {up ? <TrendingUp aria-hidden className="size-3.5" /> : <TrendingDown aria-hidden className="size-3.5" />}
                          {Math.abs(percent)}% {up ? 'more' : 'less'}
                        </p>
                      )}
                  </div>
                  <ShareRing share={share} color={color} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

const ranges = { '3': '3M', '6': '6M', '12': '1Y' } as const;

function Monthly({ money }: { money: Money }) {
  const { preferences: { currency } } = useWorkspace();
  const current = useToday().slice(0, 7);
  const [range, setRange] = useState<keyof typeof ranges>('6');
  const months = monthlyTotals(money.transactions, current, Number(range));
  // Averages leave out this month, which is not over, and months before the first record.
  const first = money.transactions.at(-1)?.occurred_on.slice(0, 7) ?? current;
  const finished = months.filter((m) => m.month < current && m.month >= first);
  const average = (pick: (m: (typeof months)[number]) => number) => (finished.length ? Math.round(finished.reduce((sum, m) => sum + pick(m), 0) / finished.length) : null);
  const expenses = average((m) => m.expense);
  const saved = average((m) => m.income - m.expense);
  const peak = months.reduce((best, m) => (m.income > best.income ? m : best));

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <Card className="min-w-0">
        <p className="text-muted-foreground">Average monthly expenses</p>
        <p className="mb-4 font-num text-3xl leading-tight font-semibold tracking-tighter">{expenses === null ? 'After one full month' : formatMoney(expenses, currency)}</p>
        <MoneyLines months={months} currency={currency} />
        <Segmented
          label="Period"
          className="mt-4 bg-inset"
          value={range}
          onChange={setRange}
          options={Object.entries(ranges).map(([value, label]) => ({ value: value as keyof typeof ranges, label }))}
        />
        <details className="mt-4">
          <summary className="cursor-pointer text-sm text-muted-foreground">Show as a table</summary>
          <table className="mt-3 w-full text-sm tabular-nums">
            <thead><tr className="text-left text-muted-foreground"><th className="py-1.5 font-medium">Month</th><th className="text-right font-medium">Income</th><th className="text-right font-medium">Expenses</th></tr></thead>
            <tbody>
              {months.map((m) => (
                <tr key={m.month} className="border-t"><td className="py-1.5">{monthName(m.month)}</td><td className="text-right">{formatMoney(m.income, currency)}</td><td className="text-right">{formatMoney(m.expense, currency)}</td></tr>
              ))}
            </tbody>
          </table>
        </details>
      </Card>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-1">
        {peak.income > 0 && <Fact icon={TrendingUp}>Your income peaked in {monthName(peak.month).split(' ')[0]} at {formatMoney(peak.income, currency)}</Fact>}
        {saved !== null && (saved >= 0
          ? <Fact icon={PiggyBank}>You saved an average of {formatMoney(saved, currency)} a month</Fact>
          : <Fact icon={TrendingDown}>You spent an average of {formatMoney(-saved, currency)} a month more than you earned</Fact>)}
      </div>
    </div>
  );
}

function Fact({ icon: Icon, children }: { icon: LucideIcon; children: ReactNode }) {
  return (
    <Card className="grid content-between gap-5 lg:text-lg">
      <span className="grid size-11 place-items-center rounded-md bg-muted text-accent-ink"><Icon aria-hidden className="size-5" /></span>
      <p>{children}</p>
    </Card>
  );
}

const PAGE = 100;

function Transactions({ money }: { money: Money }) {
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const words = query.trim().toLowerCase();
  const matches = (t: Transaction) => [t.note, categoryOf(t.category).name, money.byId.get(t.account_id)?.name ?? '', t.amount].some((text) => text.toLowerCase().includes(words));
  const found = money.all.filter(matches);
  return (
    <div className="grid max-w-3xl gap-5">
      <Input type="search" aria-label="Search transactions" placeholder="Search notes, categories or accounts" className="rounded-control bg-card" value={query} onChange={(event) => setQuery(event.target.value)} />
      {found.length === 0 && <Empty>No transactions match “{query}”.</Empty>}
      <TransactionList items={found.slice(0, limit)} money={money} />
      {found.length > limit && <Button variant="outline" className="justify-self-start" onClick={() => setLimit(limit + PAGE)}>Show more</Button>}
    </div>
  );
}
