# Katalogos

An address book & important-dates app backed by **Google Calendar**, structured as a shared-core monorepo so a future **Chrome/Edge extension** can reuse the exact same storage adapter and utilities.

## Architecture

```text
Katalogos/
├── packages/core/          # @katalogos/core — zero-DOM shared library
│   └── src/
│       ├── types.ts                  # Contact, Address, ImportantDate, StorageAdapter
│       ├── googleCalendarAdapter.ts  # Dedicated secondary calendar sync (Calendar API v3)
│       ├── demoAdapter.ts            # LocalStorage Demo Mode with pre-seeded sample contacts
│       ├── address.ts                # Envelope labels, 1-line addresses, Standard & Moonpig CSV export
│       ├── parser.ts                 # Smart address parser (UK/US/CA/EU postcodes + Moonpig noise stripping)
│       └── dates.ts                  # Upcoming dates feed, leap-year handling, milestones
├── apps/web/               # @katalogos/web — React + Vite + TypeScript web app
└── apps/extension/         # @katalogos/extension — Chrome & Edge Manifest V3 extension
```

### How Google Calendar Storage Works

When connected to Google Calendar, Katalogos automatically creates (or reconnects to) a dedicated secondary calendar named **`Katalogos Address Book`**:

1. **Canonical Contact Anchor**: Each contact has one lightweight transparent anchor event on `2000-01-01` (`katalogosType=contact_anchor`) storing structured metadata in `extendedProperties.private`, so contacts with zero dates still work cleanly without cluttering your current calendar.
2. **Linked Important Dates**: Each birthday, anniversary, holiday, or custom date becomes a **yearly recurring all-day event** (`RRULE:FREQ=YEARLY`) in the Katalogos calendar with:
   - The person's single-line mailing address in `location` (clickable in Google Maps).
   - Their full envelope mailing label, phone, email, and notes in `description`.
   - Custom reminders (e.g., 7 or 14 days ahead so you have time to mail a card).

### Ready for a Chrome/Edge Extension

`@katalogos/core` only relies on standard `fetch` and accepts a `getAccessToken` callback. In a future Manifest V3 extension (`apps/extension`), you can pass `chrome.identity.getAuthToken()` directly into `GoogleCalendarAdapter` without rewriting any calendar sync, address formatting, or upcoming-dates logic.

## Getting Started

```bash
npm install
npm run dev
```

Open `http://localhost:5173`. The app starts in **Demo Mode** with sample contacts so you can test search, copy-to-clipboard, upcoming dates, and editing immediately.

### Connecting Google Calendar

1. In [Google Cloud Console](https://console.cloud.google.com/), create or select a project and enable the **Google Calendar API**.
2. Configure the **OAuth consent screen** (External, add your Google account as a Test User).
3. Under **Credentials**, create an **OAuth 2.0 Client ID** of type **Web application**, and add `http://localhost:5173` under **Authorized JavaScript origins**.
4. Click **Calendar Setup** in the app and paste your Client ID (or set `VITE_GOOGLE_CLIENT_ID` in `apps/web/.env.local`).

### Loading the Chrome / Edge Extension

1. Build the extension:
   ```bash
   npm run build
   ```
2. Open `chrome://extensions` (Chrome) or `edge://extensions` (Microsoft Edge) and enable **Developer mode**.
3. Click **Load unpacked** and select `apps/extension/dist`.
4. Open the Katalogos popup to:
   - **Auto-Fill** checkout and card-site address forms in 1 click.
   - **Import Page** while viewing your Moonpig (or any other) Address Book to scan and import saved addresses directly into Katalogos.
   - **Sync** with the same Google Calendar using `chrome.identity.launchWebAuthFlow` (add the redirect URI displayed in the extension's Sync tab to your Google OAuth Web Client's *Authorized redirect URIs*).

## Scripts

- `npm run dev` — Start the web app Vite dev server
- `npm run dev:extension` — Watch & rebuild the Chrome/Edge extension
- `npm run build` — Build `@katalogos/core`, `@katalogos/web`, and `@katalogos/extension`
- `npm test` — Run unit tests in `@katalogos/core`
- `npm run typecheck` — Type-check all three workspaces
