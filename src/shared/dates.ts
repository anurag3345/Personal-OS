import type { Preferences } from './entities.ts';

/** Timestamps are stored in UTC. These helpers show them in the owner's time zone. */

function parts(date: Date, timeZone: string) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
  return Object.fromEntries(formatter.formatToParts(date).map((part) => [part.type, part.value]));
}

/** The calendar day a moment falls on in a time zone, as YYYY-MM-DD. */
export function dayKey(date: Date, timeZone: string): string {
  const { year, month, day } = parts(date, timeZone);
  return `${year}-${month}-${day}`;
}

/** Minutes since midnight in a time zone. */
export function minuteOfDay(date: Date, timeZone: string): number {
  const { hour, minute } = parts(date, timeZone);
  return Number(hour) * 60 + Number(minute);
}

/** Whole calendar days from one day key to another. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
}

export function formatDate(
  date: Date,
  prefs: Pick<Preferences, 'timezone' | 'date_format'>,
  options: { weekday?: boolean; year?: boolean } = {},
): string {
  const key = dayKey(date, prefs.timezone);
  const show = (extra: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat('en', { timeZone: prefs.timezone, ...extra }).format(date);
  const weekday = options.weekday ? show({ weekday: 'long' }) : '';
  if (prefs.date_format === 'iso') return weekday ? `${weekday}, ${key}` : key;
  const day = String(Number(key.slice(8)));
  const month = show({ month: options.weekday ? 'long' : 'short' });
  const year = options.year ? key.slice(0, 4) : '';
  if (prefs.date_format === 'month-day') {
    return `${weekday ? `${weekday}, ` : ''}${month} ${day}${year ? `, ${year}` : ''}`;
  }
  return `${weekday ? `${weekday}, ` : ''}${day} ${month}${year ? ` ${year}` : ''}`;
}

export function formatTime(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en', { timeZone, hour: 'numeric', minute: '2-digit' }).format(date);
}

/** "9:41 AM" today, "Yesterday, 9:41 AM", then the date. */
export function formatMoment(date: Date, prefs: Pick<Preferences, 'timezone' | 'date_format'>, now = new Date()): string {
  const age = daysBetween(dayKey(date, prefs.timezone), dayKey(now, prefs.timezone));
  const time = formatTime(date, prefs.timezone);
  if (age === 0) return time;
  if (age === 1) return `Yesterday, ${time}`;
  const sameYear = dayKey(date, prefs.timezone).slice(0, 4) === dayKey(now, prefs.timezone).slice(0, 4);
  return `${formatDate(date, prefs, { year: !sameYear })}, ${time}`;
}

/** The moment when clocks in a time zone show this day and minute. */
export function zonedTime(day: string, minute: number, timeZone: string): Date {
  const wanted = Date.parse(day) + minute * 60_000;
  const shown = (at: number) => Date.parse(dayKey(new Date(at), timeZone)) + minuteOfDay(new Date(at), timeZone) * 60_000;
  // The second round settles days when the clocks change.
  let at = wanted;
  for (let i = 0; i < 2; i++) at += wanted - shown(at);
  return new Date(at);
}
