import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookUser,
  Check,
  ClipboardPaste,
  Download,
  GitMerge,
  Plus,
  RefreshCw,
  Search,
  Settings2,
} from 'lucide-react';
import {
  exportContactsToCsv,
  exportContactsToMoonpigCsv,
  findMergeGroups,
  getUpcomingDates,
  GoogleCalendarAdapter,
  LocalDemoAdapter,
  type CalendarInfo,
  type Contact,
  type StorageAdapter,
} from '@katalogos/core';
import {
  getSavedGoogleClientId,
  GoogleOAuthSession,
  saveGoogleClientId,
} from './googleAuth';
import { ContactCard } from './components/ContactCard';
import { ContactModal } from './components/ContactModal';
import { HouseholdsModal } from './components/HouseholdsModal';
import { ImportModal } from './components/ImportModal';
import { SettingsModal } from './components/SettingsModal';
import { UpcomingDatesPanel } from './components/UpcomingDatesPanel';

export function App() {
  const demoAdapterRef = useRef(new LocalDemoAdapter());
  const oauthSessionRef = useRef(new GoogleOAuthSession());

  const [adapter, setAdapter] = useState<StorageAdapter>(() => demoAdapterRef.current);
  const [calendarInfo, setCalendarInfo] = useState<CalendarInfo | null>(null);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [editingContact, setEditingContact] = useState<Contact | null | undefined>(undefined);
  const [importOpen, setImportOpen] = useState(false);
  const [householdsOpen, setHouseholdsOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [clientId, setClientId] = useState<string>(() => getSavedGoogleClientId());
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const loadFromAdapter = useCallback(async (targetAdapter: StorageAdapter) => {
    setLoading(true);
    setError(null);
    try {
      const info = await targetAdapter.init();
      const list = await targetAdapter.listContacts();
      setCalendarInfo(info);
      setContacts(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load address book.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadFromAdapter(adapter);
  }, [adapter, loadFromAdapter]);

  const handleCopy = useCallback(
    async (text: string, message: string) => {
      try {
        await navigator.clipboard.writeText(text);
        showToast(message);
      } catch {
        setError('Could not access clipboard. You can select and copy the address manually.');
      }
    },
    [showToast],
  );

  const handleSaveContact = async (contact: Contact) => {
    setSaving(true);
    setError(null);
    try {
      const saved = await adapter.saveContact(contact);
      setContacts((prev) => {
        const exists = prev.some((c) => c.id === saved.id);
        const next = exists ? prev.map((c) => (c.id === saved.id ? saved : c)) : [...prev, saved];
        return next.sort((a, b) => a.name.localeCompare(b.name));
      });
      setEditingContact(undefined);
      showToast(
        adapter.mode === 'google'
          ? `Synced ${saved.name} to Google Calendar`
          : `Saved ${saved.name}`,
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteContact = async (contact: Contact) => {
    const confirmed = window.confirm(
      `Remove ${contact.name} and any linked calendar dates from your address book?`,
    );
    if (!confirmed) return;

    setError(null);
    try {
      await adapter.deleteContact(contact.id);
      setContacts((prev) => prev.filter((c) => c.id !== contact.id));
      showToast(`Removed ${contact.name}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete contact.');
    }
  };

  const handleConnectGoogle = async (nextClientId: string) => {
    setConnecting(true);
    setError(null);
    try {
      saveGoogleClientId(nextClientId);
      setClientId(nextClientId.trim());
      await oauthSessionRef.current.requestToken(nextClientId, 'consent');

      const googleAdapter = new GoogleCalendarAdapter({
        getAccessToken: () => oauthSessionRef.current.getValidToken(nextClientId.trim()),
      });
      setAdapter(googleAdapter);
      showToast('Connected to Google Calendar');
    } finally {
      setConnecting(false);
    }
  };

  const handleDisconnectGoogle = () => {
    oauthSessionRef.current.signOut();
    setAdapter(demoAdapterRef.current);
    setSettingsOpen(false);
    showToast('Switched to local Demo Mode');
  };

  const handleResetDemo = async () => {
    demoAdapterRef.current.resetDemoData();
    if (adapter.mode === 'demo') {
      await loadFromAdapter(demoAdapterRef.current);
      showToast('Demo contacts restored');
    }
  };

  const handleMergeGroup = async (merged: Contact, removeIds: string[]) => {
    setSaving(true);
    setError(null);
    try {
      const saved = await adapter.saveContact(merged);
      for (const id of removeIds) {
        await adapter.deleteContact(id);
      }
      setContacts((prev) =>
        prev
          .filter((c) => !removeIds.includes(c.id))
          .map((c) => (c.id === saved.id ? saved : c))
          .sort((a, b) => a.name.localeCompare(b.name)),
      );
      showToast(`Merged into ${saved.name}`);
    } finally {
      setSaving(false);
    }
  };

  const handleImportContacts = async (imported: Contact[]) => {
    setSaving(true);
    setError(null);
    try {
      const savedList: Contact[] = [];
      for (const c of imported) {
        const saved = await adapter.saveContact(c);
        savedList.push(saved);
      }
      setContacts((prev) =>
        [...prev, ...savedList].sort((a, b) => a.name.localeCompare(b.name)),
      );
      showToast(
        `Imported ${savedList.length} ${savedList.length === 1 ? 'contact' : 'contacts'}`,
      );
    } finally {
      setSaving(false);
    }
  };

  const handleExportCsv = (format: 'standard' | 'moonpig') => {
    const csv =
      format === 'moonpig'
        ? exportContactsToMoonpigCsv(filteredContacts)
        : exportContactsToCsv(filteredContacts);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const prefix = format === 'moonpig' ? 'katalogos-moonpig' : 'katalogos-addresses';
    link.download = `${prefix}-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    showToast(
      format === 'moonpig'
        ? `Exported ${filteredContacts.length} addresses for Moonpig Bulk Upload`
        : `Exported ${filteredContacts.length} addresses to CSV`,
    );
  };

  const allTags = useMemo(() => {
    const set = new Set<string>();
    for (const c of contacts) {
      for (const t of c.tags) set.add(t);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [contacts]);

  const filteredContacts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return contacts.filter((c) => {
      if (selectedTag && !c.tags.includes(selectedTag)) return false;
      if (!q) return true;
      const haystack = [
        c.name,
        c.householdName,
        c.email,
        c.phone,
        c.notes,
        c.address.street1,
        c.address.street2,
        c.address.city,
        c.address.state,
        c.address.postalCode,
        c.address.country,
        ...c.tags,
        ...c.dates.map((d) => d.label),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [contacts, searchQuery, selectedTag]);

  const upcomingDates = useMemo(() => getUpcomingDates(contacts, new Date(), 90), [contacts]);
  const mergeGroups = useMemo(() => findMergeGroups(contacts), [contacts]);

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand">
            <img
              className="brand-mark"
              src={`${import.meta.env.BASE_URL}icon-192.png`}
              alt="Katalogos logo"
            />
            <div>
              <h1 className="brand-title">Katalogos</h1>
              <p className="brand-subtitle">Address Book · Backed by Google Calendar</p>
            </div>
          </div>

          <div className="topbar-actions">
            <button
              type="button"
              className={`status-pill ${adapter.mode}`}
              onClick={() => setSettingsOpen(true)}
              title="Configure Google Calendar sync"
            >
              <span className="status-dot" />
              {adapter.mode === 'google'
                ? calendarInfo?.summary ?? 'Google Calendar'
                : 'Demo Mode (Local)'}
            </button>

            <button
              type="button"
              className="btn"
              onClick={() => void loadFromAdapter(adapter)}
              disabled={loading}
              title="Refresh contacts"
            >
              <RefreshCw size={14} className={loading ? 'spin' : undefined} />
              Sync
            </button>

            <button type="button" className="btn" onClick={() => setImportOpen(true)}>
              <ClipboardPaste size={14} />
              Import
            </button>

            <button
              type="button"
              className="btn"
              onClick={() => setHouseholdsOpen(true)}
              title="Merge shared addresses into households or clean up duplicate names"
            >
              <GitMerge size={14} />
              Merge
              {mergeGroups.length > 0 && (
                <span className="count-badge">{mergeGroups.length}</span>
              )}
            </button>

            <button type="button" className="btn" onClick={() => setSettingsOpen(true)}>
              <Settings2 size={14} />
              Calendar Setup
            </button>

            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setEditingContact(null)}
            >
              <Plus size={15} />
              Add Contact
            </button>
          </div>
        </div>
      </header>

      <main className="main-container">
        {error && (
          <div className="error-banner" role="alert">
            <span>{error}</span>
            <button type="button" className="btn btn-sm" onClick={() => setError(null)}>
              Dismiss
            </button>
          </div>
        )}

        <UpcomingDatesPanel
          upcoming={upcomingDates}
          onCopyAddress={(text, msg) => void handleCopy(text, msg)}
          onEditContact={(c) => setEditingContact(c)}
        />

        <section aria-label="Address directory">
          <div className="section-header">
            <h2 className="section-title">
              <BookUser size={19} />
              Address Directory
            </h2>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span className="section-meta">
                {filteredContacts.length} of {contacts.length}{' '}
                {contacts.length === 1 ? 'contact' : 'contacts'}
              </span>
              {filteredContacts.length > 0 && (
                <>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => handleExportCsv('moonpig')}
                    title="Export CSV formatted for Moonpig Bulk Add Addresses"
                  >
                    <Download size={13} />
                    Moonpig CSV
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => handleExportCsv('standard')}
                  >
                    <Download size={13} />
                    Export CSV
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="toolbar" style={{ marginBottom: 16 }}>
            <div className="search-box">
              <Search size={15} className="search-icon" />
              <input
                className="search-input"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by name, city, postal code, tag, or note…"
                aria-label="Search contacts"
              />
            </div>

            {allTags.length > 0 && (
              <div className="tag-bar" role="group" aria-label="Filter by tag">
                <button
                  type="button"
                  className={`tag-pill${selectedTag === null ? ' active' : ''}`}
                  onClick={() => setSelectedTag(null)}
                >
                  All
                </button>
                {allTags.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    className={`tag-pill${selectedTag === tag ? ' active' : ''}`}
                    onClick={() => setSelectedTag(selectedTag === tag ? null : tag)}
                  >
                    {tag}
                  </button>
                ))}
              </div>
            )}
          </div>

          {loading ? (
            <div className="empty-state">
              <h3>Loading your address book…</h3>
              <p>Fetching contacts and linked dates.</p>
            </div>
          ) : filteredContacts.length === 0 ? (
            <div className="empty-state">
              <h3>{contacts.length === 0 ? 'Your address book is empty' : 'No matching contacts'}</h3>
              <p>
                {contacts.length === 0
                  ? 'Add your first contact to store their mailing address and link birthdays or anniversaries.'
                  : 'Try clearing your search or tag filter.'}
              </p>
              {contacts.length === 0 && (
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ marginTop: 12 }}
                  onClick={() => setEditingContact(null)}
                >
                  <Plus size={15} />
                  Add First Contact
                </button>
              )}
            </div>
          ) : (
            <div className="contacts-grid">
              {filteredContacts.map((contact) => (
                <ContactCard
                  key={contact.id}
                  contact={contact}
                  onCopy={(text, msg) => void handleCopy(text, msg)}
                  onEdit={(c) => setEditingContact(c)}
                  onDelete={(c) => void handleDeleteContact(c)}
                />
              ))}
            </div>
          )}
        </section>
      </main>

      {editingContact !== undefined && (
        <ContactModal
          initialContact={editingContact}
          saving={saving}
          onClose={() => setEditingContact(undefined)}
          onSave={handleSaveContact}
        />
      )}

      {importOpen && (
        <ImportModal
          importing={saving}
          onClose={() => setImportOpen(false)}
          onImportContacts={handleImportContacts}
        />
      )}

      {householdsOpen && (
        <HouseholdsModal
          groups={mergeGroups}
          merging={saving}
          onClose={() => setHouseholdsOpen(false)}
          onMergeGroup={handleMergeGroup}
        />
      )}

      {settingsOpen && (
        <SettingsModal
          mode={adapter.mode}
          calendarInfo={calendarInfo}
          clientId={clientId}
          connecting={connecting}
          onClose={() => setSettingsOpen(false)}
          onConnectGoogle={handleConnectGoogle}
          onDisconnectGoogle={handleDisconnectGoogle}
          onResetDemo={handleResetDemo}
        />
      )}

      {toast && (
        <div className="toast" role="status" aria-live="polite">
          <Check size={15} />
          {toast}
        </div>
      )}
    </div>
  );
}
