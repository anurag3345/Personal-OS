import type { Milestone, Project, Task } from './entities.ts';

export interface ProjectStatus {
  /** 0 to 100 */
  progress: number;
  /** Tasks that count, without cancelled ones. */
  tasks: { done: number; all: number };
  milestones: { done: number; all: number };
}

/** Progress set by hand wins. Otherwise it is the part of the tasks and milestones that is done. */
export function projectStatus(project: Project, tasks: Task[], milestones: Milestone[]): ProjectStatus {
  const mine = tasks.filter((t) => t.project_id === project.id && t.status !== 'cancelled');
  const steps = milestones.filter((m) => m.project_id === project.id);
  const count = { tasks: { done: mine.filter((t) => t.status === 'done').length, all: mine.length }, milestones: { done: steps.filter((m) => m.completed_at).length, all: steps.length } };
  const all = count.tasks.all + count.milestones.all;
  const worked = all ? Math.round(((count.tasks.done + count.milestones.done) / all) * 100) : 0;
  return { ...count, progress: project.status === 'completed' ? 100 : (project.progress ?? worked) };
}

export const isRunning = (project: Project): boolean => project.status !== 'completed' && project.status !== 'archived';
