import { formatEnvelopeBlock, formatSingleLineAddress } from './address.js';
import { addOneDayIso, getDateTypeEmoji, toIsoDateString } from './dates.js';
import type { CalendarInfo, Contact, ImportantDate, StorageAdapter } from './types.js';

const CALENDAR_API_BASE = 'https://www.googleapis.com/calendar/v3';
export const KATALOGOS_CALENDAR_SUMMARY = 'Katalogos Address Book';
export const KATALOGOS_CALENDAR_MARKER = '[katalogos:v1]';
const KATALOGOS_VERSION = '1';
const ANCHOR_DATE_START = '2000-01-01';
const ANCHOR_DATE_END = '2000-01-02';

export interface GoogleCalendarAdapterOptions {
  getAccessToken: () => Promise<string>;
  calendarName?: string;
  fetchImpl?: typeof fetch;
}

interface GoogleCalendarListItem {
  id: string;
  summary?: string;
  description?: string;
}

interface GoogleCalendarEvent {
  id?: string;
  summary?: string;
  location?: string;
  description?: string;
  start?: { date?: string; dateTime?: string };
  end?: { date?: string; dateTime?: string };
  recurrence?: string[];
  transparency?: 'opaque' | 'transparent';
  reminders?: {
    useDefault: boolean;
    overrides?: Array<{ method: 'popup' | 'email'; minutes: number }>;
  };
  extendedProperties?: {
    private?: Record<string, string>;
  };
  status?: string;
}

interface StoredContactPayload {
  id: string;
  name: string;
  householdName?: string;
  email?: string;
  phone?: string;
  address: Contact['address'];
  notes?: string;
  tags: string[];
  updatedAt: string;
}

interface StoredDatePayload {
  id: string;
  type: ImportantDate['type'];
  label: string;
  month: number;
  day: number;
  year?: number;
  reminderDaysBefore: number;
}

export class GoogleCalendarApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'GoogleCalendarApiError';
    this.status = status;
  }
}

export class GoogleCalendarAdapter implements StorageAdapter {
  readonly mode = 'google' as const;
  private readonly getAccessToken: () => Promise<string>;
  private readonly calendarName: string;
  private readonly fetchImpl: typeof fetch;
  private calendarId: string | null = null;
  private calendarSummary: string;

  constructor(options: GoogleCalendarAdapterOptions) {
    this.getAccessToken = options.getAccessToken;
    this.calendarName = options.calendarName ?? KATALOGOS_CALENDAR_SUMMARY;
    this.calendarSummary = this.calendarName;
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const token = await this.getAccessToken();
    const response = await this.fetchImpl(`${CALENDAR_API_BASE}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        ...(init.headers ?? {}),
      },
    });

    if (response.status === 204) {
      return undefined as T;
    }

    const text = await response.text();
    if (!response.ok) {
      let detail = text;
      try {
        const parsed = JSON.parse(text) as { error?: { message?: string } };
        if (parsed.error?.message) detail = parsed.error.message;
      } catch {
        // keep raw text
      }
      throw new GoogleCalendarApiError(
        response.status,
        `Google Calendar API error (${response.status}): ${detail}`,
      );
    }

    return text ? (JSON.parse(text) as T) : (undefined as T);
  }

  /**
   * Finds the existing dedicated Katalogos secondary calendar, or creates it if missing.
   */
  async init(): Promise<CalendarInfo> {
    let pageToken: string | undefined;
    let found: GoogleCalendarListItem | undefined;

    do {
      const params = new URLSearchParams({ minAccessRole: 'writer' });
      if (pageToken) params.set('pageToken', pageToken);
      const list = await this.request<{
        items?: GoogleCalendarListItem[];
        nextPageToken?: string;
      }>(`/users/me/calendarList?${params.toString()}`);

      found = list.items?.find(
        (cal) =>
          cal.description?.includes(KATALOGOS_CALENDAR_MARKER) ||
          cal.summary === this.calendarName,
      );
      pageToken = list.nextPageToken;
    } while (!found && pageToken);

    if (found) {
      this.calendarId = found.id;
      this.calendarSummary = found.summary ?? this.calendarName;
    } else {
      const created = await this.request<GoogleCalendarListItem>('/calendars', {
        method: 'POST',
        body: JSON.stringify({
          summary: this.calendarName,
          description: `Addresses & linked important dates managed by Katalogos. ${KATALOGOS_CALENDAR_MARKER}`,
        }),
      });
      this.calendarId = created.id;
      this.calendarSummary = created.summary ?? this.calendarName;
    }

    return {
      id: this.calendarId,
      summary: this.calendarSummary,
      mode: 'google',
      syncedAt: new Date().toISOString(),
    };
  }

  private async ensureCalendarId(): Promise<string> {
    if (!this.calendarId) {
      await this.init();
    }
    return this.calendarId!;
  }

  private async listRawKatalogosEvents(contactId?: string): Promise<GoogleCalendarEvent[]> {
    const calendarId = await this.ensureCalendarId();
    const events: GoogleCalendarEvent[] = [];
    let pageToken: string | undefined;

    do {
      const params = new URLSearchParams({
        maxResults: '2500',
        singleEvents: 'false',
        showDeleted: 'false',
      });
      params.append('privateExtendedProperty', `katalogosVersion=${KATALOGOS_VERSION}`);
      if (contactId) {
        params.append('privateExtendedProperty', `katalogosContactId=${contactId}`);
      }
      if (pageToken) params.set('pageToken', pageToken);

      const page = await this.request<{
        items?: GoogleCalendarEvent[];
        nextPageToken?: string;
      }>(`/calendars/${encodeURIComponent(calendarId)}/events?${params.toString()}`);

      if (page.items) {
        events.push(...page.items.filter((ev) => ev.status !== 'cancelled'));
      }
      pageToken = page.nextPageToken;
    } while (pageToken);

    return events;
  }

  async listContacts(): Promise<Contact[]> {
    const events = await this.listRawKatalogosEvents();
    const contactsById = new Map<string, Contact>();
    const datesByContactId = new Map<string, ImportantDate[]>();

    for (const ev of events) {
      const props = ev.extendedProperties?.private;
      if (!props) continue;

      if (props.katalogosType === 'contact_anchor' && props.katalogosPayload) {
        try {
          const payload = JSON.parse(props.katalogosPayload) as StoredContactPayload;
          contactsById.set(payload.id, {
            ...payload,
            tags: Array.isArray(payload.tags) ? payload.tags : [],
            dates: [],
            anchorEventId: ev.id,
          });
        } catch {
          // Ignore malformed event
        }
      } else if (
        props.katalogosType === 'date' &&
        props.katalogosContactId &&
        props.katalogosDatePayload
      ) {
        try {
          const datePayload = JSON.parse(props.katalogosDatePayload) as StoredDatePayload;
          const list = datesByContactId.get(props.katalogosContactId) ?? [];
          list.push({
            ...datePayload,
            calendarEventId: ev.id,
          });
          datesByContactId.set(props.katalogosContactId, list);
        } catch {
          // Ignore malformed date event
        }
      }
    }

    const contacts: Contact[] = [];
    for (const [id, contact] of contactsById.entries()) {
      const dates = datesByContactId.get(id) ?? [];
      dates.sort((a, b) => (a.month !== b.month ? a.month - b.month : a.day - b.day));
      contacts.push({ ...contact, dates });
    }

    contacts.sort((a, b) => a.name.localeCompare(b.name));
    return contacts;
  }

  private buildContactDescription(contact: Contact): string {
    const sections: string[] = [
      '📬 Mailing Address:',
      formatEnvelopeBlock(contact),
    ];
    const details: string[] = [];
    if (contact.phone?.trim()) details.push(`Phone: ${contact.phone.trim()}`);
    if (contact.email?.trim()) details.push(`Email: ${contact.email.trim()}`);
    if (contact.tags.length > 0) details.push(`Tags: ${contact.tags.join(', ')}`);
    if (details.length > 0) {
      sections.push('', details.join('\n'));
    }
    if (contact.notes?.trim()) {
      sections.push('', `Notes:\n${contact.notes.trim()}`);
    }
    sections.push('', '— Managed by Katalogos');
    return sections.join('\n');
  }

  private buildAnchorEventBody(contact: Contact): GoogleCalendarEvent {
    const payload: StoredContactPayload = {
      id: contact.id,
      name: contact.name,
      householdName: contact.householdName || undefined,
      email: contact.email || undefined,
      phone: contact.phone || undefined,
      address: contact.address,
      notes: contact.notes || undefined,
      tags: contact.tags,
      updatedAt: contact.updatedAt,
    };

    return {
      summary: `📇 ${contact.name} (Katalogos Contact)`,
      location: formatSingleLineAddress(contact.address),
      description: this.buildContactDescription(contact),
      start: { date: ANCHOR_DATE_START },
      end: { date: ANCHOR_DATE_END },
      transparency: 'transparent',
      reminders: { useDefault: false, overrides: [] },
      extendedProperties: {
        private: {
          katalogosVersion: KATALOGOS_VERSION,
          katalogosType: 'contact_anchor',
          katalogosContactId: contact.id,
          katalogosPayload: JSON.stringify(payload),
        },
      },
    };
  }

  private buildDateEventBody(contact: Contact, date: ImportantDate): GoogleCalendarEvent {
    const startYear = date.year && date.year >= 1900 ? date.year : new Date().getFullYear();
    const startDate = toIsoDateString(startYear, date.month, date.day);
    const endDate = addOneDayIso(startYear, date.month, date.day);
    const emoji = getDateTypeEmoji(date.type);
    const title = date.label.toLowerCase().includes(contact.name.toLowerCase())
      ? `${emoji} ${date.label}`
      : `${emoji} ${contact.name} — ${date.label}`;

    const reminderOverrides: Array<{ method: 'popup' | 'email'; minutes: number }> = [];
    if (date.reminderDaysBefore > 0) {
      // All-day events start at 00:00; reminding N days before minus 9 hours fires at 09:00 local time.
      const minutesBefore = Math.max(60, date.reminderDaysBefore * 24 * 60 - 9 * 60);
      reminderOverrides.push({ method: 'popup', minutes: minutesBefore });
    }
    // Morning-of reminder (0 minutes before midnight, or 15 hours earlier if needed; Google accepts 0)
    reminderOverrides.push({ method: 'popup', minutes: 0 });

    const datePayload: StoredDatePayload = {
      id: date.id,
      type: date.type,
      label: date.label,
      month: date.month,
      day: date.day,
      year: date.year,
      reminderDaysBefore: date.reminderDaysBefore,
    };

    return {
      summary: title,
      location: formatSingleLineAddress(contact.address),
      description: this.buildContactDescription(contact),
      start: { date: startDate },
      end: { date: endDate },
      recurrence: ['RRULE:FREQ=YEARLY'],
      transparency: 'transparent',
      reminders: {
        useDefault: false,
        overrides: reminderOverrides,
      },
      extendedProperties: {
        private: {
          katalogosVersion: KATALOGOS_VERSION,
          katalogosType: 'date',
          katalogosContactId: contact.id,
          katalogosDateId: date.id,
          katalogosDatePayload: JSON.stringify(datePayload),
        },
      },
    };
  }

  async saveContact(input: Contact): Promise<Contact> {
    const calendarId = await this.ensureCalendarId();
    const encodedCalId = encodeURIComponent(calendarId);
    const contact: Contact = {
      ...input,
      updatedAt: new Date().toISOString(),
    };

    // 1. Upsert canonical contact anchor event
    const anchorBody = this.buildAnchorEventBody(contact);
    let anchorEventId = contact.anchorEventId;

    if (anchorEventId) {
      const updated = await this.request<GoogleCalendarEvent>(
        `/calendars/${encodedCalId}/events/${encodeURIComponent(anchorEventId)}`,
        { method: 'PUT', body: JSON.stringify(anchorBody) },
      );
      anchorEventId = updated.id ?? anchorEventId;
    } else {
      const created = await this.request<GoogleCalendarEvent>(
        `/calendars/${encodedCalId}/events`,
        { method: 'POST', body: JSON.stringify(anchorBody) },
      );
      anchorEventId = created.id;
    }

    // 2. Reconcile linked important date events
    const existingEvents = await this.listRawKatalogosEvents(contact.id);
    const existingDateEvents = new Map<string, GoogleCalendarEvent>();
    for (const ev of existingEvents) {
      const props = ev.extendedProperties?.private;
      if (props?.katalogosType === 'date' && props.katalogosDateId && ev.id) {
        existingDateEvents.set(props.katalogosDateId, ev);
      }
    }

    const savedDates: ImportantDate[] = [];
    const keptDateIds = new Set<string>();

    for (const date of contact.dates) {
      keptDateIds.add(date.id);
      const existing = existingDateEvents.get(date.id);
      const eventId = date.calendarEventId ?? existing?.id;
      const body = this.buildDateEventBody(contact, date);

      if (eventId) {
        const updated = await this.request<GoogleCalendarEvent>(
          `/calendars/${encodedCalId}/events/${encodeURIComponent(eventId)}`,
          { method: 'PUT', body: JSON.stringify(body) },
        );
        savedDates.push({ ...date, calendarEventId: updated.id ?? eventId });
      } else {
        const created = await this.request<GoogleCalendarEvent>(
          `/calendars/${encodedCalId}/events`,
          { method: 'POST', body: JSON.stringify(body) },
        );
        savedDates.push({ ...date, calendarEventId: created.id });
      }
    }

    // Delete removed date events
    for (const [dateId, ev] of existingDateEvents.entries()) {
      if (!keptDateIds.has(dateId) && ev.id) {
        await this.request<void>(
          `/calendars/${encodedCalId}/events/${encodeURIComponent(ev.id)}`,
          { method: 'DELETE' },
        );
      }
    }

    return {
      ...contact,
      anchorEventId,
      dates: savedDates,
    };
  }

  async deleteContact(contactId: string): Promise<void> {
    const calendarId = await this.ensureCalendarId();
    const encodedCalId = encodeURIComponent(calendarId);
    const events = await this.listRawKatalogosEvents(contactId);

    for (const ev of events) {
      if (ev.id) {
        await this.request<void>(
          `/calendars/${encodedCalId}/events/${encodeURIComponent(ev.id)}`,
          { method: 'DELETE' },
        );
      }
    }
  }
}
