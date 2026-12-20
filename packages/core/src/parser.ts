import { createId, type Address, type Contact } from './types.js';

export interface ParsedAddressCandidate {
  id: string;
  name: string;
  address: Address;
  rawText: string;
  confidence: 'high' | 'medium' | 'low';
}

const NOISE_LINE_PATTERNS = [
  /^edit$/i,
  /^delete$/i,
  /^remove$/i,
  /^select$/i,
  /^deliver\s+(here|to this address)$/i,
  /^send\s+(a\s+)?card$/i,
  /^add\s+(a\s+)?new\s+address$/i,
  /^my\s+address\s+book$/i,
  /^address\s+book$/i,
  /^default(\s+address)?$/i,
  /^billing(\s+address)?$/i,
  /^delivery(\s+address)?$/i,
  /^saved\s+addresses$/i,
  /^edit\s+address$/i,
  /^delete\s+address$/i,
  /^make\s+default$/i,
];

const UK_POSTCODE_RE = /\b([A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2})\b/i;
const US_CITY_STATE_ZIP_RE = /^(.+?),\s*([A-Z]{2})\s+(\d{5}(?:-\d{4})?)$/i;
const CA_CITY_PROV_POSTAL_RE = /^(.+?),\s*([A-Z]{2})\s+([A-Z]\d[A-Z]\s*\d[A-Z]\d)$/i;
const EU_POSTAL_CITY_RE = /^(\d{4,5})\s+(.+)$/;

const ISO_COUNTRY_MAP: Record<string, string> = {
  gb: 'United Kingdom',
  uk: 'United Kingdom',
  'great britain': 'United Kingdom',
  'united kingdom': 'United Kingdom',
  us: 'United States',
  usa: 'United States',
  'united states': 'United States',
  'united states of america': 'United States',
  ca: 'Canada',
  canada: 'Canada',
  ie: 'Ireland',
  ireland: 'Ireland',
  'republic of ireland': 'Ireland',
  au: 'Australia',
  australia: 'Australia',
  nz: 'New Zealand',
  'new zealand': 'New Zealand',
  de: 'Germany',
  germany: 'Germany',
  fr: 'France',
  france: 'France',
  es: 'Spain',
  spain: 'Spain',
  it: 'Italy',
  italy: 'Italy',
  nl: 'Netherlands',
  netherlands: 'Netherlands',
  be: 'Belgium',
  belgium: 'Belgium',
  ch: 'Switzerland',
  switzerland: 'Switzerland',
  se: 'Sweden',
  sweden: 'Sweden',
  no: 'Norway',
  norway: 'Norway',
  dk: 'Denmark',
  denmark: 'Denmark',
  jp: 'Japan',
  japan: 'Japan',
};

const KNOWN_COUNTRIES = new Set([
  ...Object.keys(ISO_COUNTRY_MAP),
  'england',
  'scotland',
  'wales',
  'northern ireland',
]);

function isNoiseLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) return true;
  return NOISE_LINE_PATTERNS.some((re) => re.test(trimmed));
}

function normalizeCountry(raw: string): string {
  const lower = raw.trim().toLowerCase();
  return ISO_COUNTRY_MAP[lower] ?? raw.trim();
}

function normalizeAllCapsCity(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.length >= 3 && trimmed === trimmed.toUpperCase() && /[A-Z]/.test(trimmed)) {
    return trimmed
      .toLowerCase()
      .replace(/(^|[\s-])([a-z])/g, (_, sep: string, ch: string) => `${sep}${ch.toUpperCase()}`);
  }
  return trimmed;
}

/**
 * Parses a single multi-line address block (e.g. copied from Moonpig, an email, or Notes)
 * into a structured candidate contact.
 */
export function parseSingleAddressBlock(rawBlock: string): ParsedAddressCandidate | null {
  const rawLines = rawBlock
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter((l) => !isNoiseLine(l));

  // If the block is a single comma-separated line (e.g. "Maya Lin, 742 Sanchez St, San Francisco, CA 94114")
  const lines =
    rawLines.length === 1 && rawLines[0].includes(',')
      ? rawLines[0]
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : rawLines;

  if (lines.length < 2) return null;

  const name = lines[0];
  const rest = [...lines.slice(1)];

  let country = '';
  let postalCode = '';
  let state = '';
  let city = '';
  let street1 = '';
  let street2 = '';
  let matchedPostal = false;

  // 1. Check if last line is a standalone country OR "County/Region, GB" (Moonpig format)
  if (rest.length > 0) {
    const last = rest[rest.length - 1];
    if (KNOWN_COUNTRIES.has(last.toLowerCase())) {
      country = normalizeCountry(rest.pop()!);
    } else {
      const commaParts = last.split(',').map((s) => s.trim()).filter(Boolean);
      if (commaParts.length >= 2) {
        const trailing = commaParts[commaParts.length - 1];
        if (ISO_COUNTRY_MAP[trailing.toLowerCase()]) {
          country = normalizeCountry(trailing);
          const countyPart = commaParts.slice(0, -1).join(', ');
          rest.pop();
          if (countyPart) {
            state = countyPart;
          }
        }
      }
    }
  }

  // 2. Try US "City, ST 12345" or Canadian "City, ON A1A 1A1" on the last remaining line
  if (rest.length > 0) {
    const last = rest[rest.length - 1];
    const usMatch = last.match(US_CITY_STATE_ZIP_RE);
    const caMatch = last.match(CA_CITY_PROV_POSTAL_RE);

    if (usMatch) {
      city = usMatch[1].trim();
      state = usMatch[2].toUpperCase();
      postalCode = usMatch[3].trim();
      if (!country) country = 'United States';
      rest.pop();
      matchedPostal = true;
    } else if (caMatch) {
      city = caMatch[1].trim();
      state = caMatch[2].toUpperCase();
      postalCode = caMatch[3].toUpperCase();
      if (!country) country = 'Canada';
      rest.pop();
      matchedPostal = true;
    }
  }

  // 3. Scan remaining lines (bottom-up) for a UK postcode (handles both standalone "BA1 2QY"
  //    and Moonpig's "SP5 4HB, SALISBURY" / "RH8 0NE, Oxted" format)
  if (!matchedPostal && rest.length > 0) {
    for (let i = rest.length - 1; i >= 0; i--) {
      const line = rest[i];
      const ukMatch = line.match(UK_POSTCODE_RE);
      if (ukMatch) {
        postalCode = ukMatch[1].toUpperCase().replace(/\s+/, ' ');
        const remainder = line
          .replace(ukMatch[0], '')
          .replace(/^[\s,]+|[\s,]+$/g, '')
          .trim();

        // Any lines after this postcode line that aren't already captured become county/state
        if (i < rest.length - 1) {
          const trailingLines = rest.splice(i + 1);
          if (!state) {
            state = trailingLines.join(', ');
          }
        }

        // Remove the postcode line itself
        rest.splice(i, 1);

        if (remainder) {
          // If the same line had a city alongside the postcode (e.g. "SP5 4HB, SALISBURY"),
          // capture it directly as city!
          city = normalizeAllCapsCity(remainder);
        }

        if (!country) country = 'United Kingdom';
        matchedPostal = true;
        break;
      }
    }
  }

  // 4. Try European "10435 Berlin" on the last remaining line
  if (!matchedPostal && rest.length > 0) {
    const last = rest[rest.length - 1];
    const euMatch = last.match(EU_POSTAL_CITY_RE);
    if (euMatch) {
      postalCode = euMatch[1];
      city = normalizeAllCapsCity(euMatch[2]);
      rest.pop();
      matchedPostal = true;
    }
  }

  // 5. Assign remaining lines to street1, street2, city, state
  if (!city) {
    if (rest.length >= 4) {
      street1 = rest[0];
      street2 = rest[1];
      city = normalizeAllCapsCity(rest[2]);
      if (!state) state = rest.slice(3).join(', ');
    } else if (rest.length === 3) {
      street1 = rest[0];
      // Heuristic: if line 2 looks like a flat/apt/unit or building, treat as street2; otherwise city + county
      if (/^(apt|flat|unit|suite|floor|building|house|c\/o|#|\d)/i.test(rest[1]) || state) {
        street2 = rest[1];
        city = normalizeAllCapsCity(rest[2]);
      } else {
        city = normalizeAllCapsCity(rest[1]);
        state = rest[2];
      }
    } else if (rest.length === 2) {
      street1 = rest[0];
      city = normalizeAllCapsCity(rest[1]);
    } else if (rest.length === 1) {
      street1 = rest[0];
    }
  } else {
    if (rest.length >= 2) {
      street1 = rest[0];
      street2 = rest.slice(1).join(', ');
    } else if (rest.length === 1) {
      street1 = rest[0];
    }
  }

  if (!street1 && !city) return null;

  const confidence: ParsedAddressCandidate['confidence'] =
    matchedPostal && street1 && city ? 'high' : street1 && city ? 'medium' : 'low';

  return {
    id: createId('imp'),
    name,
    address: {
      street1,
      street2: street2 || undefined,
      city,
      state: state || undefined,
      postalCode,
      country,
    },
    rawText: rawBlock.trim(),
    confidence,
  };
}

/**
 * Splits pasted text containing one or more address blocks (separated by blank lines
 * or Moonpig-style "Edit / Delete" boundaries) and parses each into a candidate contact.
 */
export function parsePastedAddresses(text: string): ParsedAddressCandidate[] {
  const normalized = text.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  // First, split on double newlines. Also treat standalone "Edit" / "Delete" / "Send a card"
  // lines as block separators when users copy-paste directly from Moonpig's address book.
  const lines = normalized.split('\n');
  const blocks: string[] = [];
  let current: string[] = [];

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed || isNoiseLine(trimmed)) {
      if (current.length > 0) {
        blocks.push(current.join('\n'));
        current = [];
      }
      continue;
    }
    current.push(trimmed);
  }
  if (current.length > 0) {
    blocks.push(current.join('\n'));
  }

  const results: ParsedAddressCandidate[] = [];
  for (const block of blocks) {
    const parsed = parseSingleAddressBlock(block);
    if (parsed) {
      results.push(parsed);
    }
  }

  return results;
}

export function candidateToContact(
  candidate: ParsedAddressCandidate,
  tags: string[] = [],
): Contact {
  return {
    id: createId('cnt'),
    name: candidate.name.trim(),
    address: {
      street1: candidate.address.street1.trim(),
      street2: candidate.address.street2?.trim() || undefined,
      city: candidate.address.city.trim(),
      state: candidate.address.state?.trim() || undefined,
      postalCode: candidate.address.postalCode.trim(),
      country: candidate.address.country.trim(),
    },
    tags,
    dates: [],
    updatedAt: new Date().toISOString(),
  };
}
