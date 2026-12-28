import { daysBetween, formatDate, type Goal, type Momentum, type Preferences, type Project, type ProjectCategory, type projectCategories, type Task } from '@/shared';
import { BookOpen, Briefcase, Camera, CodeXml, Folder, Heart, House, Music, Palette, Plane, Rocket, Store, type LucideIcon } from 'lucide-react';
import { plural } from './utils';

export const statusNames: Record<Task['status'], string> = {
  inbox: 'Inbox', todo: 'Not started', doing: 'In progress', waiting: 'Waiting', done: 'Completed', cancelled: 'Cancelled',
};
export const priorityNames: Record<Task['priority'], string> = { low: 'Low', medium: 'Medium', high: 'High', urgent: 'Urgent' };

/** Each priority has one soft card colour, in both themes. */
export const priorityTints: Record<Task['priority'], string> = { low: 'tone-sky', medium: 'tone-mint', high: 'tone-butter', urgent: 'tone-peach' };

export const goalCategoryLook: Record<Goal['category'], { name: string; color: string; tone: string }> = {
  career: { name: 'Career', color: 'var(--hue-blue)', tone: 'tone-sky' },
  fitness: { name: 'Fitness', color: 'var(--hue-green)', tone: 'tone-mint' },
  learning: { name: 'Learning', color: 'var(--hue-yellow)', tone: 'tone-butter' },
  personal: { name: 'Personal', color: 'var(--hue-orange)', tone: 'tone-peach' },
  money: { name: 'Money', color: 'var(--hue-purple)', tone: '' },
  other: { name: 'Other', color: 'var(--hue-grey)', tone: '' },
};

export const projectStatusNames: Record<Project['status'], string> = { planning: 'Planning', active: 'Active', on_hold: 'On hold', completed: 'Completed', archived: 'Archived' };
export interface CategoryLook { name: string; color: string; tone: string }
export const projectCategoryLook: Record<(typeof projectCategories)[number], CategoryLook> = {
  work: { name: 'Work', color: 'var(--hue-blue)', tone: 'tone-sky' },
  personal: { name: 'Personal', color: 'var(--hue-orange)', tone: 'tone-peach' },
  learning: { name: 'Learning', color: 'var(--hue-yellow)', tone: 'tone-butter' },
  home: { name: 'Home', color: 'var(--hue-green)', tone: 'tone-mint' },
  travel: { name: 'Travel', color: 'var(--hue-green)', tone: 'tone-mint' },
  money: { name: 'Money', color: 'var(--hue-purple)', tone: '' },
  other: { name: 'Other', color: 'var(--hue-grey)', tone: '' },
};
export const categoryColorLook: Record<ProjectCategory['color'], CategoryLook> = {
  blue: { name: 'Blue', color: 'var(--hue-blue)', tone: 'tone-sky' },
  green: { name: 'Green', color: 'var(--hue-green)', tone: 'tone-mint' },
  yellow: { name: 'Yellow', color: 'var(--hue-yellow)', tone: 'tone-butter' },
  orange: { name: 'Orange', color: 'var(--hue-orange)', tone: 'tone-peach' },
  purple: { name: 'Purple', color: 'var(--hue-purple)', tone: '' },
  grey: { name: 'Grey', color: 'var(--hue-grey)', tone: '' },
};
/** How a project's category looks. One that was deleted, or has not synced yet, shows as Other. */
export function categoryLook(id: string, own: ProjectCategory[]): CategoryLook {
  const mine = own.find((c) => c.id === id);
  if (mine) return { ...(categoryColorLook[mine.color] ?? categoryColorLook.grey), name: mine.name };
  return Object.hasOwn(projectCategoryLook, id) ? projectCategoryLook[id as keyof typeof projectCategoryLook] : projectCategoryLook.other;
}
export const projectIconLook: Record<Project['icon'], { name: string; icon: LucideIcon }> = {
  folder: { name: 'Folder', icon: Folder }, briefcase: { name: 'Briefcase', icon: Briefcase }, code: { name: 'Code', icon: CodeXml }, book: { name: 'Book', icon: BookOpen },
  home: { name: 'House', icon: House }, plane: { name: 'Plane', icon: Plane }, heart: { name: 'Heart', icon: Heart }, camera: { name: 'Camera', icon: Camera },
  music: { name: 'Music', icon: Music }, palette: { name: 'Palette', icon: Palette }, store: { name: 'Shop', icon: Store }, rocket: { name: 'Rocket', icon: Rocket },
};
export const momentumNames: Record<Momentum, string> = { accelerating: 'Accelerating', coasting: 'Coasting', stalling: 'Stalling' };

export function dayName(day: string, today: string, preferences: Preferences): string {
  const away = daysBetween(today, day);
  if (away === 0) return 'Today';
  if (away === 1) return 'Tomorrow';
  if (away === -1) return 'Yesterday';
  return formatDate(new Date(`${day}T12:00:00Z`), { ...preferences, timezone: 'UTC' }, { year: day.slice(0, 4) !== today.slice(0, 4) });
}

export function dueText(day: string | null, today: string): string {
  if (!day) return 'No due date';
  const away = daysBetween(today, day);
  if (away === 0) return 'Due today';
  return away > 0 ? `Due in ${plural(away, 'day')}` : `${plural(-away, 'day')} overdue`;
}

export function repeatText({ unit, every }: NonNullable<Task['repeats']>): string {
  return every === 1 ? `Every ${unit}` : `Every ${every} ${unit}s`;
}
