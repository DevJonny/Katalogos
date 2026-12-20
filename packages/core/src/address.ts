import type { Address, Contact } from './types.js';

/**
 * Formats an address into multi-line postal lines (without the recipient name).
 */
export function formatAddressLines(address: Address): string[] {
  const lines: string[] = [];
  if (address.street1.trim()) lines.push(address.street1.trim());
  if (address.street2?.trim()) lines.push(address.street2.trim());

  const countryUpper = address.country.trim().toUpperCase();
  const city = address.city.trim();
  const state = address.state?.trim() ?? '';
  const postal = address.postalCode.trim();

  if (countryUpper === 'UK' || countryUpper === 'UNITED KINGDOM' || countryUpper === 'GB') {
    if (city) lines.push(city);
    if (state) lines.push(state);
    if (postal) lines.push(postal.toUpperCase());
  } else {
    const cityState = [city, state].filter(Boolean).join(', ');
    const localityLine = [cityState, postal].filter(Boolean).join(' ');
    if (localityLine) lines.push(localityLine);
  }

  if (address.country.trim()) {
    lines.push(address.country.trim());
  }

  return lines;
}

/**
 * Formats a complete envelope mailing label including recipient/household name.
 */
export function formatEnvelopeBlock(contact: Contact): string {
  const recipient = contact.householdName?.trim() || contact.name.trim();
  const addressLines = formatAddressLines(contact.address);
  return [recipient, ...addressLines].filter(Boolean).join('\n');
}

/**
 * Formats a compact single-line address suitable for Google Calendar `location`
 * (clickable in Google Maps) and quick copy.
 */
export function formatSingleLineAddress(address: Address): string {
  return formatAddressLines(address).join(', ');
}

/**
 * Escapes and exports contacts as RFC 4180 CSV for mail-merge / holiday card printing.
 */
export function exportContactsToCsv(contacts: Contact[]): string {
  const headers = [
    'Name',
    'Household / Envelope Name',
    'Street 1',
    'Street 2',
    'City',
    'State / Region',
    'Postal Code',
    'Country',
    'Email',
    'Phone',
    'Tags',
    'Important Dates',
    'Notes',
  ];

  const escapeCell = (value: string | undefined): string => {
    const str = value ?? '';
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows = contacts.map((c) => {
    const datesSummary = c.dates
      .map((d) => `${d.label} (${String(d.month).padStart(2, '0')}-${String(d.day).padStart(2, '0')}${d.year ? `-${d.year}` : ''})`)
      .join('; ');

    return [
      c.name,
      c.householdName ?? '',
      c.address.street1,
      c.address.street2 ?? '',
      c.address.city,
      c.address.state ?? '',
      c.address.postalCode,
      c.address.country,
      c.email ?? '',
      c.phone ?? '',
      c.tags.join(', '),
      datesSummary,
      c.notes ?? '',
    ]
      .map(escapeCell)
      .join(',');
  });

  return [headers.join(','), ...rows].join('\n');
}

/**
 * Exports contacts in a Moonpig Bulk Address Upload–friendly CSV layout
 * (First Name, Last Name, Address Line 1, Address Line 2, Town/City, County, Postcode, Country).
 */
export function exportContactsToMoonpigCsv(contacts: Contact[]): string {
  const headers = [
    'First Name',
    'Last Name',
    'Address Line 1',
    'Address Line 2',
    'Town/City',
    'County',
    'Postcode',
    'Country',
  ];

  const escapeCell = (value: string | undefined): string => {
    const str = value ?? '';
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows = contacts.map((c) => {
    const displayName = (c.householdName?.trim() || c.name.trim()).split(/\s+/);
    const firstName = displayName[0] ?? '';
    const lastName = displayName.slice(1).join(' ');

    return [
      firstName,
      lastName,
      c.address.street1,
      c.address.street2 ?? '',
      c.address.city,
      c.address.state ?? '',
      c.address.postalCode,
      c.address.country,
    ]
      .map(escapeCell)
      .join(',');
  });

  return [headers.join(','), ...rows].join('\n');
}

