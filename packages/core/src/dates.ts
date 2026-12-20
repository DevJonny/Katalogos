import type { Contact, ImportantDate, ImportantDateType, UpcomingDateOccurrence } from './types.js';

const MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/**
 * Returns the date of an ImportantDate in a specific calendar year,
 * clamping Feb 29 to Feb 28 on non-leap years.
 */
export function dateInYear(month: number, day: number, year: number): Date {
  const safeDay = month === 2 && day === 29 && !isLeapYear(year) ? 28 : day;
  return new Date(year, month - 1, safeDay);
}

/**
 * Computes the next occurrence of an annual ImportantDate on or after `fromDate` (midnight local).
 */
export function getNextOccurrence(date: ImportantDate, fromDate: Date = new Date()): Date {
  const today = new Date(fromDate.getFullYear(), fromDate.getMonth(), fromDate.getDate());
  let candidate = dateInYear(date.month, date.day, today.getFullYear());
  if (candidate < today) {
    candidate = dateInYear(date.month, date.day, today.getFullYear() + 1);
  }
  return candidate;
}

export function getDaysBetween(fromDate: Date, toDate: Date): number {
  const start = Date.UTC(fromDate.getFullYear(), fromDate.getMonth(), fromDate.getDate());
  const end = Date.UTC(toDate.getFullYear(), toDate.getMonth(), toDate.getDate());
  return Math.round((end - start) / (1000 * 60 * 60 * 24));
}

/**
 * Collects upcoming important dates across all contacts within `withinDays` (default 90 days),
 * sorted chronologically by nearest occurrence.
 */
export function getUpcomingDates(
  contacts: Contact[],
  fromDate: Date = new Date(),
  withinDays = 90,
): UpcomingDateOccurrence[] {
  const results: UpcomingDateOccurrence[] = [];

  for (const contact of contacts) {
    for (const date of contact.dates) {
      const nextOccurrence = getNextOccurrence(date, fromDate);
      const daysUntil = getDaysBetween(fromDate, nextOccurrence);
      if (daysUntil >= 0 && daysUntil <= withinDays) {
        const milestoneYears =
          date.year && nextOccurrence.getFullYear() >= date.year
            ? nextOccurrence.getFullYear() - date.year
            : undefined;

        results.push({
          contact,
          date,
          nextOccurrence,
          daysUntil,
          milestoneYears,
        });
      }
    }
  }

  return results.sort((a, b) => {
    if (a.daysUntil !== b.daysUntil) return a.daysUntil - b.daysUntil;
    return a.contact.name.localeCompare(b.contact.name);
  });
}

export function formatShortDate(month: number, day: number, year?: number): string {
  const m = MONTH_NAMES[month - 1] ?? `M${month}`;
  return year ? `${m} ${day}, ${year}` : `${m} ${day}`;
}

export function formatOrdinal(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

export function formatMilestone(type: ImportantDateType, years?: number): string | null {
  if (years === undefined || years <= 0) return null;
  if (type === 'birthday') return `Turning ${years}`;
  if (type === 'anniversary') return `${formatOrdinal(years)} anniversary`;
  return `${years} yrs`;
}

export function getDateTypeEmoji(type: ImportantDateType): string {
  switch (type) {
    case 'birthday':
      return '🎂';
    case 'anniversary':
      return '💍';
    case 'holiday':
      return '✉️';
    case 'custom':
    default:
      return '📅';
  }
}

export function toIsoDateString(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function addOneDayIso(year: number, month: number, day: number): string {
  const next = new Date(Date.UTC(year, month - 1, day + 1));
  return toIsoDateString(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate());
}
