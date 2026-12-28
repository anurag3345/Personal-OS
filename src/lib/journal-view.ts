import { Annoyed, Frown, Laugh, Meh, Smile, type LucideIcon } from 'lucide-react';

/** From 1 to 5, as they are stored. */
export const moods: { value: number; name: string; icon: LucideIcon; tone: string }[] = [
  { value: 1, name: 'Hard', icon: Frown, tone: 'tone-peach' },
  { value: 2, name: 'Low', icon: Annoyed, tone: 'tone-peach' },
  { value: 3, name: 'Okay', icon: Meh, tone: 'tone-butter' },
  { value: 4, name: 'Good', icon: Smile, tone: 'tone-mint' },
  { value: 5, name: 'Great', icon: Laugh, tone: 'tone-mint' },
];
export const moodOf = (value: number | null) => moods.find((m) => m.value === value);

/** Where a new entry for a day is written. It is only saved once it has something in it. */
export const newEntryPath = (day: string) => `/journal/${crypto.randomUUID()}?day=${day}`;
