import { zodResolver } from '@hookform/resolvers/zod';
import { discardRejected, exportData, importData, retryRejected, save, type HistoryEntry } from '@/data';
import {
  accents, dateFormats, formatDate, formatMoment, logos, preferencesSchema, resolveWidgets, themes, type Accent, type Preferences, type WidgetId,
} from '@/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowLeft, ArrowRight, Check } from 'lucide-react';
import { useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { Navigate, NavLink, useParams } from 'react-router';
import { toast } from 'sonner';
import { z } from 'zod';
import { Logo } from '@/components/logo';
import { OverviewMockup, useSampleWorkspace, WidgetMockup } from '@/components/overview-mockups';
import { Page } from '@/components/page';
import { useSyncSummary } from '@/components/sync-status';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent } from '@/components/ui/dialog';
import { Field, Input, Select } from '@/components/ui/fields';
import { Segmented } from '@/components/ui/segmented';
import { Switch } from '@/components/ui/switch';
import { needsReview, useConflictHistory, useReview } from '@/conflicts';
import { describeBrowser } from '@/device';
import { logoNames } from '@/lib/logos';
import { cn, messageOf, plural } from '@/lib/utils';
import { auth, useSession } from '@/session';
import { useNow, useSavePreferences, useSyncState, useWorkspace } from '@/workspace';
import { widgets } from './overview';

const sections = {
  account: { name: 'Account', component: AccountSection },
  appearance: { name: 'Appearance', component: AppearanceSection },
  region: { name: 'Region', component: RegionSection },
  overview: { name: 'Overview', component: OverviewSection },
  sync: { name: 'Sync', component: SyncSection },
  data: { name: 'Data', component: DataSection },
};

export function SettingsPage() {
  const { section = '' } = useParams();
  if (!Object.hasOwn(sections, section)) return <Navigate to="/settings/account" replace />;
  const { component: Section } = sections[section as keyof typeof sections];
  return (
    <Page title="Settings" wide={section === 'overview'}>
      <nav aria-label="Settings" className="-mx-4 mb-8 flex gap-1 overflow-x-auto border-b px-4 md:mx-0 md:px-0">
        {Object.entries(sections).map(([key, item]) => (
          <NavLink key={key} to={`/settings/${key}`} className={({ isActive }) => cn('-mb-px -outline-offset-2 border-b-2 border-transparent px-3 py-2 font-medium text-muted-foreground hover:text-foreground', isActive && 'border-accent-ink text-foreground')}>
            {item.name}
          </NavLink>
        ))}
      </nav>
      <div className={cn('grid gap-10', section !== 'overview' && 'max-w-xl')}><Section /></div>
    </Page>
  );
}

function Block({ title, note, children }: { title: string; note?: ReactNode; children: ReactNode }) {
  return (
    <section className="grid gap-4">
      <div className="grid gap-1">
        <h2>{title}</h2>
        {note && <p className="text-muted-foreground">{note}</p>}
      </div>
      {children}
    </section>
  );
}

/* Account ------------------------------------------------------------------------------- */

const nameSchema = preferencesSchema.pick({ display_name: true });
const passwordSchema = z
  .object({ current: z.string().min(1, 'Enter your current password'), next: z.string().min(12, 'Use at least 12 characters').max(128, 'Use at most 128 characters'), repeat: z.string() })
  .refine((value) => value.next === value.repeat, { path: ['repeat'], message: 'The passwords don’t match' });

function AccountSection() {
  const { user, preferences } = useWorkspace();
  const savePreferences = useSavePreferences();
  const form = useForm({ resolver: zodResolver(nameSchema), values: { display_name: preferences.display_name || user.name } });

  return (
    <>
      <Block title="Profile" note={`Signed in as ${user.email}`}>
        <form
          className="grid gap-4"
          onSubmit={form.handleSubmit(async (values) => {
            await savePreferences(values);
            toast.success('Name saved');
          })}
        >
          <Field label="Your name" error={form.formState.errors.display_name?.message}>
            {(props) => <Input autoComplete="name" {...props} {...form.register('display_name')} />}
          </Field>
          <Button type="submit" variant="outline" className="justify-self-start" disabled={!form.formState.isDirty}>Save name</Button>
        </form>
      </Block>
      <PasswordBlock />
      <SessionsBlock />
      <SignOutBlock />
    </>
  );
}

function PasswordBlock() {
  const queryClient = useQueryClient();
  const [failure, setFailure] = useState<string>();
  const form = useForm({ resolver: zodResolver(passwordSchema), defaultValues: { current: '', next: '', repeat: '' } });
  const { errors, isSubmitting } = form.formState;
  return (
    <Block title="Password" note="Changing it signs out your other devices.">
      <form
        noValidate
        className="grid gap-4"
        onSubmit={form.handleSubmit(async ({ current, next }) => {
          setFailure(undefined);
          try {
            await auth.changePassword(current, next);
            form.reset();
            void queryClient.invalidateQueries({ queryKey: ['sessions'] });
            toast.success('Password changed');
          } catch (error) {
            setFailure(messageOf(error));
          }
        })}
      >
        <Field label="Current password" error={errors.current?.message}>
          {(props) => <Input type="password" autoComplete="current-password" {...props} {...form.register('current')} />}
        </Field>
        <Field label="New password" hint="At least 12 characters" error={errors.next?.message}>
          {(props) => <Input type="password" autoComplete="new-password" {...props} {...form.register('next')} />}
        </Field>
        <Field label="Repeat new password" error={errors.repeat?.message}>
          {(props) => <Input type="password" autoComplete="new-password" {...props} {...form.register('repeat')} />}
        </Field>
        {failure && <p role="alert" className="text-destructive">{failure}</p>}
        <Button type="submit" variant="outline" className="justify-self-start" disabled={isSubmitting}>Change password</Button>
      </form>
    </Block>
  );
}

function SessionsBlock() {
  const { preferences } = useWorkspace();
  const queryClient = useQueryClient();
  const sessions = useQuery({ queryKey: ['sessions'], queryFn: () => auth.listSessions(), retry: false });
  const revoke = useMutation({
    mutationFn: (token: string) => auth.revokeSession(token),
    onSuccess: () => {
      toast.success('Signed out that device');
      void queryClient.invalidateQueries({ queryKey: ['sessions'] });
    },
    onError: (error) => toast.error(messageOf(error)),
  });
  return (
    <Block title="Where you’re signed in">
      {sessions.isError && <p className="text-muted-foreground">{messageOf(sessions.error)}</p>}
      <ul className="divide-y">
        {sessions.data?.map((session) => (
          <li key={session.id} className="flex items-center justify-between gap-4 py-3">
            <div>
              <p>{describeBrowser(session.userAgent)}</p>
              <p className="text-sm text-muted-foreground">
                {session.current ? 'This device' : `Signed in ${formatMoment(session.createdAt, preferences)}`}
              </p>
            </div>
            {!session.current && <Button variant="outline" size="sm" disabled={revoke.isPending} onClick={() => revoke.mutate(session.token)}>Sign out</Button>}
          </li>
        ))}
      </ul>
    </Block>
  );
}

function SignOutBlock() {
  const { db, engine } = useWorkspace();
  const { forget } = useSession();
  const [unsent, setUnsent] = useState(0);
  const [busy, setBusy] = useState(false);

  async function signOut(force: boolean) {
    setBusy(true);
    try {
      if (!force) {
        // Take this device off the list on the others, unless signing out stops here.
        const id = await db.getMeta('device_id');
        const listed = (deleted_at: string | null) => id && save(db, 'devices', id, { deleted_at });
        await listed(new Date().toISOString());
        await engine.sync();
        const count = await db.outbox.where('record_id').notEqual(id ?? '').count();
        if (count) {
          await listed(null);
          return setUnsent(count);
        }
      }
      await auth.signOut();
      await db.delete();
      forget();
    } catch (error) {
      toast.error(messageOf(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Block title="Sign out" note="Removes your data from this browser. Everything that has synced stays in your database.">
      <Button variant="outline" className="justify-self-start" disabled={busy} onClick={() => void signOut(false)}>Sign out</Button>
      <Dialog open={unsent > 0} onOpenChange={(open) => !open && setUnsent(0)}>
        <DialogContent title={`${plural(unsent, 'change')} would be lost`} description="They have not reached your database. Reconnect and sync first, or export your data from Settings, then Data.">
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="destructive" disabled={busy} onClick={() => void signOut(true)}>Sign out and lose them</Button>
            <DialogClose asChild><Button>Stay signed in</Button></DialogClose>
          </div>
        </DialogContent>
      </Dialog>
    </Block>
  );
}

/* Appearance ---------------------------------------------------------------------------- */

const themeNames: Record<Preferences['theme'], string> = { system: 'Match system', light: 'Light', dark: 'Dark' };
const colorNames: Record<Accent, string> = { lemon: 'Sunrise', rhododendron: 'Rhododendron', lapis: 'Lapis', pine: 'Pine', marigold: 'Marigold', juniper: 'Juniper' };
const choice = 'grid min-w-0 gap-2 rounded-lg border-2 border-transparent bg-card p-3 text-left text-sm font-medium hover:border-input aria-pressed:border-accent-ink';

function AppearanceSection() {
  const { preferences } = useWorkspace();
  const savePreferences = useSavePreferences();
  const systemDark = useMediaQuery('(prefers-color-scheme: dark)');
  const mode = preferences.theme === 'dark' || (preferences.theme === 'system' && systemDark) ? 'dark' : 'light';
  return (
    <>
      <Block title="Light or dark">
        <Segmented label="Theme" value={preferences.theme} onChange={(theme) => void savePreferences({ theme })} options={themes.map((value) => ({ value, label: themeNames[value] }))} />
      </Block>
      <Block title="Color theme" note="Changes the whole app and the logo.">
        <div role="group" aria-label="Color theme" className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {accents.map((accent) => (
            <button key={accent} type="button" aria-pressed={accent === preferences.accent} onClick={() => void savePreferences({ accent })} className={choice}>
              <ThemeSample mode={mode} accent={accent} logo={preferences.logo} />
              <span className="flex items-center justify-between gap-2">{colorNames[accent]}{accent === preferences.accent && <Check aria-hidden className="size-4" />}</span>
            </button>
          ))}
        </div>
      </Block>
      <Block title="Logo" note="Shows in the app and on its browser tab, in the colors of your theme.">
        <div role="group" aria-label="Logo" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {logos.map((logo) => (
            <button key={logo} type="button" aria-pressed={logo === preferences.logo} onClick={() => void savePreferences({ logo })} className={choice}>
              <Logo logo={logo} className="mx-auto my-2 size-16" />
              <span className="flex items-center justify-between gap-1">{logoNames[logo]}{logo === preferences.logo && <Check aria-hidden className="size-4 shrink-0" />}</span>
            </button>
          ))}
        </div>
      </Block>
    </>
  );
}

/** A small picture of the app in one theme. */
function ThemeSample({ mode, accent, logo }: { mode: 'light' | 'dark'; accent: Accent; logo: Preferences['logo'] }) {
  return (
    <span aria-hidden data-theme={mode} data-accent={accent} className="grid gap-1.5 rounded-md border bg-background p-2">
      <span className="flex items-center gap-1.5">
        <Logo logo={logo} className="size-6" />
        <span className="h-1.5 w-8 rounded-full bg-foreground" />
        <span className="ml-auto h-3 w-6 rounded-full bg-primary" />
      </span>
      <span className="grid grid-cols-2 gap-1.5">
        {['--peach', '--butter', '--sky', '--mint'].map((panel) => <span key={panel} className="h-5 rounded-sm" style={{ background: `var(${panel})` }} />)}
      </span>
    </span>
  );
}

function useMediaQuery(query: string): boolean {
  return useSyncExternalStore((changed) => {
    const list = matchMedia(query);
    list.addEventListener('change', changed);
    return () => list.removeEventListener('change', changed);
  }, () => matchMedia(query).matches);
}

/* Region -------------------------------------------------------------------------------- */

const timezones = Intl.supportedValuesOf('timeZone');
const currencies = Intl.supportedValuesOf('currency');
const currencyName = new Intl.DisplayNames('en', { type: 'currency' });
const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function RegionSection() {
  const { preferences } = useWorkspace();
  const savePreferences = useSavePreferences();
  const now = useNow();
  // Browsers disagree on Asia/Kathmandu and Asia/Katmandu, so always offer the saved value.
  const zones = timezones.includes(preferences.timezone) ? timezones : [preferences.timezone, ...timezones];
  return (
    <Block title="Region" note={`It is ${formatMoment(now, preferences, now)}, ${formatDate(now, preferences, { weekday: true, year: true })}.`}>
      <Field label="Time zone">
        {(props) => (
          <Select {...props} value={preferences.timezone} onChange={(event) => void savePreferences({ timezone: event.target.value })}>
            {zones.map((zone) => <option key={zone} value={zone}>{zone.replaceAll('_', ' ')}</option>)}
          </Select>
        )}
      </Field>
      <Field label="Date format">
        {(props) => (
          <Select {...props} value={preferences.date_format} onChange={(event) => void savePreferences({ date_format: event.target.value as Preferences['date_format'] })}>
            {dateFormats.map((date_format) => <option key={date_format} value={date_format}>{formatDate(now, { ...preferences, date_format }, { year: true })}</option>)}
          </Select>
        )}
      </Field>
      <Field label="Week starts on">
        {(props) => (
          <Select {...props} value={preferences.week_start} onChange={(event) => void savePreferences({ week_start: Number(event.target.value) })}>
            {weekdays.map((day, index) => <option key={day} value={index}>{day}</option>)}
          </Select>
        )}
      </Field>
      <Field label="Currency" hint="New accounts in Finance start with this currency, and totals use it.">
        {(props) => (
          <Select {...props} value={preferences.currency} onChange={(event) => void savePreferences({ currency: event.target.value })}>
            {currencies.map((code) => <option key={code} value={code}>{code}, {currencyName.of(code)}</option>)}
          </Select>
        )}
      </Field>
    </Block>
  );
}

/* Overview ------------------------------------------------------------------------------ */

function OverviewSection() {
  const { preferences } = useWorkspace();
  const savePreferences = useSavePreferences();
  const sample = useSampleWorkspace();
  const list = resolveWidgets(preferences.overview_widgets);
  const shown = list.filter((w) => w.visible).map((w) => w.id);
  const store = (overview_widgets: Preferences['overview_widgets']) => void savePreferences({ overview_widgets });
  /** Puts a widget in the place of the one shown before or after it. */
  const move = (id: WidgetId, step: -1 | 1) => {
    const from = list.findIndex((w) => w.id === id);
    const to = list.findIndex((w) => w.id === shown[shown.indexOf(id) + step]);
    const next = [...list];
    next.splice(to, 0, ...next.splice(from, 1));
    store(next);
  };
  return (
    <div className="grid items-start gap-8 xl:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]">
      <section className="grid min-w-0 gap-4 max-md:hidden xl:sticky xl:top-6 xl:order-last">
        <div className="grid gap-1">
          <h2>Your Overview</h2>
          <p className="text-muted-foreground">How it looks with the widgets you have on.</p>
        </div>
        <div className="rounded-lg border p-4">
          {shown.length === 0 ? <p className="text-muted-foreground">Every widget is off.</p> : <OverviewMockup ids={shown} sample={sample} />}
        </div>
      </section>
      <Block title="Overview widgets" note="Switch on what you want to see, and use the arrows to change the order. The pictures use example data.">
        <ul className="grid gap-5 sm:grid-cols-2">
          {list.map(({ id, visible }) => {
            const { name, size } = widgets[id];
            return (
              <li key={id} className={cn('flex min-w-0 flex-col overflow-hidden rounded-lg border', size === 'full' && 'sm:col-span-2')}>
                <div className={cn('bg-background p-4 transition-opacity', !visible && 'opacity-60')}><WidgetMockup id={id} sample={sample} /></div>
                <div className="flex min-h-14 items-center gap-1 border-t px-4 py-2">
                  <span className="min-w-0 flex-1 leading-snug font-medium">{name}</span>
                  {visible && (
                    <>
                      <Button variant="ghost" size="icon" aria-label={`Move ${name} earlier`} title="Move earlier" disabled={id === shown[0]} onClick={() => move(id, -1)}><ArrowLeft /></Button>
                      <Button variant="ghost" size="icon" aria-label={`Move ${name} later`} title="Move later" disabled={id === shown.at(-1)} onClick={() => move(id, 1)}><ArrowRight /></Button>
                    </>
                  )}
                  <Switch
                    aria-label={`Show ${name}`}
                    checked={visible}
                    onCheckedChange={(on) => store(list.map((w) => (w.id === id ? { ...w, visible: on } : w)))}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      </Block>
    </div>
  );
}

/* Sync ---------------------------------------------------------------------------------- */

function SyncSection() {
  const { engine } = useWorkspace();
  const { requireSignIn } = useSession();
  const { text, detail } = useSyncSummary();
  const { phase } = useSyncState();
  return (
    <>
      <Block title={text} note={detail}>
        {phase === 'signed-out'
          ? <Button className="justify-self-start" onClick={requireSignIn}>Sign in</Button>
          : <Button variant="outline" className="justify-self-start" disabled={phase === 'syncing'} onClick={() => void engine.sync()}>Sync now</Button>}
      </Block>
      <RefusedBlock />
      <DevicesBlock />
      <HistoryBlock />
    </>
  );
}

function RefusedBlock() {
  const { db, engine } = useWorkspace();
  const { refused } = useSyncState();
  if (refused.length === 0) return null;
  return (
    <Block title="Changes the server did not accept" note="They are still on this device. Retry after updating the app or the database, or discard them.">
      <ul className="divide-y">
        {refused.map((entry) => (
          <li key={entry.seq} className="grid gap-2 py-3">
            <Values values={entry.patch} />
            <p className="text-sm text-muted-foreground">{entry.error}</p>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={async () => { await retryRejected(db, entry.seq!); await engine.sync(); }}>Retry</Button>
              <Button variant="destructive" size="sm" onClick={() => void discardRejected(db, entry.seq!)}>Discard</Button>
            </div>
          </li>
        ))}
      </ul>
    </Block>
  );
}

function DevicesBlock() {
  const { db, preferences } = useWorkspace();
  const devices = useLiveQuery(() => db.devices.filter((device) => !device.deleted_at).toArray(), [db]) ?? [];
  const thisId = useLiveQuery(() => db.getMeta('device_id'), [db]);
  const current = devices.find((device) => device.id === thisId);
  const others = devices.filter((device) => device.id !== thisId).sort((a, b) => b.last_seen_at.localeCompare(a.last_seen_at));
  const [name, setName] = useState<string>();

  return (
    <Block title="Connected devices">
      {current && (
        <form
          className="flex items-end gap-2"
          onSubmit={async (event) => {
            event.preventDefault();
            if (!name?.trim()) return;
            await save(db, 'devices', current.id, { name });
            setName(undefined);
            toast.success('Device renamed');
          }}
        >
          <div className="flex-1">
            <Field label="This device">{(props) => <Input {...props} maxLength={80} value={name ?? current.name} onChange={(event) => setName(event.target.value)} />}</Field>
          </div>
          <Button type="submit" variant="outline" disabled={!name?.trim() || name === current.name}>Rename</Button>
        </form>
      )}
      <ul className="divide-y">
        {others.map((device) => (
          <li key={device.id} className="py-3">
            <p>{device.name}</p>
            <p className="text-sm text-muted-foreground">Last used {formatMoment(new Date(device.last_seen_at), preferences)}</p>
          </li>
        ))}
      </ul>
    </Block>
  );
}

function HistoryBlock() {
  const { preferences } = useWorkspace();
  const history = useConflictHistory();
  const review = useReview();
  const settle = (entry: HistoryEntry, useOther: boolean) =>
    review(entry, useOther).then(() => toast.success(useOther ? 'Changed to the other version' : 'Kept as it is'), (error) => toast.error(messageOf(error)));
  return (
    <Block title="Edited in two places" note="For most things the newest edit is kept. For money, the first one is kept until you choose.">
      {history.isError && <p className="text-muted-foreground">Connect to the internet to see this list.</p>}
      {history.data?.length === 0 && <p>Nothing so far.</p>}
      <ul className="divide-y">
        {history.data?.map((entry) => (
          <li key={entry.id} className="grid gap-3 py-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div><p className="text-sm text-muted-foreground">Kept</p><Values values={entry.kept_values} /></div>
              <div><p className="text-sm text-muted-foreground">Other version</p><Values values={entry.lost_values} /></div>
            </div>
            <p className="text-sm text-muted-foreground">{formatMoment(new Date(entry.created_at), preferences)}</p>
            {!entry.reviewed_at && (
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant={needsReview(entry) ? 'default' : 'outline'} onClick={() => void settle(entry, false)}>Keep as it is</Button>
                <Button size="sm" variant="outline" onClick={() => void settle(entry, true)}>Use the other version</Button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </Block>
  );
}

const fieldNames: Record<string, string> = { body: 'Text', archived_at: 'Archived', deleted_at: 'Deleted', display_name: 'Your name', timezone: 'Time zone', occurred_on: 'Date', account_id: 'Account', opening_balance: 'Opening balance' };

function Values({ values }: { values: Record<string, unknown> }) {
  return (
    <dl className="grid gap-1">
      {Object.entries(values).map(([field, value]) => (
        <div key={field} className="flex gap-2">
          <dt className="shrink-0 text-muted-foreground">{fieldNames[field] ?? field.replaceAll('_', ' ')}:</dt>
          <dd className="min-w-0 break-words whitespace-pre-wrap">{value === null ? 'no' : typeof value === 'string' ? value : JSON.stringify(value)}</dd>
        </div>
      ))}
    </dl>
  );
}

/* Data ---------------------------------------------------------------------------------- */

function DataSection() {
  const { db, user } = useWorkspace();
  const input = useRef<HTMLInputElement>(null);

  async function download() {
    const blob = new Blob([JSON.stringify(await exportData(db), null, 2)], { type: 'application/json' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `personal-os-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(link.href);
  }

  async function upload(file: File) {
    try {
      const { added, updated, unchanged, skipped } = await importData(db, await file.text(), user.id);
      toast.success(`${added} added, ${updated} updated, ${unchanged} already up to date${skipped ? `, ${skipped} left out because you deleted them forever` : ''}`);
    } catch (error) {
      toast.error(messageOf(error));
    }
  }

  return (
    <>
      <Block title="Export" note="Downloads everything on this device as a JSON file. The file is not encrypted, so keep it somewhere private.">
        <Button variant="outline" className="justify-self-start" onClick={() => void download()}>Export data</Button>
      </Block>
      <Block title="Import" note="Adds records from an export. A record you already have only changes if the file has a newer version.">
        <input
          ref={input}
          type="file"
          accept="application/json,.json"
          className="hidden"
          aria-label="Export file"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) void upload(file);
          }}
        />
        <Button variant="outline" className="justify-self-start" onClick={() => input.current?.click()}>Import data</Button>
      </Block>
    </>
  );
}
