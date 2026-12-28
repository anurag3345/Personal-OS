import { daysBetween, formatDate, formatMoney, toCents, type Transaction } from '@/shared';
import { ChevronRight } from 'lucide-react';
import { categoryOf } from '@/lib/money-view';
import { useUi } from '@/ui-state';
import { useToday, useWorkspace, type Money } from '@/workspace';

/** Transactions grouped by day, newest first. */
export function TransactionList({ items, money }: { items: Transaction[]; money: Money }) {
  const { preferences } = useWorkspace();
  const today = useToday();
  const days = Map.groupBy(items, (item) => item.occurred_on);
  return (
    <div className="grid gap-5">
      {[...days].map(([day, list]) => {
        const age = daysBetween(day, today);
        // Noon keeps the calendar day the same in every time zone that is shown.
        const date = formatDate(new Date(`${day}T12:00:00Z`), { ...preferences, timezone: 'UTC' }, { year: day.slice(0, 4) !== today.slice(0, 4) });
        const relative = age === 0 ? 'Today' : age === 1 ? 'Yesterday' : null;
        return (
          <section key={day}>
            <h3 className="mb-2 px-1 font-medium">{relative ?? date}{relative && <span className="ml-2 text-sm font-normal text-muted-foreground">{date}</span>}</h3>
            <ul className="grid gap-2">{list.map((item) => <Row key={item.id} item={item} money={money} />)}</ul>
          </section>
        );
      })}
    </div>
  );
}

function Row({ item, money }: { item: Transaction; money: Money }) {
  const { set } = useUi();
  const { db } = useWorkspace();
  const { name, icon: Icon, color } = categoryOf(item.category);
  const account = money.byId.get(item.account_id);
  const amount = toCents(item.amount) * (item.kind === 'income' ? 1 : -1);
  return (
    <li>
      <button type="button" onClick={() => void db.transactions.get(item.id).then((fresh) => fresh && set({ transaction: fresh }))} className="flex w-full items-center gap-3.5 rounded-lg bg-card p-3 text-left transition-colors hover:bg-muted">
        <span className="grid size-11 shrink-0 place-items-center rounded-md bg-muted" style={{ color }}><Icon className="size-5" /></span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{item.note || name}</span>
          <span className="block truncate text-sm text-muted-foreground">{item.note ? `${name}, ` : ''}{account?.name ?? 'Deleted account'}</span>
        </span>
        <span className="font-num text-sm font-semibold whitespace-nowrap">{formatMoney(amount, account?.currency ?? 'NPR', 'always')}</span>
        <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      </button>
    </li>
  );
}
