import { describe, expect, it } from 'vitest';
import {
  exportContactsToCsv,
  exportContactsToMoonpigCsv,
  findMergeGroups,
  formatEnvelopeBlock,
  formatMilestone,
  formatSingleLineAddress,
  getUpcomingDates,
  GoogleCalendarAdapter,
  KATALOGOS_CALENDAR_MARKER,
  KATALOGOS_CALENDAR_SUMMARY,
  mergeContactsIntoHousehold,
  parsePastedAddresses,
  suggestHouseholdName,
  type Contact,
} from './index.js';

const sampleContact: Contact = {
  id: 'cnt_1',
  name: 'Maya Lin',
  householdName: 'Maya Lin & Sam Patel',
  email: 'maya@example.com',
  phone: '+1 415 555 0100',
  address: {
    street1: '742 Sanchez St',
    street2: 'Apt 2B',
    city: 'San Francisco',
    state: 'CA',
    postalCode: '94114',
    country: 'United States',
  },
  notes: 'Loves postcards, tea',
  tags: ['Friends', 'Holiday Cards'],
  dates: [
    {
      id: 'dt_1',
      type: 'birthday',
      label: 'Birthday',
      month: 3,
      day: 15,
      year: 1992,
      reminderDaysBefore: 7,
    },
    {
      id: 'dt_2',
      type: 'anniversary',
      label: 'Wedding Anniversary',
      month: 2,
      day: 29,
      year: 2020,
      reminderDaysBefore: 14,
    },
  ],
  updatedAt: '2026-01-01T00:00:00.000Z',
};

describe('address formatting', () => {
  it('formats US envelope blocks and single-line addresses', () => {
    expect(formatEnvelopeBlock(sampleContact)).toBe(
      'Maya Lin & Sam Patel\n742 Sanchez St\nApt 2B\nSan Francisco, CA 94114\nUnited States',
    );
    expect(formatSingleLineAddress(sampleContact.address)).toBe(
      '742 Sanchez St, Apt 2B, San Francisco, CA 94114, United States',
    );
  });

  it('formats UK addresses with postcode on its own line', () => {
    const ukContact: Contact = {
      ...sampleContact,
      householdName: undefined,
      address: {
        street1: '18 Meadow Walk',
        city: 'Bath',
        state: 'Somerset',
        postalCode: 'ba1 2qy',
        country: 'United Kingdom',
      },
    };
    expect(formatEnvelopeBlock(ukContact)).toBe(
      'Maya Lin\n18 Meadow Walk\nBath\nSomerset\nBA1 2QY\nUnited Kingdom',
    );
  });

  it('exports RFC 4180 CSV with quoted commas', () => {
    const csv = exportContactsToCsv([sampleContact]);
    expect(csv).toContain('"Loves postcards, tea"');
    expect(csv).toContain('"Friends, Holiday Cards"');
  });
});

describe('upcoming dates', () => {
  it('computes upcoming dates, leap-year fallback, and milestones', () => {
    const refDate = new Date(2026, 1, 20); // Feb 20, 2026 (non-leap year)
    const upcoming = getUpcomingDates([sampleContact], refDate, 30);

    expect(upcoming).toHaveLength(2);
    // Feb 29 clamped to Feb 28 in 2026 => 8 days from Feb 20
    expect(upcoming[0].date.id).toBe('dt_2');
    expect(upcoming[0].daysUntil).toBe(8);
    expect(upcoming[0].milestoneYears).toBe(6);
    expect(formatMilestone('anniversary', upcoming[0].milestoneYears)).toBe('6th anniversary');

    // Mar 15 => 23 days from Feb 20
    expect(upcoming[1].date.id).toBe('dt_1');
    expect(upcoming[1].daysUntil).toBe(23);
    expect(upcoming[1].milestoneYears).toBe(34);
    expect(formatMilestone('birthday', upcoming[1].milestoneYears)).toBe('Turning 34');
  });

  it('wraps across year boundary cleanly', () => {
    const refDate = new Date(2026, 11, 28); // Dec 28, 2026
    const janContact: Contact = {
      ...sampleContact,
      dates: [
        {
          id: 'dt_jan',
          type: 'birthday',
          label: 'Birthday',
          month: 1,
          day: 2,
          year: 1990,
          reminderDaysBefore: 7,
        },
      ],
    };
    const upcoming = getUpcomingDates([janContact], refDate, 10);
    expect(upcoming).toHaveLength(1);
    expect(upcoming[0].daysUntil).toBe(5);
    expect(upcoming[0].milestoneYears).toBe(37);
  });
});

describe('GoogleCalendarAdapter', () => {
  it('creates a dedicated Katalogos calendar, saves, lists, updates, and deletes contacts', async () => {
    const calendars: Array<{ id: string; summary: string; description: string }> = [];
    const events = new Map<string, Record<string, unknown>>();
    let nextEventId = 1;

    const mockFetch: typeof fetch = async (input, init) => {
      const url = new URL(typeof input === 'string' ? input : input.toString());
      const method = init?.method ?? 'GET';
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;

      if (url.pathname.endsWith('/users/me/calendarList') && method === 'GET') {
        return new Response(JSON.stringify({ items: calendars }), { status: 200 });
      }

      if (url.pathname.endsWith('/calendars') && method === 'POST') {
        const created = {
          id: 'cal_katalogos_1',
          summary: body.summary,
          description: body.description,
        };
        calendars.push(created);
        return new Response(JSON.stringify(created), { status: 200 });
      }

      if (url.pathname.includes('/events') && method === 'GET') {
        const contactFilter = url.searchParams
          .getAll('privateExtendedProperty')
          .find((p) => p.startsWith('katalogosContactId='))
          ?.split('=')[1];

        const items = [...events.values()].filter((ev) => {
          const priv = (ev.extendedProperties as { private?: Record<string, string> })?.private;
          if (!contactFilter) return true;
          return priv?.katalogosContactId === contactFilter;
        });

        return new Response(JSON.stringify({ items }), { status: 200 });
      }

      if (url.pathname.endsWith('/events') && method === 'POST') {
        const id = `ev_${nextEventId++}`;
        const saved = { ...body, id };
        events.set(id, saved);
        return new Response(JSON.stringify(saved), { status: 200 });
      }

      if (url.pathname.includes('/events/') && method === 'PUT') {
        const id = decodeURIComponent(url.pathname.split('/events/')[1]);
        const saved = { ...body, id };
        events.set(id, saved);
        return new Response(JSON.stringify(saved), { status: 200 });
      }

      if (url.pathname.includes('/events/') && method === 'DELETE') {
        const id = decodeURIComponent(url.pathname.split('/events/')[1]);
        events.delete(id);
        return new Response(null, { status: 204 });
      }

      return new Response('Not found', { status: 404 });
    };

    const adapter = new GoogleCalendarAdapter({
      getAccessToken: async () => 'fake-token',
      fetchImpl: mockFetch,
    });

    const calInfo = await adapter.init();
    expect(calInfo.summary).toBe(KATALOGOS_CALENDAR_SUMMARY);
    expect(calendars[0].description).toContain(KATALOGOS_CALENDAR_MARKER);

    // Save contact with 2 important dates => creates 1 anchor + 2 recurring date events
    const saved = await adapter.saveContact(sampleContact);
    expect(saved.anchorEventId).toBeDefined();
    expect(saved.dates.every((d) => Boolean(d.calendarEventId))).toBe(true);
    expect(events.size).toBe(3);

    // List contacts reconstructs the full contact + dates
    const listed = await adapter.listContacts();
    expect(listed).toHaveLength(1);
    expect(listed[0].name).toBe('Maya Lin');
    expect(listed[0].dates).toHaveLength(2);

    // Update contact removing 1 date => deletes removed date event
    const updated = await adapter.saveContact({
      ...saved,
      address: { ...saved.address, city: 'Oakland' },
      dates: [saved.dates[0]],
    });
    expect(updated.dates).toHaveLength(1);
    expect(events.size).toBe(2);

    // Verify location on recurring event was updated
    const dateEvent = events.get(updated.dates[0].calendarEventId!) as {
      location: string;
      recurrence: string[];
    };
    expect(dateEvent.location).toContain('Oakland');
    expect(dateEvent.recurrence).toEqual(['RRULE:FREQ=YEARLY']);

    // Delete contact removes anchor + remaining date event
    await adapter.deleteContact(saved.id);
    expect(events.size).toBe(0);
  });
});

describe('smart address parser & Moonpig CSV', () => {
  it('parses Moonpig-style copied UK & US address blocks and strips UI noise', () => {
    const pasted = `
My Address Book
Clara Hayes
18 Meadow Walk
Bath
Somerset
BA1 2QY
United Kingdom
Edit
Delete

Maya Lin
742 Sanchez St
Apt 2B
San Francisco, CA 94114
Send a card

Hannah Vogel
Kastanienallee 44
10435 Berlin
Germany
`;

    const parsed = parsePastedAddresses(pasted);
    expect(parsed).toHaveLength(3);

    expect(parsed[0].name).toBe('Clara Hayes');
    expect(parsed[0].address.street1).toBe('18 Meadow Walk');
    expect(parsed[0].address.city).toBe('Bath');
    expect(parsed[0].address.state).toBe('Somerset');
    expect(parsed[0].address.postalCode).toBe('BA1 2QY');
    expect(parsed[0].address.country).toBe('United Kingdom');
    expect(parsed[0].confidence).toBe('high');

    expect(parsed[1].name).toBe('Maya Lin');
    expect(parsed[1].address.street1).toBe('742 Sanchez St');
    expect(parsed[1].address.street2).toBe('Apt 2B');
    expect(parsed[1].address.city).toBe('San Francisco');
    expect(parsed[1].address.state).toBe('CA');
    expect(parsed[1].address.postalCode).toBe('94114');
    expect(parsed[1].address.country).toBe('United States');

    expect(parsed[2].name).toBe('Hannah Vogel');
    expect(parsed[2].address.postalCode).toBe('10435');
    expect(parsed[2].address.city).toBe('Berlin');
    expect(parsed[2].address.country).toBe('Germany');
  });

  it('parses Moonpig UK "POSTCODE, CITY" + "County, GB" format accurately', () => {
    const moonpigPaste = `
A Horseford
58 Chalkpit Lane
RH8 0NE, Oxted
Surrey, GB

Alice Olliff-Lee
12 The Old Dairy, Nunton
SP5 4HB, SALISBURY
Wiltshire, GB

C Barber
15 Clough Dene
DH9 9PW, Stanley
County Durham, GB

James Weetman & Cally Bleasby
41 Highfield Drive
TS16 0DN, Stockton-on-Tees
Cleveland, GB

Nina Smith
14 Bank Terrace
HX7 6BU, HEBDEN BRIDGE
West Yorkshire, GB
`;

    const parsed = parsePastedAddresses(moonpigPaste);
    expect(parsed).toHaveLength(5);

    expect(parsed[0].address).toEqual({
      street1: '58 Chalkpit Lane',
      street2: undefined,
      city: 'Oxted',
      state: 'Surrey',
      postalCode: 'RH8 0NE',
      country: 'United Kingdom',
    });
    expect(parsed[0].confidence).toBe('high');

    expect(parsed[1].address).toEqual({
      street1: '12 The Old Dairy, Nunton',
      street2: undefined,
      city: 'Salisbury',
      state: 'Wiltshire',
      postalCode: 'SP5 4HB',
      country: 'United Kingdom',
    });

    expect(parsed[2].address.state).toBe('County Durham');
    expect(parsed[2].address.postalCode).toBe('DH9 9PW');

    expect(parsed[3].address.city).toBe('Stockton-on-Tees');
    expect(parsed[3].address.postalCode).toBe('TS16 0DN');

    expect(parsed[4].address.city).toBe('Hebden Bridge');
    expect(parsed[4].address.state).toBe('West Yorkshire');
    expect(parsed[4].address.postalCode).toBe('HX7 6BU');
    expect(parsed.every((p) => p.confidence === 'high')).toBe(true);
  });

  it('exports Moonpig bulk upload CSV columns', () => {
    const csv = exportContactsToMoonpigCsv([sampleContact]);
    expect(csv.split('\n')[0]).toBe(
      'First Name,Last Name,Address Line 1,Address Line 2,Town/City,County,Postcode,Country',
    );
    expect(csv).toContain('Maya,Lin & Sam Patel,742 Sanchez St,Apt 2B,San Francisco,CA,94114,United States');
  });
});

describe('household & duplicate merger', () => {
  it('detects shared-address households and same-name duplicates and merges cleanly', () => {
    const alice: Contact = {
      id: 'c_alice',
      name: 'Alice Olliff-Lee',
      address: {
        street1: '12 The Old Dairy, Nunton',
        city: 'Salisbury',
        state: 'Wiltshire',
        postalCode: 'SP5 4HB',
        country: 'United Kingdom',
      },
      tags: ['Family'],
      dates: [
        { id: 'd1', type: 'birthday', label: 'Birthday', month: 5, day: 10, reminderDaysBefore: 7 },
      ],
      updatedAt: '2026-01-01T00:00:00Z',
    };
    const ben: Contact = {
      id: 'c_ben',
      name: 'Ben Olliff-Lee',
      address: {
        street1: '12 The Old Dairy',
        city: 'Salisbury',
        state: 'Wiltshire',
        postalCode: 'SP5 4HB',
        country: 'United Kingdom',
      },
      tags: ['Holiday Cards'],
      dates: [
        { id: 'd2', type: 'birthday', label: 'Birthday', month: 8, day: 22, reminderDaysBefore: 7 },
      ],
      updatedAt: '2026-01-01T00:00:00Z',
    };
    const jonnyOld: Contact = {
      id: 'c_jonny_1',
      name: 'Jonny Olliff-Lee',
      address: {
        street1: '41 Highfield Drive',
        city: 'Stockton-on-Tees',
        postalCode: 'TS16 0DN',
        country: 'United Kingdom',
      },
      tags: [],
      dates: [],
      updatedAt: '2026-01-01T00:00:00Z',
    };
    const jonnyNew: Contact = {
      id: 'c_jonny_2',
      name: 'Jonny Olliff-Lee',
      address: {
        street1: '65 Farningham Road',
        city: 'Caterham',
        postalCode: 'CR3 6LN',
        country: 'United Kingdom',
      },
      tags: [],
      dates: [],
      updatedAt: '2026-01-01T00:00:00Z',
    };

    const groups = findMergeGroups([alice, ben, jonnyOld, jonnyNew]);
    expect(groups).toHaveLength(2);
    expect(groups.find((g) => g.kind === 'same-address')?.contacts).toHaveLength(2);
    expect(groups.find((g) => g.kind === 'same-name')?.contacts).toHaveLength(2);

    const suggestion = suggestHouseholdName([alice, ben]);
    expect(suggestion.householdName).toBe('The Olliff-Lee Family');

    const merged = mergeContactsIntoHousehold([alice, ben], {
      name: suggestion.name,
      householdName: suggestion.householdName,
      primaryAddressContactId: alice.id,
    });
    expect(merged.tags).toEqual(['Family', 'Holiday Cards']);
    expect(merged.dates.map((d) => d.label)).toEqual([
      "Alice Olliff-Lee's Birthday",
      "Ben Olliff-Lee's Birthday",
    ]);
    expect(merged.address.street1).toBe('12 The Old Dairy, Nunton');
  });
});

