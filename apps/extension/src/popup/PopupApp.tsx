import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookUser,
  Calendar,
  CalendarCheck2,
  Copy,
  Download,
  Plus,
  RefreshCw,
  Wand2,
  X,
} from 'lucide-react';
import {
  candidateToContact,
  createId,
  formatEnvelopeBlock,
  formatShortDate,
  formatSingleLineAddress,
  getDateTypeEmoji,
  getUpcomingDates,
  GoogleCalendarAdapter,
  LocalDemoAdapter,
  parsePastedAddresses,
  type Contact,
  type ParsedAddressCandidate,
  type StorageAdapter,
} from '@katalogos/core';
import {
  authenticateWithGoogle,
  clearCachedToken,
  getExtensionRedirectUri,
  getSavedExtClientId,
  saveExtClientId,
} from '../chromeAuth';
import {
  extractAddressTextFromPage,
  fillAddressFormInPage,
  type FillFormResult,
} from '../pageScripts';

type Tab = 'directory' | 'import' | 'sync';

export function PopupApp() {
  const demoAdapterRef = useRef(new LocalDemoAdapter('katalogos_ext_demo_contacts_v1'));
  const [adapter, setAdapter] = useState<StorageAdapter>(() => demoAdapterRef.current);
  const [tab, setTab] = useState<Tab>('directory');
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<{ text: string; isError?: boolean } | null>(null);
  const [loading, setLoading] = useState(true);

  // Quick-add contact state
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [qaName, setQaName] = useState('');
  const [qaStreet, setQaStreet] = useState('');
  const [qaCity, setQaCity] = useState('');
  const [qaPostcode, setQaPostcode] = useState('');
  const [qaCountry, setQaCountry] = useState('United Kingdom');
  const [qaBdayMonth, setQaBdayMonth] = useState('');
  const [qaBdayDay, setQaBdayDay] = useState('');
  const [savingQuickAdd, setSavingQuickAdd] = useState(false);

  // Page import state
  const [scanned, setScanned] = useState<ParsedAddressCandidate[]>([]);
  const [selectedImportIds, setSelectedImportIds] = useState<Set<string>>(new Set());
  const [scanning, setScanning] = useState(false);

  // Google sync state
  const [clientId, setClientId] = useState('');
  const [connecting, setConnecting] = useState(false);

  useEffect(() => {
    void getSavedExtClientId().then(setClientId);
  }, []);

  const loadContacts = useCallback(async (target: StorageAdapter) => {
    setLoading(true);
    try {
      await target.init();
      const list = await target.listContacts();
      setContacts(list);
    } catch (err) {
      setStatus({
        text: err instanceof Error ? err.message : 'Failed to load contacts.',
        isError: true,
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadContacts(adapter);
  }, [adapter, loadContacts]);

  const upcoming = useMemo(() => getUpcomingDates(contacts, new Date(), 30).slice(0, 3), [contacts]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return contacts;
    return contacts.filter((c) =>
      [c.name, c.householdName, c.address.street1, c.address.city, c.address.postalCode, ...c.tags]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q),
    );
  }, [contacts, search]);

  const handleCopy = async (text: string, label: string) => {
    await navigator.clipboard.writeText(text);
    setStatus({ text: label });
  };

  const handleQuickAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!qaName.trim() || !qaStreet.trim() || !qaCity.trim()) {
      setStatus({ text: 'Please fill in Name, Street, and City.', isError: true });
      return;
    }
    setSavingQuickAdd(true);
    setStatus(null);
    try {
      const m = Number(qaBdayMonth);
      const d = Number(qaBdayDay);
      const dates =
        m >= 1 && m <= 12 && d >= 1 && d <= 31
          ? [
              {
                id: createId('dt'),
                type: 'birthday' as const,
                label: 'Birthday',
                month: m,
                day: d,
                reminderDaysBefore: 7,
              },
            ]
          : [];

      const newContact: Contact = {
        id: createId('cnt'),
        name: qaName.trim(),
        address: {
          street1: qaStreet.trim(),
          city: qaCity.trim(),
          postalCode: qaPostcode.trim(),
          country: qaCountry.trim(),
        },
        tags: [],
        dates,
        updatedAt: new Date().toISOString(),
      };

      const saved = await adapter.saveContact(newContact);
      setContacts((prev) => [...prev, saved].sort((a, b) => a.name.localeCompare(b.name)));
      setQaName('');
      setQaStreet('');
      setQaCity('');
      setQaPostcode('');
      setQaBdayMonth('');
      setQaBdayDay('');
      setQuickAddOpen(false);
      setStatus({ text: `Saved ${saved.name}` });
    } catch (err) {
      setStatus({
        text: err instanceof Error ? err.message : 'Failed to save contact.',
        isError: true,
      });
    } finally {
      setSavingQuickAdd(false);
    }
  };

  const handleAutoFill = async (contact: Contact) => {
    if (typeof chrome === 'undefined' || !chrome.tabs || !chrome.scripting) {
      setStatus({ text: 'Auto-fill requires running inside Chrome or Edge.', isError: true });
      return;
    }
    try {
      const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!activeTab?.id) {
        setStatus({ text: 'No active tab found.', isError: true });
        return;
      }
      const results = await chrome.scripting.executeScript({
        target: { tabId: activeTab.id },
        func: fillAddressFormInPage,
        args: [contact],
      });
      const res = results[0]?.result as FillFormResult | undefined;
      if (res && res.filledCount > 0) {
        setStatus({
          text: `Auto-filled ${res.filledCount} field(s) for ${contact.name}`,
        });
      } else {
        setStatus({
          text: 'No matching address form fields found on this page.',
          isError: true,
        });
      }
    } catch (err) {
      setStatus({
        text: err instanceof Error ? err.message : 'Could not access this page.',
        isError: true,
      });
    }
  };

  const handleScanPage = async () => {
    if (typeof chrome === 'undefined' || !chrome.tabs || !chrome.scripting) {
      setStatus({ text: 'Page scanning requires running inside Chrome or Edge.', isError: true });
      return;
    }
    setScanning(true);
    setStatus(null);
    try {
      const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!activeTab?.id) {
        setStatus({ text: 'No active tab found.', isError: true });
        return;
      }
      const results = await chrome.scripting.executeScript({
        target: { tabId: activeTab.id },
        func: extractAddressTextFromPage,
      });
      const extractedText = (results[0]?.result as string | undefined) ?? '';
      const parsed = parsePastedAddresses(extractedText);
      setScanned(parsed);
      setSelectedImportIds(new Set(parsed.map((p) => p.id)));
      setStatus(
        parsed.length > 0
          ? { text: `Found ${parsed.length} address(es) on this page.` }
          : {
              text: 'No addresses detected on this page. Try opening your Moonpig Address Book.',
              isError: true,
            },
      );
    } catch (err) {
      setStatus({
        text: err instanceof Error ? err.message : 'Failed to scan page.',
        isError: true,
      });
    } finally {
      setScanning(false);
    }
  };

  const handleImportScanned = async () => {
    const chosen = scanned.filter((s) => selectedImportIds.has(s.id));
    if (chosen.length === 0) return;
    try {
      for (const cand of chosen) {
        await adapter.saveContact(candidateToContact(cand, ['Page Import']));
      }
      await loadContacts(adapter);
      setScanned([]);
      setTab('directory');
      setStatus({ text: `Imported ${chosen.length} contact(s) into Katalogos.` });
    } catch (err) {
      setStatus({
        text: err instanceof Error ? err.message : 'Import failed.',
        isError: true,
      });
    }
  };

  const handleConnectGoogle = async () => {
    setConnecting(true);
    setStatus(null);
    try {
      await saveExtClientId(clientId);
      await authenticateWithGoogle(clientId, true);
      const googleAdapter = new GoogleCalendarAdapter({
        getAccessToken: () => authenticateWithGoogle(clientId, false),
      });
      setAdapter(googleAdapter);
      setStatus({ text: 'Connected to Google Calendar!' });
      setTab('directory');
    } catch (err) {
      setStatus({
        text: err instanceof Error ? err.message : 'Google sign-in failed.',
        isError: true,
      });
    } finally {
      setConnecting(false);
    }
  };

  const handleDisconnect = async () => {
    await clearCachedToken();
    setAdapter(demoAdapterRef.current);
    setStatus({ text: 'Switched back to Demo Mode.' });
  };

  return (
    <div className="ext-shell">
      <header className="ext-header">
        <div className="ext-brand">
          <img className="ext-mark" src="./icon-48.png" alt="Katalogos logo" />
          <h1 className="ext-title">Katalogos</h1>
        </div>
        <span className={`ext-badge ${adapter.mode}`}>
          {adapter.mode === 'google' ? 'Google Calendar' : 'Demo Mode'}
        </span>
      </header>

      <nav className="ext-tabs">
        <button
          type="button"
          className={`ext-tab${tab === 'directory' ? ' active' : ''}`}
          onClick={() => setTab('directory')}
        >
          <BookUser size={13} />
          Addresses
        </button>
        <button
          type="button"
          className={`ext-tab${tab === 'import' ? ' active' : ''}`}
          onClick={() => setTab('import')}
        >
          <Download size={13} />
          Import Page
        </button>
        <button
          type="button"
          className={`ext-tab${tab === 'sync' ? ' active' : ''}`}
          onClick={() => setTab('sync')}
        >
          <CalendarCheck2 size={13} />
          Sync
        </button>
      </nav>

      <main className="ext-body">
        {status && (
          <div className={`ext-banner${status.isError ? ' error' : ''}`}>{status.text}</div>
        )}

        {tab === 'directory' && (
          <>
            {upcoming.length > 0 && !quickAddOpen && (
              <section className="ext-upcoming" aria-label="Upcoming dates">
                <div className="ext-upcoming-title">
                  <Calendar size={12} />
                  Upcoming (next 30 days)
                </div>
                {upcoming.map((item) => (
                  <div key={`${item.contact.id}-${item.date.id}`} className="ext-upcoming-row">
                    <span>
                      {getDateTypeEmoji(item.date.type)} <strong>{item.contact.name}</strong> ·{' '}
                      {formatShortDate(item.date.month, item.date.day)} (
                      {item.daysUntil === 0 ? 'Today' : `${item.daysUntil}d`})
                    </span>
                    <button
                      type="button"
                      className="ext-btn"
                      style={{ padding: '3px 7px', fontSize: 11 }}
                      onClick={() =>
                        void handleCopy(
                          formatEnvelopeBlock(item.contact),
                          `Copied ${item.contact.name}'s address`,
                        )
                      }
                    >
                      Copy
                    </button>
                  </div>
                ))}
              </section>
            )}

            <div className="ext-search-row">
              <input
                className="ext-search"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, city, postcode…"
              />
              <button
                type="button"
                className={`ext-btn${quickAddOpen ? '' : ' primary'}`}
                onClick={() => setQuickAddOpen((prev) => !prev)}
                title={quickAddOpen ? 'Close quick add' : 'Quick-add a new contact'}
              >
                {quickAddOpen ? <X size={13} /> : <Plus size={13} />}
                {quickAddOpen ? 'Close' : 'Add'}
              </button>
            </div>

            {quickAddOpen && (
              <form className="ext-card" onSubmit={(e) => void handleQuickAddSubmit(e)}>
                <strong>Quick-Add Contact</strong>
                <input
                  className="ext-search"
                  value={qaName}
                  onChange={(e) => setQaName(e.target.value)}
                  placeholder="Full Name *"
                  required
                />
                <input
                  className="ext-search"
                  value={qaStreet}
                  onChange={(e) => setQaStreet(e.target.value)}
                  placeholder="Street Address *"
                  required
                />
                <div className="ext-two-col">
                  <input
                    className="ext-search"
                    value={qaCity}
                    onChange={(e) => setQaCity(e.target.value)}
                    placeholder="City / Town *"
                    required
                  />
                  <input
                    className="ext-search"
                    value={qaPostcode}
                    onChange={(e) => setQaPostcode(e.target.value)}
                    placeholder="Postcode / ZIP"
                  />
                </div>
                <input
                  className="ext-search"
                  value={qaCountry}
                  onChange={(e) => setQaCountry(e.target.value)}
                  placeholder="Country"
                />
                <div className="ext-two-col">
                  <input
                    className="ext-search"
                    type="number"
                    min={1}
                    max={12}
                    value={qaBdayMonth}
                    onChange={(e) => setQaBdayMonth(e.target.value)}
                    placeholder="Birthday month (1-12)"
                  />
                  <input
                    className="ext-search"
                    type="number"
                    min={1}
                    max={31}
                    value={qaBdayDay}
                    onChange={(e) => setQaBdayDay(e.target.value)}
                    placeholder="Birthday day (1-31)"
                  />
                </div>
                <button type="submit" className="ext-btn primary" disabled={savingQuickAdd}>
                  {savingQuickAdd ? 'Saving…' : 'Save Contact'}
                </button>
              </form>
            )}

            {loading ? (
              <p style={{ color: 'var(--ink-muted)', textAlign: 'center' }}>Loading…</p>
            ) : filtered.length === 0 ? (
              <p style={{ color: 'var(--ink-muted)', textAlign: 'center' }}>No matching contacts.</p>
            ) : (
              filtered.map((contact) => (
                <article key={contact.id} className="ext-card">
                  <h2 className="ext-card-name">{contact.name}</h2>
                  <p className="ext-card-addr">{formatSingleLineAddress(contact.address)}</p>
                  <div className="ext-actions">
                    <button
                      type="button"
                      className="ext-btn primary"
                      onClick={() => void handleAutoFill(contact)}
                      title="Auto-fill address fields on the current tab"
                    >
                      <Wand2 size={12} />
                      Auto-Fill
                    </button>
                    {contact.address.postalCode && (
                      <button
                        type="button"
                        className="ext-btn"
                        onClick={() =>
                          void handleCopy(
                            contact.address.postalCode,
                            `Copied ${contact.address.postalCode}`,
                          )
                        }
                      >
                        {contact.address.postalCode}
                      </button>
                    )}
                    <button
                      type="button"
                      className="ext-btn"
                      onClick={() =>
                        void handleCopy(
                          formatEnvelopeBlock(contact),
                          `Copied envelope for ${contact.name}`,
                        )
                      }
                    >
                      <Copy size={12} />
                      Copy
                    </button>
                  </div>
                </article>
              ))
            )}
          </>
        )}

        {tab === 'import' && (
          <>
            <div className="ext-card">
              <strong>Import from Moonpig or any Address Book page</strong>
              <p className="ext-card-addr">
                Open your saved addresses page in the active tab, then click below to scan and
                import them straight into Katalogos.
              </p>
              <button
                type="button"
                className="ext-btn primary"
                onClick={() => void handleScanPage()}
                disabled={scanning}
              >
                <Download size={13} />
                {scanning ? 'Scanning Page…' : 'Scan Current Page for Addresses'}
              </button>
            </div>

            {scanned.length > 0 && (
              <>
                {scanned.map((cand) => {
                  const checked = selectedImportIds.has(cand.id);
                  return (
                    <label key={cand.id} className="ext-card" style={{ cursor: 'pointer' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setSelectedImportIds((prev) => {
                              const next = new Set(prev);
                              if (next.has(cand.id)) next.delete(cand.id);
                              else next.add(cand.id);
                              return next;
                            })
                          }
                        />
                        <strong>{cand.name}</strong>
                      </div>
                      <p className="ext-card-addr">{formatSingleLineAddress(cand.address)}</p>
                    </label>
                  );
                })}
                <button
                  type="button"
                  className="ext-btn primary"
                  onClick={() => void handleImportScanned()}
                  disabled={selectedImportIds.size === 0}
                >
                  Import {selectedImportIds.size} Selected Address(es)
                </button>
              </>
            )}
          </>
        )}

        {tab === 'sync' && (
          <div className="ext-card">
            <strong>Google Calendar Sync (Chrome &amp; Edge)</strong>
            <p className="ext-card-addr">
              Connect the same <code>Katalogos Address Book</code> Google Calendar used by the web
              app. Add this redirect URI to your Google OAuth Web Client:
              <code className="ext-code">{getExtensionRedirectUri()}</code>
            </p>
            <input
              className="ext-search"
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              placeholder="Google OAuth 2.0 Web Client ID"
            />
            <div className="ext-actions">
              <button
                type="button"
                className="ext-btn primary"
                onClick={() => void handleConnectGoogle()}
                disabled={connecting}
              >
                <RefreshCw size={12} />
                {connecting ? 'Connecting…' : 'Connect Google Calendar'}
              </button>
              {adapter.mode === 'google' && (
                <button type="button" className="ext-btn" onClick={() => void handleDisconnect()}>
                  Use Demo Mode
                </button>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
