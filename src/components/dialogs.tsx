import { zodResolver } from '@hookform/resolvers/zod';
import { save } from '@/data';
import { accountKinds, accountSchema, formatMoney, transactionSchema, type Account, type Transaction } from '@/shared';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { accountTypes, categoriesFor } from '@/lib/money-view';
import { changed, messageOf } from '@/lib/utils';
import { useProjects, type ProjectWithStatus } from '@/records';
import { doneAdding, useUi } from '@/ui-state';
import { useMoney, useToday, useWorkspace, type Money } from '@/workspace';
import { CaptureForm } from './capture-form';
import { EventForm } from './event-form';
import { CheckinForm, GoalForm } from './goal-forms';
import { HabitForm } from './habit-form';
import { ProjectForm, ProjectOptions } from './project-form';
import { TaskForm } from './task-form';
import { Button } from './ui/button';
import { Dialog, DialogContent } from './ui/dialog';
import { Field, Input, Select } from './ui/fields';
import { Segmented } from './ui/segmented';

const amountField = { setValueAs: (value: unknown) => String(value ?? '').replaceAll(/[,\s]/g, '') };

/** Every form that opens on top of a screen. */
export function AddDialogs() {
  const { adding, transaction, account, task, goal, checkin, project, habit, event, set } = useUi();
  return (
    <>
      <Dialog open={adding !== null} onOpenChange={(open) => !open && set(doneAdding)}>
        <DialogContent title="Add">
          {adding && (
            <>
              <Segmented
                label="What to add"
                className="w-full min-w-0 bg-inset max-sm:[&>button]:px-1 max-sm:[&>button]:text-[13px]"
                value={adding}
                onChange={(next) => set({ adding: next })}
                options={[{ value: 'task', label: 'Task' }, { value: 'expense', label: 'Expense' }, { value: 'income', label: 'Income' }, { value: 'project', label: 'Project' }, { value: 'capture', label: 'Capture' }]}
              />
              {adding === 'capture' && <CaptureForm autoFocus onSaved={() => set(doneAdding)} />}
              {adding === 'task' && <TaskForm done={() => set(doneAdding)} />}
              {adding === 'project' && <ProjectForm done={() => set(doneAdding)} />}
              {(adding === 'expense' || adding === 'income') && <TransactionForm key={adding} kind={adding} done={() => set(doneAdding)} />}
            </>
          )}
        </DialogContent>
      </Dialog>
      <Dialog open={task !== null} onOpenChange={(open) => !open && set({ task: null })}>
        <DialogContent title="Edit task">{task && <TaskForm existing={task} done={() => set({ task: null })} />}</DialogContent>
      </Dialog>
      <Dialog open={event !== null} onOpenChange={(open) => !open && set({ event: null, addingProject: null })}>
        <DialogContent title={event && 'id' in event ? 'Edit event' : 'New event'}>{event && <EventForm start={event} done={() => set({ event: null, addingProject: null })} />}</DialogContent>
      </Dialog>
      <Dialog open={goal !== null} onOpenChange={(open) => !open && set({ goal: null, addingProject: null })}>
        <DialogContent title={goal === 'new' ? 'New goal' : 'Edit goal'}>
          {goal && <GoalForm existing={goal === 'new' ? undefined : goal} done={() => set({ goal: null, addingProject: null })} />}
        </DialogContent>
      </Dialog>
      <Dialog open={habit !== null} onOpenChange={(open) => !open && set({ habit: null })}>
        <DialogContent title={habit === 'new' ? 'New habit' : 'Edit habit'}>{habit && <HabitForm existing={habit === 'new' ? undefined : habit} done={() => set({ habit: null })} />}</DialogContent>
      </Dialog>
      <Dialog open={project !== null} onOpenChange={(open) => !open && set({ project: null })}>
        <DialogContent title={project === 'new' ? 'New project' : 'Edit project'}>
          {project && <ProjectForm existing={project === 'new' ? undefined : project} done={() => set({ project: null })} />}
        </DialogContent>
      </Dialog>
      <Dialog open={checkin !== null} onOpenChange={(open) => !open && set({ checkin: null })}>
        <DialogContent title="Check in" description={checkin?.title}>{checkin && <CheckinForm goal={checkin} done={() => set({ checkin: null })} />}</DialogContent>
      </Dialog>
      <Dialog open={transaction !== null} onOpenChange={(open) => !open && set({ transaction: null })}>
        <DialogContent title={transaction?.kind === 'income' ? 'Edit income' : 'Edit expense'}>
          {transaction && <TransactionForm kind={transaction.kind} existing={transaction} done={() => set({ transaction: null })} />}
        </DialogContent>
      </Dialog>
      <Dialog open={account !== null} onOpenChange={(open) => !open && set({ account: null })}>
        <DialogContent title={account === 'new' ? 'New account' : 'Edit account'}>
          {account && <AccountForm existing={account === 'new' ? undefined : account} done={() => set({ account: null })} />}
        </DialogContent>
      </Dialog>
    </>
  );
}

const transactionForm = transactionSchema.pick({ account_id: true, amount: true, category: true, occurred_on: true, note: true, project_id: true });

interface TransactionFormProps {
  kind: Transaction['kind'];
  existing?: Transaction;
  done: () => void;
}

function TransactionForm(props: TransactionFormProps) {
  const { set } = useUi();
  const money = useMoney();
  const projects = useProjects()?.projects;
  // The form takes its first values once, so it has to wait for the accounts and projects.
  if (!money || !projects) return null;
  if (money.accounts.length === 0 && !props.existing) {
    return (
      <div className="grid justify-items-start gap-4">
        <p className="text-muted-foreground">Add an account first, such as cash, a bank account or eSewa. Money always belongs to one.</p>
        <Button onClick={() => set({ ...doneAdding, account: 'new' })}>Add account</Button>
      </div>
    );
  }
  return <TransactionFields money={money} projects={projects} {...props} />;
}

function TransactionFields({ money, projects, kind, existing, done }: TransactionFormProps & { money: Money; projects: ProjectWithStatus[] }) {
  const { db } = useWorkspace();
  const addingProject = useUi((state) => state.addingProject);
  const today = useToday();
  const categories = Object.entries(categoriesFor(kind));
  // The account used last, or the only one there is.
  const recent = money.all.find((t) => money.accounts.some((a) => a.id === t.account_id))?.account_id;
  const form = useForm({
    resolver: zodResolver(transactionForm),
    defaultValues: existing
      ? { account_id: existing.account_id, amount: existing.amount, category: existing.category, occurred_on: existing.occurred_on, note: existing.note, project_id: existing.project_id ?? null }
      : { account_id: recent ?? (money.accounts.length === 1 ? money.accounts[0]!.id : ''), amount: '', category: kind === 'expense' ? 'food' : 'salary', occurred_on: today, note: '', project_id: addingProject },
  });
  const { errors, isSubmitting } = form.formState;
  const choices = existing && !money.accounts.some((a) => a.id === existing.account_id) ? [] : money.accounts;

  return (
    <form
      noValidate
      className="grid gap-4"
      onSubmit={form.handleSubmit(async (values) => {
        try {
          await save(db, 'transactions', existing?.id ?? crypto.randomUUID(), existing ? changed(values, existing) : { ...values, kind, deleted_at: null });
          toast.success(existing ? 'Changes saved' : kind === 'income' ? 'Income added' : 'Expense added');
          done();
        } catch (error) {
          toast.error(messageOf(error));
        }
      })}
    >
      <Field label="Amount" error={errors.amount?.message}>
        {(props) => <Input inputMode="decimal" autoComplete="off" autoFocus={!existing} placeholder="0" className="h-14 text-2xl font-semibold md:text-2xl" {...props} {...form.register('amount', amountField)} />}
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Category" error={errors.category?.message}>
          {(props) => <Select {...props} {...form.register('category')}>{categories.map(([id, c]) => <option key={id} value={id}>{c.name}</option>)}</Select>}
        </Field>
        {choices.length > 0 && (
          <Field label="Account" error={errors.account_id?.message}>
            {(props) => (
              <Select {...props} {...form.register('account_id')}>
                <option value="" disabled>Choose</option>
                {choices.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </Select>
            )}
          </Field>
        )}
        <Field label="Date" error={errors.occurred_on?.message}>
          {(props) => <Input type="date" {...props} {...form.register('occurred_on')} />}
        </Field>
        <Field label="Note" error={errors.note?.message}>
          {(props) => <Input autoComplete="off" placeholder="Optional" {...props} {...form.register('note')} />}
        </Field>
        {projects.length > 0 && (
          <Field label="Project">
            {(props) => <Select {...props} {...form.register('project_id', { setValueAs: (value: unknown) => value || null })}><ProjectOptions projects={projects} chosen={form.getValues('project_id')} /></Select>}
          </Field>
        )}
      </div>
      <div className="flex flex-wrap justify-between gap-2">
        {existing && (
          <Button
            variant="destructive"
            onClick={async () => {
              await save(db, 'transactions', existing.id, { deleted_at: new Date().toISOString() });
              toast.success('Deleted', { action: { label: 'Undo', onClick: () => void save(db, 'transactions', existing.id, { deleted_at: null }) } });
              done();
            }}
          >
            Delete
          </Button>
        )}
        <Button type="submit" className="ml-auto" disabled={isSubmitting}>{existing ? 'Save changes' : kind === 'income' ? 'Add income' : 'Add expense'}</Button>
      </div>
    </form>
  );
}

const accountForm = accountSchema.pick({ name: true, kind: true, opening_balance: true });

function AccountForm({ existing, done }: { existing?: Account; done: () => void }) {
  const { db, preferences } = useWorkspace();
  const money = useMoney();
  const form = useForm({
    resolver: zodResolver(accountForm),
    defaultValues: { name: existing?.name ?? '', kind: existing?.kind ?? 'cash', opening_balance: existing?.opening_balance ?? '0' },
  });
  const { errors, isSubmitting } = form.formState;
  const balance = existing ? (money?.balances.get(existing.id) ?? 0) : 0;
  return (
    <form
      noValidate
      className="grid gap-4"
      onSubmit={form.handleSubmit(async (values) => {
        try {
          await save(db, 'accounts', existing?.id ?? crypto.randomUUID(), existing ? changed(values, existing) : { ...values, currency: preferences.currency, archived_at: null, deleted_at: null });
          toast.success(existing ? 'Changes saved' : 'Account added');
          done();
        } catch (error) {
          toast.error(messageOf(error));
        }
      })}
    >
      <Field label="Name" error={errors.name?.message}>
        {(props) => <Input autoComplete="off" autoFocus={!existing} placeholder="Such as Wallet or Savings" {...props} {...form.register('name')} />}
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Type">
          {(props) => <Select {...props} {...form.register('kind')}>{accountKinds.map((kind) => <option key={kind} value={kind}>{accountTypes[kind].name}</option>)}</Select>}
        </Field>
        <Field label="Opening balance" hint={`In ${existing?.currency ?? preferences.currency}, before anything recorded here`} error={errors.opening_balance?.message}>
          {(props) => <Input inputMode="decimal" autoComplete="off" {...props} {...form.register('opening_balance', amountField)} />}
        </Field>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        {existing && (balance === 0 ? (
          <Button
            variant="destructive"
            onClick={async () => {
              await save(db, 'accounts', existing.id, { archived_at: new Date().toISOString() });
              toast.success('Account closed', { action: { label: 'Undo', onClick: () => void save(db, 'accounts', existing.id, { archived_at: null }) } });
              done();
            }}
          >
            Close account
          </Button>
        ) : (
          <p className="text-sm text-muted-foreground">You can close it when its balance is zero. It holds {formatMoney(balance, existing.currency)}.</p>
        ))}
        <Button type="submit" className="ml-auto" disabled={isSubmitting}>{existing ? 'Save changes' : 'Add account'}</Button>
      </div>
    </form>
  );
}
