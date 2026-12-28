import { LayoutGrid, Plus, Search } from 'lucide-react';
import { useEffect, type ComponentProps } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { cn } from '@/lib/utils';
import { moduleGroups, modules, type Module } from '@/modules';
import { addingFor, doneAdding, useUi } from '@/ui-state';
import { useWorkspace } from '@/workspace';
import { CommandPalette } from './command-palette';
import { FocusRunner } from './focus-parts';
import { AddDialogs } from './dialogs';
import { Logo } from './logo';
import { SyncLine } from './sync-status';
import { Dialog, DialogContent } from './ui/dialog';

const at = (path: string) => modules.find((m) => m.path === path)!;
/** The three places one tap away on a phone. */
const main = [at('/'), at('/tasks'), at('/finance')];
const settings = at('/settings');

export function Shell() {
  const { moreOpen, set } = useUi();
  const { preferences } = useWorkspace();
  useShortcuts();
  const { pathname } = useLocation();

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[264px_minmax(0,1fr)]">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-popover focus:px-4 focus:py-2">Skip to content</a>

      <aside className="sticky top-0 hidden h-dvh flex-col lg:flex">
        <Link to="/" className="flex h-24 shrink-0 items-center gap-3 px-6 text-xl font-medium">
          <Logo logo={preferences.logo} className="size-11" />
          Personal OS
        </Link>
        <div className="px-4 pb-2">
          <button type="button" className="flex w-full items-center gap-3.5 rounded-full bg-muted px-4 py-2.5 text-muted-foreground transition-colors hover:text-foreground" onClick={() => set({ paletteOpen: true })}>
            <Search aria-hidden className="size-[18px]" /> Search
          </button>
        </div>
        <nav aria-label="Main" className="flex-1 overflow-y-auto"><ModuleLinks hidden={[settings]} /></nav>
        <div className="grid gap-1 px-4 pt-2 pb-5">
          <NavLink to="/settings/sync" className="rounded-md px-4 py-1.5 hover:bg-card"><SyncLine /></NavLink>
          <SideLink module={settings} />
        </div>
      </aside>

      <main id="main" tabIndex={-1} className="min-w-0 outline-none">
        <Outlet />
      </main>

      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-40 bg-linear-to-t from-background to-transparent pt-8 pb-[max(1rem,env(safe-area-inset-bottom))] lg:hidden">
        <nav aria-label="Main" className="pointer-events-auto mx-auto flex w-fit gap-1.5 rounded-full border bg-card p-1.5 shadow-xl shadow-black/25">
          {main.map((module) => (
            <NavLink key={module.path} to={module.path} end={module.path === '/'} aria-label={module.name} title={module.name} className={({ isActive }) => cn(round, isActive ? 'bg-foreground text-background' : 'bg-inset')}>
              <module.icon className="size-[22px]" />
            </NavLink>
          ))}
          <button type="button" aria-label="More" title="More" className={cn(round, 'bg-inset')} onClick={() => set({ moreOpen: true })}><LayoutGrid className="size-[22px]" /></button>
          <button type="button" aria-label="Add" title="Add" className={cn(round, 'bg-primary text-primary-foreground')} onClick={() => set({ adding: addingFor(pathname) })}><Plus className="size-6" /></button>
        </nav>
      </div>

      <Dialog open={moreOpen} onOpenChange={(open) => set({ moreOpen: open })}>
        <DialogContent title="More">
          <nav aria-label="More" className="-mx-4"><ModuleLinks hidden={main} onClick={() => set({ moreOpen: false })} /></nav>
          <SyncLine className="px-4" />
        </DialogContent>
      </Dialog>
      <FocusRunner />
      <AddDialogs />
      <CommandPalette />
    </div>
  );
}

const round = 'grid size-[54px] place-items-center rounded-full transition-colors max-[359px]:size-12';

/** The modules under their group headings, without the ones that have a place elsewhere. */
function ModuleLinks({ hidden, onClick }: { hidden: Module[]; onClick?: () => void }) {
  return moduleGroups.map((group, i) => {
    const shown = group.modules.filter((m) => !hidden.includes(m));
    if (shown.length === 0) return null;
    return (
      <section key={group.name ?? i} aria-label={group.name} className="grid gap-0.5 px-4 pt-2 pb-2.5">
        {group.name && <h2 className="px-4 pb-1 text-[13px] font-normal text-muted-foreground">{group.name}</h2>}
        {shown.map((module) => <SideLink key={module.path} module={module} onClick={onClick} />)}
      </section>
    );
  });
}

function SideLink({ module, ...props }: { module: Module } & Omit<ComponentProps<typeof NavLink>, 'to'>) {
  return (
    <NavLink
      to={module.path}
      end={module.path === '/'}
      className={({ isActive }) => cn(
        'relative flex items-center gap-3.5 rounded-full px-4 py-1.5 transition-colors hover:bg-card max-lg:py-2.5',
        isActive && 'bg-muted font-medium hover:bg-muted [&_svg]:text-(--spot)',
      )}
      {...props}
    >
      <module.icon className="size-[18px]" />
      {module.name}
    </NavLink>
  );
}

function useShortcuts() {
  const { set } = useUi();
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        set({ ...doneAdding, paletteOpen: true, moreOpen: false });
        return;
      }
      const target = event.target as HTMLElement;
      const busy = target.closest('input, textarea, select, [contenteditable], [role="dialog"]');
      if (event.key === 'c' && !event.metaKey && !event.ctrlKey && !event.altKey && !busy) {
        event.preventDefault();
        set({ adding: 'capture' });
      }
      if (event.key === 't' && !event.metaKey && !event.ctrlKey && !event.altKey && !busy) {
        event.preventDefault();
        set({ adding: 'task' });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [set]);
}
