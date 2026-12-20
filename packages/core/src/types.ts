export type ImportantDateType = 'birthday' | 'anniversary' | 'holiday' | 'custom';

export interface Address {
  street1: string;
  street2?: string;
  city: string;
  state?: string;
  postalCode: string;
  country: string;
}

export interface ImportantDate {
  id: string;
  type: ImportantDateType;
  label: string;
  /** 1-12 */
  month: number;
  /** 1-31 */
  day: number;
  /** Optional birth year or starting year (e.g., wedding year) */
  year?: number;
  /** Days before the event to fire a Google Calendar reminder (e.g., 7 days to mail a card) */
  reminderDaysBefore: number;
  /** Linked Google Calendar recurring event ID when synced */
  calendarEventId?: string;
}

export interface Contact {
  id: string;
  /** Primary display name (e.g. "Maya Lin") */
  name: string;
  /** Optional envelope greeting (e.g. "The Lin-Patel Family" or "Maya & Sam") */
  householdName?: string;
  email?: string;
  phone?: string;
  address: Address;
  notes?: string;
  tags: string[];
  dates: ImportantDate[];
  /** Canonical anchor event ID in the Katalogos Google Calendar */
  anchorEventId?: string;
  updatedAt: string;
}

export interface UpcomingDateOccurrence {
  contact: Contact;
  date: ImportantDate;
  /** Next occurrence in local calendar time */
  nextOccurrence: Date;
  /** Whole days from the reference date (0 = today) */
  daysUntil: number;
  /** Age or milestone count if year is set (e.g., 32 for 32nd birthday, 5 for 5th anniversary) */
  milestoneYears?: number;
}

export interface CalendarInfo {
  id: string;
  summary: string;
  mode: 'google' | 'demo';
  syncedAt?: string;
}

export interface StorageAdapter {
  readonly mode: 'google' | 'demo';
  init(): Promise<CalendarInfo>;
  listContacts(): Promise<Contact[]>;
  saveContact(contact: Contact): Promise<Contact>;
  deleteContact(contactId: string): Promise<void>;
}

export function createId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
  }
  const rand = Math.random().toString(36).slice(2, 10);
  const time = Date.now().toString(36);
  return `${prefix}_${time}${rand}`;
}
