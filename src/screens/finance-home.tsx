import { formatMoney, monthlyTotals, spendingByCategory } from '@/shared';
import { ArrowDown, ArrowUp, Plus, TrendingDown, TrendingUp } from 'lucide-react';
import { Link } from 'react-router';
import { SpendingRing } from '@/components/charts';
import { TransactionList } from '@/components/transaction-list';
import { accountTypes, monthName } from '@/lib/money-view';
import { plural } from '@/lib/utils';
import { useUi } from '@/ui-state';
import { useToday, useWorkspace, type Money } from '@/workspace';

const RECENT = 6;
const soft = (color: string) => ({ color, background: `color-mix(in srgb, ${color} 18%, transparent)` });

export function FinanceHome({ money }: { money: Money }) {
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)] lg:gap-8">
      <div className="grid min-w-0 gap-6">
        <Balance money={money} />
        <Accounts money={money} />
      </div>
      {money.all.length > 0 && (
        <>
          <div className="lg:row-span-2"><Spending money={money} /></div>
          <Recent money={money} />
        </>
      )}
    </div>
  );
}

function Balance({ money }: { money: Money }) {
  const { preferences: { currency } } = useWorkspace();
  const { set } = useUi();
  const month = useToday().slice(0, 7);
  const { income = 0, expense = 0 } = monthlyTotals(money.transactions, month, 1)[0] ?? {};
  const net = income - expense;
  const Trend = net < 0 ? TrendingDown : TrendingUp;
  return (
    <section aria-label="Total balance" className="grid gap-4">
      <div className="rounded-xl px-5 py-8 text-center tone-butter">
        <p className="text-muted-foreground">Total balance</p>
        <p className="font-num text-[clamp(2rem,8vw,2.9rem)] leading-tight font-semibold tracking-tighter">{formatMoney(money.total, currency)}</p>
        <p className="mx-auto mt-1 flex w-fit items-center gap-1.5 rounded-control bg-muted px-3 py-1 text-sm font-medium">
          <Trend aria-hidden className="size-4" />{formatMoney(net, currency, 'always')} this month
        </p>
        <div className="mx-auto mt-7 grid max-w-md grid-cols-2 gap-2">
          <Flow icon={ArrowDown} tint="var(--good)" amount={formatMoney(income, currency, 'always')} label="Income" />
          <Flow icon={ArrowUp} tint="var(--bad)" amount={formatMoney(-expense, currency)} label="Expenses" />
        </div>
        {money.hasOtherCurrencies && <p className="mt-4 text-sm">Accounts in other currencies are not included.</p>}
      </div>
      <div className="scroll-row -mx-4 gap-2.5 px-4 sm:mx-0 sm:px-0">
        {([['expense', 'Add expense', 'var(--bad)'], ['income', 'Add income', 'var(--good)'], ['capture', 'Capture', 'var(--hue-blue)']] as const).map(([kind, label, tint]) => (
          <button key={kind} type="button" onClick={() => set({ adding: kind })} className="flex h-13 shrink-0 items-center gap-2.5 rounded-control bg-card pr-5 pl-3.5 font-medium transition-colors hover:bg-muted">
            <span className="grid size-6 place-items-center rounded-sm" style={soft(tint)}><Plus aria-hidden className="size-4" strokeWidth={2.5} /></span>
            {label}
          </button>
        ))}
      </div>
    </section>
  );
}

function Flow({ icon: Icon, tint, amount, label }: { icon: typeof ArrowUp; tint: string; amount: string; label: string }) {
  return (
    <div className="flex min-w-0 flex-wrap items-center justify-center gap-x-2.5 gap-y-1">
      <span className="grid size-10 shrink-0 place-items-center rounded-md" style={soft(tint)}><Icon aria-hidden className="size-5" /></span>
      <span className="text-left">
        <span className="block font-num text-[clamp(0.9rem,4vw,1.2rem)] leading-tight font-semibold tracking-tight whitespace-nowrap">{amount}</span>
        <span className="block text-sm text-muted-foreground">{label}</span>
      </span>
    </div>
  );
}

function Accounts({ money }: { money: Money }) {
  const { set } = useUi();
  const counts = Map.groupBy(money.all, (t) => t.account_id);
  return (
    <section aria-label="Accounts" className="scroll-row -mx-4 scroll-px-4 gap-3 px-4 sm:mx-0 sm:px-0">
      {money.accounts.map((account) => {
        const { icon: Icon } = accountTypes[account.kind];
        return (
          <button key={account.id} type="button" onClick={() => set({ account })} className="grid w-44 shrink-0 snap-start grid-cols-[minmax(0,1fr)] content-between gap-7 rounded-lg bg-card p-4 text-left transition-colors hover:bg-muted">
            <span className="flex min-w-0 items-center gap-2.5">
              <span className="grid size-10 shrink-0 place-items-center rounded-md bg-muted"><Icon aria-hidden className="size-[18px] text-accent-ink" /></span>
              <span className="truncate font-medium">{account.name}</span>
            </span>
            <span>
              <span className="block truncate font-num text-lg font-semibold tracking-tight">{formatMoney(money.balances.get(account.id) ?? 0, account.currency)}</span>
              <span className="text-sm text-muted-foreground">{plural(counts.get(account.id)?.length ?? 0, 'transaction')}</span>
            </span>
          </button>
        );
      })}
      <button type="button" onClick={() => set({ account: 'new' })} className="grid min-h-36 w-36 shrink-0 place-content-center justify-items-center gap-2 rounded-lg border-2 border-dashed font-medium text-muted-foreground transition-colors hover:bg-card hover:text-foreground">
        <Plus aria-hidden className="size-5" /> Add account
      </button>
    </section>
  );
}

function Recent({ money }: { money: Money }) {
  return (
    <section aria-label="Recent transactions">
      <Heading title="Transactions" to={money.all.length > RECENT ? '/finance/transactions' : undefined} link={`See all ${money.all.length}`} />
      <TransactionList items={money.all.slice(0, RECENT)} money={money} />
    </section>
  );
}

function Spending({ money }: { money: Money }) {
  const { preferences: { currency } } = useWorkspace();
  const month = useToday().slice(0, 7);
  return (
    <section aria-label="Spending">
      <Heading title="Spending" to="/finance/categories" link="Statistics" />
      <SpendingRing totals={spendingByCategory(money.transactions, month)} currency={currency} caption={monthName(month)} />
    </section>
  );
}

function Heading({ title, to, link }: { title: string; to?: string; link: string }) {
  return (
    <div className="mb-3 flex items-baseline justify-between gap-4 px-1">
      <h2>{title}</h2>
      {to && <Link to={to} className="text-sm text-accent-ink underline underline-offset-4">{link}</Link>}
    </div>
  );
}
