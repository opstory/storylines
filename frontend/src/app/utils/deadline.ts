/**
 * Todo deadlines are an exact date and time, precise to the minute.
 * Seconds and milliseconds are always zeroed so a deadline round-trips
 * through the backend and back unchanged.
 */

export type DeadlineUnit = 'minute' | 'hour' | 'day' | 'month' | 'year';

/** "HH:mm", the format a native `<input type="time">` reads and writes. */
export function formatTimeOfDay(date: Date): string {
  const hours = `${date.getHours()}`.padStart(2, '0');
  const minutes = `${date.getMinutes()}`.padStart(2, '0');
  return `${hours}:${minutes}`;
}

/** Applies a "HH:mm" time to a date. Falls back to the date's own time if unparseable. */
export function combineDateAndTime(date: Date, time: string): Date {
  const combined = new Date(date);
  const [hours, minutes] = time.split(':').map(Number);

  if (!Number.isNaN(hours) && !Number.isNaN(minutes)) combined.setHours(hours, minutes);

  combined.setSeconds(0, 0);
  return combined;
}

/** Now, advanced by one of the given unit. */
export function nextDeadline(unit: DeadlineUnit): Date {
  const date = new Date();
  date.setSeconds(0, 0);

  switch (unit) {
    case 'minute':
      date.setMinutes(date.getMinutes() + 1);
      break;
    case 'hour':
      date.setHours(date.getHours() + 1);
      break;
    case 'day':
      date.setDate(date.getDate() + 1);
      break;
    case 'month':
      date.setMonth(date.getMonth() + 1);
      break;
    case 'year':
      date.setFullYear(date.getFullYear() + 1);
      break;
  }

  return date;
}
