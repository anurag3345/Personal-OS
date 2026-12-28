import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Try again.';
}

/** Only the fields that differ, so an edit elsewhere to another field is not overwritten. */
export function changed<T extends object>(values: T, existing: object): Partial<T> {
  const old = existing as Record<string, unknown>;
  return Object.fromEntries(Object.entries(values).filter(([key, value]) => JSON.stringify(old[key]) !== JSON.stringify(value))) as Partial<T>;
}
