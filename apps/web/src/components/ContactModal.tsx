import { useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import {
  createId,
  type Contact,
  type ImportantDate,
  type ImportantDateType,
} from '@katalogos/core';

interface ContactModalProps {
  initialContact: Contact | null;
  saving: boolean;
  onClose: () => void;
  onSave: (contact: Contact) => Promise<void>;
}

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const REMINDER_OPTIONS = [
  { value: 0, label: 'Morning of event' },
  { value: 1, label: '1 day before' },
  { value: 3, label: '3 days before' },
  { value: 7, label: '7 days before (mail a card)' },
  { value: 14, label: '14 days before (international post)' },
];

function emptyContact(): Contact {
  return {
    id: createId('cnt'),
    name: '',
    householdName: '',
    email: '',
    phone: '',
    address: {
      street1: '',
      street2: '',
      city: '',
      state: '',
      postalCode: '',
      country: '',
    },
    notes: '',
    tags: [],
    dates: [],
    updatedAt: new Date().toISOString(),
  };
}

export function ContactModal({ initialContact, saving, onClose, onSave }: ContactModalProps) {
  const [draft, setDraft] = useState<Contact>(() =>
    initialContact
      ? {
          ...initialContact,
          address: { ...initialContact.address },
          tags: [...initialContact.tags],
          dates: initialContact.dates.map((d) => ({ ...d })),
        }
      : emptyContact(),
  );
  const [tagsText, setTagsText] = useState(() => (initialContact?.tags ?? []).join(', '));
  const [error, setError] = useState<string | null>(null);

  const updateAddress = (field: keyof Contact['address'], value: string) => {
    setDraft((prev) => ({
      ...prev,
      address: { ...prev.address, [field]: value },
    }));
  };

  const addDate = () => {
    const newDate: ImportantDate = {
      id: createId('dt'),
      type: 'birthday',
      label: 'Birthday',
      month: new Date().getMonth() + 1,
      day: new Date().getDate(),
      reminderDaysBefore: 7,
    };
    setDraft((prev) => ({ ...prev, dates: [...prev.dates, newDate] }));
  };

  const updateDate = (index: number, patch: Partial<ImportantDate>) => {
    setDraft((prev) => {
      const next = [...prev.dates];
      next[index] = { ...next[index], ...patch };
      return { ...prev, dates: next };
    });
  };

  const removeDate = (index: number) => {
    setDraft((prev) => ({
      ...prev,
      dates: prev.dates.filter((_, i) => i !== index),
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.name.trim()) {
      setError('Please enter a name for this contact.');
      return;
    }
    if (!draft.address.street1.trim() || !draft.address.city.trim()) {
      setError('Please enter at least a street address and city.');
      return;
    }

    setError(null);
    const parsedTags = tagsText
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

    const cleaned: Contact = {
      ...draft,
      name: draft.name.trim(),
      householdName: draft.householdName?.trim() || undefined,
      email: draft.email?.trim() || undefined,
      phone: draft.phone?.trim() || undefined,
      notes: draft.notes?.trim() || undefined,
      tags: Array.from(new Set(parsedTags)),
      dates: draft.dates.map((d) => ({
        ...d,
        label: d.label.trim() || 'Important Date',
        month: Math.min(12, Math.max(1, Number(d.month) || 1)),
        day: Math.min(31, Math.max(1, Number(d.day) || 1)),
        year: d.year && Number(d.year) >= 1900 ? Number(d.year) : undefined,
      })),
    };

    try {
      await onSave(cleaned);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save contact.');
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="contact-modal-title">
      <form className="modal-panel" onSubmit={handleSubmit}>
        <div className="modal-header">
          <h2 id="contact-modal-title" className="modal-title">
            {initialContact ? `Edit ${initialContact.name}` : 'New Address Book Entry'}
          </h2>
          <button type="button" className="btn btn-sm btn-ghost" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          {error && <div className="error-banner">{error}</div>}

          <div>
            <h3 className="form-section-title">Recipient</h3>
            <div className="form-grid">
              <label className="form-field">
                <span className="form-label">Full Name *</span>
                <input
                  className="form-input"
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  placeholder="Maya Lin"
                  required
                />
              </label>
              <label className="form-field">
                <span className="form-label">Household / Envelope Name</span>
                <input
                  className="form-input"
                  value={draft.householdName ?? ''}
                  onChange={(e) => setDraft({ ...draft, householdName: e.target.value })}
                  placeholder="Maya Lin & Sam Patel"
                />
              </label>
              <label className="form-field">
                <span className="form-label">Email</span>
                <input
                  className="form-input"
                  type="email"
                  value={draft.email ?? ''}
                  onChange={(e) => setDraft({ ...draft, email: e.target.value })}
                  placeholder="maya@example.com"
                />
              </label>
              <label className="form-field">
                <span className="form-label">Phone</span>
                <input
                  className="form-input"
                  value={draft.phone ?? ''}
                  onChange={(e) => setDraft({ ...draft, phone: e.target.value })}
                  placeholder="+1 (415) 555-0148"
                />
              </label>
            </div>
          </div>

          <div>
            <h3 className="form-section-title">Mailing Address</h3>
            <div className="form-grid">
              <label className="form-field full">
                <span className="form-label">Street Address *</span>
                <input
                  className="form-input"
                  value={draft.address.street1}
                  onChange={(e) => updateAddress('street1', e.target.value)}
                  placeholder="742 Sanchez St"
                  required
                />
              </label>
              <label className="form-field full">
                <span className="form-label">Apartment, Suite, Unit</span>
                <input
                  className="form-input"
                  value={draft.address.street2 ?? ''}
                  onChange={(e) => updateAddress('street2', e.target.value)}
                  placeholder="Apt 2B"
                />
              </label>
              <label className="form-field">
                <span className="form-label">City *</span>
                <input
                  className="form-input"
                  value={draft.address.city}
                  onChange={(e) => updateAddress('city', e.target.value)}
                  placeholder="San Francisco"
                  required
                />
              </label>
              <label className="form-field">
                <span className="form-label">State / County / Region</span>
                <input
                  className="form-input"
                  value={draft.address.state ?? ''}
                  onChange={(e) => updateAddress('state', e.target.value)}
                  placeholder="CA"
                />
              </label>
              <label className="form-field">
                <span className="form-label">Postal / ZIP Code</span>
                <input
                  className="form-input"
                  value={draft.address.postalCode}
                  onChange={(e) => updateAddress('postalCode', e.target.value)}
                  placeholder="94114"
                />
              </label>
              <label className="form-field">
                <span className="form-label">Country</span>
                <input
                  className="form-input"
                  value={draft.address.country}
                  onChange={(e) => updateAddress('country', e.target.value)}
                  placeholder="United States"
                />
              </label>
            </div>
          </div>

          <div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 10,
              }}
            >
              <h3 className="form-section-title" style={{ margin: 0 }}>
                Linked Important Dates (Synced as Yearly Calendar Events)
              </h3>
              <button type="button" className="btn btn-sm" onClick={addDate}>
                <Plus size={13} />
                Add Date
              </button>
            </div>

            {draft.dates.length === 0 ? (
              <p style={{ margin: 0, fontSize: 13, color: 'var(--ink-muted)' }}>
                No linked dates yet. Add a birthday or anniversary to create an annual Google Calendar
                event with this address attached.
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {draft.dates.map((d, idx) => (
                  <div key={d.id} className="date-editor-row">
                    <div className="date-editor-grid">
                      <select
                        className="form-select"
                        aria-label="Date type"
                        value={d.type}
                        onChange={(e) => {
                          const nextType = e.target.value as ImportantDateType;
                          const defaultLabel =
                            nextType === 'birthday'
                              ? 'Birthday'
                              : nextType === 'anniversary'
                                ? 'Anniversary'
                                : nextType === 'holiday'
                                  ? 'Holiday Card'
                                  : d.label;
                          updateDate(idx, {
                            type: nextType,
                            label:
                              d.label === 'Birthday' ||
                              d.label === 'Anniversary' ||
                              d.label === 'Holiday Card'
                                ? defaultLabel
                                : d.label,
                          });
                        }}
                      >
                        <option value="birthday">🎂 Birthday</option>
                        <option value="anniversary">💍 Anniversary</option>
                        <option value="holiday">✉️ Holiday</option>
                        <option value="custom">📅 Custom</option>
                      </select>

                      <input
                        className="form-input"
                        aria-label="Date label"
                        value={d.label}
                        onChange={(e) => updateDate(idx, { label: e.target.value })}
                        placeholder="Label (e.g. Birthday)"
                      />

                      <select
                        className="form-select"
                        aria-label="Month"
                        value={d.month}
                        onChange={(e) => updateDate(idx, { month: Number(e.target.value) })}
                      >
                        {MONTHS.map((m, mIdx) => (
                          <option key={m} value={mIdx + 1}>
                            {m}
                          </option>
                        ))}
                      </select>

                      <input
                        className="form-input"
                        aria-label="Day"
                        type="number"
                        min={1}
                        max={31}
                        value={d.day}
                        onChange={(e) => updateDate(idx, { day: Number(e.target.value) })}
                        placeholder="Day"
                      />

                      <input
                        className="form-input"
                        aria-label="Year (optional)"
                        type="number"
                        min={1900}
                        max={2100}
                        value={d.year ?? ''}
                        onChange={(e) =>
                          updateDate(idx, {
                            year: e.target.value ? Number(e.target.value) : undefined,
                          })
                        }
                        placeholder="Year (opt)"
                      />
                    </div>

                    <div className="date-editor-bottom">
                      <label
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 8,
                          fontSize: 12.5,
                          color: 'var(--ink-muted)',
                        }}
                      >
                        Calendar Reminder:
                        <select
                          className="form-select"
                          style={{ width: 'auto', padding: '5px 8px', fontSize: 12.5 }}
                          value={d.reminderDaysBefore}
                          onChange={(e) =>
                            updateDate(idx, { reminderDaysBefore: Number(e.target.value) })
                          }
                        >
                          {REMINDER_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </label>

                      <button
                        type="button"
                        className="btn btn-sm btn-danger"
                        onClick={() => removeDate(idx)}
                      >
                        <Trash2 size={13} />
                        Remove
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <h3 className="form-section-title">Tags &amp; Notes</h3>
            <div className="form-grid">
              <label className="form-field full">
                <span className="form-label">Tags (comma-separated)</span>
                <input
                  className="form-input"
                  value={tagsText}
                  onChange={(e) => setTagsText(e.target.value)}
                  placeholder="Family, Friends, Holiday Cards"
                />
              </label>
              <label className="form-field full">
                <span className="form-label">Notes</span>
                <textarea
                  className="form-textarea"
                  rows={2}
                  value={draft.notes ?? ''}
                  onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
                  placeholder="Gift ideas, postal quirks, kids' names..."
                />
              </label>
            </div>
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? 'Syncing…' : initialContact ? 'Save Changes' : 'Add to Address Book'}
          </button>
        </div>
      </form>
    </div>
  );
}
