import type { Task } from './entities.ts';
import { isOpen } from './tasks.ts';

/** Whether an open task belongs to a day: due or picked for it, or left over from an earlier day. */
export function belongsToday(task: Task, today: string): boolean {
  return isOpen(task) && [task.due_on, task.planned_on].some((day) => typeof day === 'string' && day <= today);
}

export const belongsOn = (task: Task, day: string): boolean => isOpen(task) && (task.due_on === day || task.planned_on === day);

/** Moves a task to a day. A due date only changes when it would be missed. */
export function moveTo(task: Task, day: string): Pick<Task, 'planned_on'> & Partial<Pick<Task, 'due_on'>> {
  return task.due_on !== null && task.due_on < day ? { due_on: day, planned_on: null } : { planned_on: day };
}
