import type { CalendarInfo, Contact, StorageAdapter } from './types.js';

const DEFAULT_STORAGE_KEY = 'katalogos_demo_contacts_v1';

function offsetFromToday(days: number): { month: number; day: number } {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return { month: d.getMonth() + 1, day: d.getDate() };
}

export function createSeedContacts(): Contact[] {
  const in3Days = offsetFromToday(3);
  const in9Days = offsetFromToday(9);
  const in18Days = offsetFromToday(18);
  const in42Days = offsetFromToday(42);
  const in75Days = offsetFromToday(75);
  const now = new Date().toISOString();

  return [
    {
      id: 'cnt_maya_lin',
      name: 'Maya Lin',
      householdName: 'Maya Lin & Sam Patel',
      email: 'maya.lin@example.com',
      phone: '+1 (415) 555-0148',
      address: {
        street1: '742 Sanchez St',
        street2: 'Apt 2B',
        city: 'San Francisco',
        state: 'CA',
        postalCode: '94114',
        country: 'United States',
      },
      notes: 'Loves handwritten postcards & oolong tea.',
      tags: ['Friends', 'Holiday Cards'],
      dates: [
        {
          id: 'dt_maya_bday',
          type: 'birthday',
          label: 'Birthday',
          month: in3Days.month,
          day: in3Days.day,
          year: 1992,
          reminderDaysBefore: 7,
        },
        {
          id: 'dt_maya_anniv',
          type: 'anniversary',
          label: 'Wedding Anniversary',
          month: in42Days.month,
          day: in42Days.day,
          year: 2021,
          reminderDaysBefore: 7,
        },
      ],
      updatedAt: now,
    },
    {
      id: 'cnt_arthur_pendleton',
      name: 'Arthur & Clara Hayes',
      householdName: 'The Hayes Family',
      email: 'clara.hayes@example.co.uk',
      phone: '+44 20 7946 0821',
      address: {
        street1: '18 Meadow Walk',
        city: 'Bath',
        state: 'Somerset',
        postalCode: 'BA1 2QY',
        country: 'United Kingdom',
      },
      notes: 'Send UK cards 10 days ahead for international post.',
      tags: ['Family', 'Holiday Cards'],
      dates: [
        {
          id: 'dt_clara_bday',
          type: 'birthday',
          label: "Clara's Birthday",
          month: in9Days.month,
          day: in9Days.day,
          year: 1961,
          reminderDaysBefore: 14,
        },
      ],
      updatedAt: now,
    },
    {
      id: 'cnt_diego_morales',
      name: 'Diego Morales',
      email: 'diego@studio-morales.example',
      phone: '+1 (512) 555-0192',
      address: {
        street1: '2104 East Cesar Chavez St',
        city: 'Austin',
        state: 'TX',
        postalCode: '78702',
        country: 'United States',
      },
      notes: 'Design collaborator from the 2024 residency.',
      tags: ['Work', 'Friends'],
      dates: [
        {
          id: 'dt_diego_bday',
          type: 'birthday',
          label: 'Birthday',
          month: in18Days.month,
          day: in18Days.day,
          year: 1989,
          reminderDaysBefore: 7,
        },
      ],
      updatedAt: now,
    },
    {
      id: 'cnt_hannah_vogel',
      name: 'Hannah Vogel',
      householdName: 'Hannah & Lukas Vogel',
      email: 'hannah.vogel@example.de',
      address: {
        street1: 'Kastanienallee 44',
        city: 'Berlin',
        postalCode: '10435',
        country: 'Germany',
      },
      notes: 'Moved to Prenzlauer Berg in Autumn 2025.',
      tags: ['Friends', 'Holiday Cards'],
      dates: [
        {
          id: 'dt_hannah_house',
          type: 'custom',
          label: 'Housewarming Anniversary',
          month: in75Days.month,
          day: in75Days.day,
          year: 2025,
          reminderDaysBefore: 5,
        },
      ],
      updatedAt: now,
    },
  ];
}

export class LocalDemoAdapter implements StorageAdapter {
  readonly mode = 'demo' as const;
  private readonly storageKey: string;
  private memoryStore: Contact[] | null = null;

  constructor(storageKey = DEFAULT_STORAGE_KEY) {
    this.storageKey = storageKey;
  }

  private hasLocalStorage(): boolean {
    return typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage !== null;
  }

  private read(): Contact[] {
    if (this.hasLocalStorage()) {
      const raw = globalThis.localStorage.getItem(this.storageKey);
      if (raw) {
        try {
          return JSON.parse(raw) as Contact[];
        } catch {
          // Fall through to seed
        }
      }
      const seeded = createSeedContacts();
      globalThis.localStorage.setItem(this.storageKey, JSON.stringify(seeded));
      return seeded;
    }
    if (!this.memoryStore) {
      this.memoryStore = createSeedContacts();
    }
    return this.memoryStore;
  }

  private write(contacts: Contact[]): void {
    if (this.hasLocalStorage()) {
      globalThis.localStorage.setItem(this.storageKey, JSON.stringify(contacts));
    } else {
      this.memoryStore = contacts;
    }
  }

  async init(): Promise<CalendarInfo> {
    this.read();
    return {
      id: 'demo-local-calendar',
      summary: 'Katalogos Address Book (Demo Mode)',
      mode: 'demo',
      syncedAt: new Date().toISOString(),
    };
  }

  async listContacts(): Promise<Contact[]> {
    return [...this.read()].sort((a, b) => a.name.localeCompare(b.name));
  }

  async saveContact(contact: Contact): Promise<Contact> {
    const list = this.read();
    const updated: Contact = {
      ...contact,
      updatedAt: new Date().toISOString(),
    };
    const idx = list.findIndex((c) => c.id === contact.id);
    if (idx >= 0) {
      list[idx] = updated;
    } else {
      list.push(updated);
    }
    this.write(list);
    return updated;
  }

  async deleteContact(contactId: string): Promise<void> {
    const list = this.read().filter((c) => c.id !== contactId);
    this.write(list);
  }

  resetDemoData(): Contact[] {
    const seeded = createSeedContacts();
    this.write(seeded);
    return seeded;
  }
}
