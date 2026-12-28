import { describe, expect, it } from 'vitest';
import { belongsToday, habitOn, habitRate, habitStatus, moveTo, type Habit, type HabitLog, type Task } from '@/shared';

const habit = (more: Partial<Habit> = {}) => ({ id: 'h', title: 'Read', description: '', category: 'learning', weekdays: [], per_week: 7, start_on: '2026-12-01', goal_id: null, archived_at: null, deleted_at: null, rev: 0, created_at: '', updated_at: '', ...more }) as Habit;
const logs = (...days: string[]) => days.map((day) => ({ id: day, habit_id: 'h', day, deleted_at: null }) as HabitLog);
// 2026-12-28 is a Monday.
const today = '2026-12-28';

describe('habits', () => {
  it('counts days in a row, and today is not missed until it is over', () => {
    const status = habitStatus(habit(), logs('2026-12-20', '2026-12-21', '2026-12-22', '2026-12-26', '2026-12-27'), today, 0);
    expect(status).toMatchObject({ streak: 2, longest: 3, doneToday: false, dueToday: true });
    expect(habitStatus(habit(), logs('2026-12-26'), today, 0).streak).toBe(0);
  });

  it('skips the days a habit is not planned for', () => {
    const chosen = habit({ weekdays: [1, 3, 5] });
    expect(habitOn(chosen, '2026-12-27')).toBe(false);
    expect(habitStatus(chosen, logs('2026-12-23', '2026-12-25', '2026-12-28'), today, 0)).toMatchObject({ streak: 3, doneToday: true, thisWeek: { done: 1, target: 3 } });
  });

  it('counts weeks for a habit with a number of days a week', () => {
    const flexible = habit({ per_week: 2, start_on: '2026-12-13' });
    const status = habitStatus(flexible, logs('2026-12-14', '2026-12-15', '2026-12-20', '2026-12-26', '2026-12-27'), today, 0);
    expect(status).toMatchObject({ streak: 2, longest: 2, thisWeek: { done: 1, target: 2 } });
  });

  it('works out how often it happened, from its start until it was stopped', () => {
    const days = new Set(['2026-12-01', '2026-12-02', '2026-12-09']);
    expect(habitRate(habit(), days, '2026-11-01', '2026-12-04', 'Asia/Kathmandu')).toEqual({ done: 2, planned: 4 });
    expect(habitRate(habit({ archived_at: '2026-12-02T06:00:00.000Z' }), days, '2026-11-01', today, 'Asia/Kathmandu')).toEqual({ done: 2, planned: 2 });
    expect(habitRate(habit(), days, '2026-10-01', '2026-10-31', 'Asia/Kathmandu')).toEqual({ done: 0, planned: 0 });
  });
});

describe('My Day', () => {
  const task = (more: Partial<Task>) => ({ status: 'todo', due_on: null, planned_on: null, ...more }) as Task;
  it('keeps unfinished tasks until they are moved', () => {
    expect(belongsToday(task({ planned_on: '2026-12-25' }), today)).toBe(true);
    expect(belongsToday(task({ due_on: today }), today)).toBe(true);
    expect(belongsToday(task({ due_on: '2026-12-29' }), today)).toBe(false);
    expect(belongsToday(task({ due_on: today, status: 'done' }), today)).toBe(false);
    expect(belongsToday(task({}), today)).toBe(false);
  });

  it('changes a due date only when it would be missed', () => {
    expect(moveTo(task({ due_on: today }), '2026-12-29')).toEqual({ due_on: '2026-12-29', planned_on: null });
    expect(moveTo(task({ due_on: '2027-01-05', planned_on: today }), '2026-12-29')).toEqual({ planned_on: '2026-12-29' });
  });
});
