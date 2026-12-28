import {
  CalendarDays, ChartNoAxesColumn, CircleCheck, Folder, Inbox, Lightbulb, NotebookPen, Repeat, Settings, Sun, Sunrise, Target, Timer, Wallet,
  type LucideIcon,
} from 'lucide-react';

export interface Module {
  path: string;
  name: string;
  icon: LucideIcon;
  /** What it is for, shown under its title. */
  about?: string;
}

export interface ModuleGroup {
  /** The small heading above the group. */
  name?: string;
  modules: Module[];
}

/** Every place in the app, in sidebar order. */
export const moduleGroups: ModuleGroup[] = [
  { modules: [{ path: '/', name: 'Overview', icon: Sun }] },
  {
    name: 'Productivity',
    modules: [
      { path: '/my-day', name: 'My Day', icon: Sunrise, about: 'Today only: the tasks you picked, your events and your habits. In the evening, look back and move on what is left.' },
      { path: '/tasks', name: 'Tasks', icon: CircleCheck, about: 'Everything you need to do. Move a task across the board as you work on it.' },
      { path: '/calendar', name: 'Calendar', icon: CalendarDays, about: 'Your events, with the days tasks, goals and projects are due.' },
      { path: '/focus', name: 'Focus', icon: Timer, about: 'A timer for working on one thing at a time, with breaks. It adds up how long you focused.' },
      { path: '/projects', name: 'Projects', icon: Folder, about: 'Everything that belongs together, such as a trip or a client: its tasks, milestones, notes and costs.' },
    ],
  },
  {
    name: 'Knowledge',
    modules: [
      { path: '/inbox', name: 'Inbox', icon: Inbox, about: 'A place to drop a thought quickly, before you know where it belongs. Later, turn it into a task or a note, or archive it.' },
      { path: '/mind-space', name: 'Mind Space', icon: Lightbulb, about: 'Notes and ideas you want to keep. Link them together, and the graph shows how they connect.' },
      { path: '/journal', name: 'Journal', icon: NotebookPen, about: 'Your private diary: how each day went, and a timeline of the moments that mattered.' },
    ],
  },
  {
    name: 'Life',
    modules: [
      { path: '/goals', name: 'Goals', icon: Target, about: 'Bigger things you are working toward over weeks or months. Check in on the days you make progress to build a streak.' },
      { path: '/habits', name: 'Habits', icon: Repeat, about: 'Small things you want to do again and again. Tick them off to keep your streak.' },
    ],
  },
  {
    name: 'Finance',
    modules: [
      { path: '/finance', name: 'Finance', icon: Wallet, about: 'What you have, earn and spend.' },
      { path: '/reports', name: 'Reports', icon: ChartNoAxesColumn, about: 'How your tasks, habits, projects and money are going, over any period you choose.' },
    ],
  },
  { modules: [{ path: '/settings', name: 'Settings', icon: Settings, about: 'Your account, look, devices and data.' }] },
];
export const modules = moduleGroups.flatMap((group) => group.modules);
