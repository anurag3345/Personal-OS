import { Command } from 'cmdk';
import { CalendarDays, CircleCheck, NotebookPen, FileText, Folder, MonitorCog, Moon, Plus, RefreshCw, StickyNote, Sun, Target, Timer } from 'lucide-react';
import type { ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { modules } from '@/modules';
import { addNote, useEvents, useGoals, useJournal, useNotes, useProjects, useTasks } from '@/records';
import { newEntryPath } from '@/lib/journal-view';
import { entryTitle, isOpen } from '@/shared';
import { useUi } from '@/ui-state';
import { useCaptures, useSavePreferences, useToday, useWorkspace } from '@/workspace';
import { Dialog, DialogContent } from './ui/dialog';

export function CommandPalette() {
  const { paletteOpen, set } = useUi();
  return (
    <Dialog open={paletteOpen} onOpenChange={(open) => set({ paletteOpen: open })}>
      <DialogContent title="Search and commands" hideTitle className="gap-0 p-0">
        <Commands close={() => set({ paletteOpen: false })} />
      </DialogContent>
    </Dialog>
  );
}

function Commands({ close }: { close: () => void }) {
  const navigate = useNavigate();
  const { db, engine } = useWorkspace();
  const today = useToday();
  const tasks = useTasks()?.filter(isOpen) ?? [];
  const goals = useGoals()?.goals ?? [];
  const events = useEvents() ?? [];
  const projects = useProjects()?.projects ?? [];
  const notes = useNotes()?.notes ?? [];
  const entries = useJournal()?.entries ?? [];
  const { set } = useUi();
  const savePreferences = useSavePreferences();
  const captures = useCaptures('inbox') ?? [];
  const run = (action: () => unknown) => () => {
    close();
    void action();
  };

  return (
    <Command loop className="min-w-0">
      <Command.Input autoFocus placeholder="Go to, search or do…" className="h-13 w-full border-b bg-transparent px-5 text-base outline-none placeholder:text-muted-foreground" />
      <Command.List className="max-h-[55vh] overflow-y-auto p-2">
        <Command.Empty className="px-3 py-6 text-muted-foreground">Nothing matches.</Command.Empty>
        <Group heading="Do">
          <Item onSelect={run(() => set({ adding: 'task' }))} icon={<Plus />}>Add task</Item>
          <Item onSelect={run(() => navigate('/focus'))} icon={<Timer />}>Start a focus session</Item>
          <Item onSelect={run(() => set({ event: { day: today } }))} icon={<Plus />}>New event</Item>
          <Item onSelect={run(async () => navigate(`/mind-space/${(await addNote(db, { title: 'Untitled note' })).id}`))} icon={<Plus />}>New note</Item>
          <Item onSelect={run(() => navigate(newEntryPath(today)))} icon={<Plus />}>New journal entry</Item>
          <Item onSelect={run(() => set({ goal: 'new' }))} icon={<Plus />}>New goal</Item>
          <Item onSelect={run(() => set({ habit: 'new' }))} icon={<Plus />}>New habit</Item>
          <Item onSelect={run(() => set({ project: 'new' }))} icon={<Plus />}>New project</Item>
          <Item onSelect={run(() => set({ adding: 'expense' }))} icon={<Plus />}>Add expense</Item>
          <Item onSelect={run(() => set({ adding: 'income' }))} icon={<Plus />}>Add income</Item>
          <Item onSelect={run(() => set({ adding: 'capture' }))} icon={<Plus />}>New capture</Item>
          <Item onSelect={run(() => set({ account: 'new' }))} icon={<Plus />}>Add account</Item>
          {engine && <Item onSelect={run(() => engine.sync())} icon={<RefreshCw />}>Sync now</Item>}
          <Item onSelect={run(() => savePreferences({ theme: 'light' }))} icon={<Sun />}>Use light theme</Item>
          <Item onSelect={run(() => savePreferences({ theme: 'dark' }))} icon={<Moon />}>Use dark theme</Item>
          <Item onSelect={run(() => savePreferences({ theme: 'system' }))} icon={<MonitorCog />}>Match system theme</Item>
        </Group>
        <Group heading="Go to">
          {modules.map((m) => (
            <Item key={m.path} onSelect={run(() => navigate(m.path))} icon={<m.icon />}>{m.name}</Item>
          ))}
        </Group>
        <Group heading="Tasks">
          {tasks.slice(0, 200).map((task) => <Item key={task.id} value={`${task.title} ${task.id}`} onSelect={run(() => set({ task }))} icon={<CircleCheck />}><span className="truncate">{task.title}</span></Item>)}
        </Group>
        <Group heading="Projects">
          {projects.map((project) => <Item key={project.id} value={`${project.name} ${project.id}`} onSelect={run(() => navigate(`/projects/${project.id}`))} icon={<Folder />}><span className="truncate">{project.name}</span></Item>)}
        </Group>
        <Group heading="Notes">
          {notes.slice(0, 200).map((note) => <Item key={note.id} value={`${note.title} ${note.tags.join(' ')} ${note.id}`} onSelect={run(() => navigate(`/mind-space/${note.id}`))} icon={<FileText />}><span className="truncate">{note.title}</span></Item>)}
        </Group>
        <Group heading="Journal">
          {entries.slice(0, 200).map((entry) => <Item key={entry.id} value={`${entryTitle(entry)} ${entry.tags.join(' ')} ${entry.day} ${entry.id}`} onSelect={run(() => navigate(`/journal/${entry.id}`))} icon={<NotebookPen />}><span className="truncate">{entryTitle(entry)}</span></Item>)}
        </Group>
        <Group heading="Goals">
          {goals.map((goal) => <Item key={goal.id} value={`${goal.title} ${goal.id}`} onSelect={run(() => set({ goal }))} icon={<Target />}><span className="truncate">{goal.title}</span></Item>)}
        </Group>
        <Group heading="Events">
          {events.slice(0, 200).map((event) => <Item key={event.id} value={`${event.title} ${event.location} ${event.id}`} onSelect={run(() => set({ event }))} icon={<CalendarDays />}><span className="truncate">{event.title}</span></Item>)}
        </Group>
        <Group heading="Inbox">
          {captures.slice(0, 200).map((capture) => (
            <Item key={capture.id} value={`${capture.body} ${capture.id}`} onSelect={run(() => navigate(`/inbox?q=${encodeURIComponent(capture.body.slice(0, 60))}`))} icon={<StickyNote />}>
              <span className="truncate">{capture.body}</span>
            </Item>
          ))}
        </Group>
      </Command.List>
    </Command>
  );
}

function Group({ heading, children }: { heading: string; children: ReactNode }) {
  return (
    <Command.Group heading={heading} className="[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pt-2 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:text-muted-foreground">
      {children}
    </Command.Group>
  );
}

function Item({ icon, children, ...props }: { icon: ReactNode; children: ReactNode; value?: string; onSelect: () => void }) {
  return (
    <Command.Item className="flex min-w-0 cursor-pointer items-center gap-3 rounded-md px-3 py-2 data-[selected=true]:bg-muted [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-muted-foreground" {...props}>
      {icon}
      {children}
    </Command.Item>
  );
}
