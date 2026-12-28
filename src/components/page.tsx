import { Moon, Plus, Search, Sun } from 'lucide-react';
import { useEffect, type ComponentProps, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import { cn } from '@/lib/utils';
import { modules } from '@/modules';
import { addingFor, useUi } from '@/ui-state';
import { useSavePreferences } from '@/workspace';
import { FocusPill } from './focus-parts';
import { Notices } from './notices';
import { Button } from './ui/button';

export function Page({ title, subtitle, actions, wide, children }: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  wide?: boolean;
  children: ReactNode;
}) {
  const { set } = useUi();
  const { pathname } = useLocation();
  const about = subtitle ?? modules.find((m) => m.name === title)?.about;
  useEffect(() => {
    document.title = `${title} – Personal OS`;
  }, [title]);
  return (
    <>
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 pt-5 sm:px-6 lg:px-10 lg:pt-8">
        <div className="min-w-0 flex-1">
          <h1>{title}</h1>
          {about && <p className="mt-1 max-w-2xl text-muted-foreground max-sm:hidden">{about}</p>}
        </div>
        {actions}
        <FocusPill />
        <ThemeSwitch />
        <Button variant="outline" size="icon" className="size-11 lg:hidden" aria-label="Search" title="Search (⌘K or Ctrl+K)" onClick={() => set({ paletteOpen: true })}><Search /></Button>
        <Button className="hidden lg:inline-flex" onClick={() => set({ adding: addingFor(pathname) })}><Plus /> Add</Button>
        {about && <p className="order-last basis-full text-sm text-muted-foreground sm:hidden">{about}</p>}
      </header>
      <div className={cn('w-full px-4 pt-6 pb-32 sm:px-6 lg:px-10 lg:pb-14', wide ? 'max-w-[1500px]' : 'max-w-3xl')}>
        <Notices />
        {children}
      </div>
    </>
  );
}

/** Swaps white and dark. Settings also offers the system's choice. */
function ThemeSwitch() {
  const savePreferences = useSavePreferences();
  const swap = () => void savePreferences({ theme: document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark' });
  return (
    <Button variant="outline" size="icon" className="size-11" aria-label="Switch between light and dark" title="Switch between light and dark" onClick={swap}>
      <Sun className="hidden dark:block" /><Moon className="dark:hidden" />
    </Button>
  );
}

export function Card({ className, ...props }: ComponentProps<'section'>) {
  return <section className={cn('rounded-lg bg-card p-5 sm:p-6', className)} {...props} />;
}

/** The soft panel colours. Left out, a card stays neutral. */
export type Tone = 'tone-peach' | 'tone-butter' | 'tone-sky' | 'tone-mint';

/** A card with a title, and a link to the full view when there is one. */
export function Panel({ title, to, link = 'Details', tone, className, children }: { title: string; to?: string; link?: string; tone?: Tone; className?: string; children: ReactNode }) {
  return (
    <Card aria-label={title} className={cn('flex min-w-0 flex-col gap-5', tone, className)}>
      <div className="flex items-center justify-between gap-4">
        <h2>{title}</h2>
        {to && <Link to={to} className="text-sm text-muted-foreground hover:text-foreground hover:underline">{link}</Link>}
      </div>
      <div className="flex-1">{children}</div>
    </Card>
  );
}

export function Empty({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="grid justify-items-start gap-4 py-2 text-muted-foreground">
      <p className="max-w-prose">{children}</p>
      {action}
    </div>
  );
}
