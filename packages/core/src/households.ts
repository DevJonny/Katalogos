import { createId, type Contact, type ImportantDate } from './types.js';

export type MergeGroupKind = 'same-address' | 'same-name';

export interface MergeGroup {
  id: string;
  kind: MergeGroupKind;
  label: string;
  contacts: Contact[];
}

export interface MergeOptions {
  name: string;
  householdName?: string;
  /** ID of the contact whose address should be kept as primary */
  primaryAddressContactId: string;
}

function normalizeToken(value: string | undefined): string {
  return (value ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .trim();
}

/**
 * Produces a canonical key for matching contacts that live at the same street + postcode.
 * Uses the first segment of street1 (before comma) + normalized postcode so
 * "12 The Old Dairy" and "12 The Old Dairy, Nunton" at "SP5 4HB" group together.
 */
export function getAddressGroupKey(contact: Contact): string | null {
  const postal = normalizeToken(contact.address.postalCode);
  const streetBase = normalizeToken(contact.address.street1.split(',')[0]);
  if (!postal || !streetBase) return null;
  return `${postal}::${streetBase}`;
}

export function getNameGroupKey(contact: Contact): string | null {
  const name = normalizeToken(contact.name);
  return name.length >= 3 ? name : null;
}

/**
 * Finds groups of contacts that share the same physical address (households)
 * or share the exact same name (duplicate entries, e.g. old + new address).
 */
export function findMergeGroups(contacts: Contact[]): MergeGroup[] {
  const groups: MergeGroup[] = [];

  // 1. Same-address households
  const byAddress = new Map<string, Contact[]>();
  for (const c of contacts) {
    const key = getAddressGroupKey(c);
    if (!key) continue;
    const list = byAddress.get(key) ?? [];
    list.push(c);
    byAddress.set(key, list);
  }

  for (const [key, members] of byAddress.entries()) {
    if (members.length < 2) continue;
    const first = members[0];
    groups.push({
      id: `addr_${key}`,
      kind: 'same-address',
      label: `${first.address.street1.split(',')[0]}, ${first.address.postalCode}`,
      contacts: members,
    });
  }

  // 2. Same-name duplicates (skip pairs already completely contained in a single address group)
  const byName = new Map<string, Contact[]>();
  for (const c of contacts) {
    const key = getNameGroupKey(c);
    if (!key) continue;
    const list = byName.get(key) ?? [];
    list.push(c);
    byName.set(key, list);
  }

  for (const [key, members] of byName.entries()) {
    if (members.length < 2) continue;
    const distinctAddresses = new Set(members.map((m) => getAddressGroupKey(m) ?? m.id));
    if (distinctAddresses.size < 2) continue;
    groups.push({
      id: `name_${key}`,
      kind: 'same-name',
      label: `${members[0].name} (${members.length} addresses)`,
      contacts: members,
    });
  }

  return groups;
}

/**
 * Suggests a sensible envelope/household name when merging multiple people at one address.
 */
export function suggestHouseholdName(contacts: Contact[]): { name: string; householdName: string } {
  const uniqueNames = Array.from(new Set(contacts.map((c) => c.name.trim()).filter(Boolean)));
  if (uniqueNames.length === 1) {
    return { name: uniqueNames[0], householdName: '' };
  }

  // Check if everyone shares a surname (e.g. "Alice Olliff-Lee", "Ben Olliff-Lee")
  const surnames = uniqueNames.map((n) => {
    const parts = n.split(/\s+/);
    return parts[parts.length - 1];
  });
  const firstSurname = surnames[0];
  const sharedSurname =
    firstSurname &&
    firstSurname.length >= 3 &&
    surnames.every((s) => s.toLowerCase() === firstSurname.toLowerCase());

  if (sharedSurname) {
    return {
      name: `The ${firstSurname} Family`,
      householdName: `The ${firstSurname} Family`,
    };
  }

  if (uniqueNames.length === 2) {
    const combined = `${uniqueNames[0]} & ${uniqueNames[1]}`;
    return { name: combined, householdName: combined };
  }

  return {
    name: `${uniqueNames[0]} & Household`,
    householdName: uniqueNames.join(', '),
  };
}

/**
 * Merges multiple contacts into a single contact record, preserving all unique dates,
 * tags, notes, email, and phone, and keeping the chosen primary address.
 */
export function mergeContactsIntoHousehold(
  contacts: Contact[],
  options: MergeOptions,
): Contact {
  if (contacts.length === 0) {
    throw new Error('Cannot merge an empty list of contacts.');
  }

  const primary =
    contacts.find((c) => c.id === options.primaryAddressContactId) ?? contacts[0];

  const tags = Array.from(new Set(contacts.flatMap((c) => c.tags)));
  const email = primary.email || contacts.find((c) => c.email)?.email;
  const phone = primary.phone || contacts.find((c) => c.phone)?.phone;

  const uniqueNotes = Array.from(
    new Set(contacts.map((c) => c.notes?.trim()).filter((n): n is string => Boolean(n))),
  );

  // Merge all important dates, prefixing generic "Birthday" labels with the person's name
  // when merging distinct people so you still know whose birthday is whose!
  const distinctPeople = new Set(contacts.map((c) => normalizeToken(c.name))).size > 1;
  const seenDateKeys = new Set<string>();
  const mergedDates: ImportantDate[] = [];

  for (const contact of contacts) {
    for (const d of contact.dates) {
      const label =
        distinctPeople && d.label.toLowerCase() === 'birthday'
          ? `${contact.name}'s Birthday`
          : d.label;
      const dedupeKey = `${d.type}:${label.toLowerCase()}:${d.month}:${d.day}`;
      if (seenDateKeys.has(dedupeKey)) continue;
      seenDateKeys.add(dedupeKey);
      mergedDates.push({
        ...d,
        id: d.id || createId('dt'),
        label,
        // Clear calendarEventId if coming from a non-primary contact that will be deleted
        calendarEventId: contact.id === primary.id ? d.calendarEventId : undefined,
      });
    }
  }

  return {
    id: primary.id,
    anchorEventId: primary.anchorEventId,
    name: options.name.trim() || primary.name,
    householdName: options.householdName?.trim() || undefined,
    email,
    phone,
    address: { ...primary.address },
    notes: uniqueNotes.length > 0 ? uniqueNotes.join(' · ') : undefined,
    tags,
    dates: mergedDates,
    updatedAt: new Date().toISOString(),
  };
}
