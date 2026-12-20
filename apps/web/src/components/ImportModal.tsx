import { useState } from 'react';
import { ClipboardPaste, Sparkles, X } from 'lucide-react';
import {
  candidateToContact,
  parsePastedAddresses,
  type Contact,
  type ParsedAddressCandidate,
} from '@katalogos/core';

interface ImportModalProps {
  importing: boolean;
  onClose: () => void;
  onImportContacts: (contacts: Contact[]) => Promise<void>;
}

const EXAMPLE_PASTE = `Clara Hayes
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
San Francisco, CA 94114`;

export function ImportModal({ importing, onClose, onImportContacts }: ImportModalProps) {
  const [rawText, setRawText] = useState('');
  const [candidates, setCandidates] = useState<ParsedAddressCandidate[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [importTag, setImportTag] = useState('Imported');
  const [error, setError] = useState<string | null>(null);

  const handleParse = (text: string) => {
    setRawText(text);
    const parsed = parsePastedAddresses(text);
    setCandidates(parsed);
    setSelectedIds(new Set(parsed.map((p) => p.id)));
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const updateCandidate = (
    id: string,
    field: 'name' | 'street1' | 'city' | 'postalCode' | 'country',
    value: string,
  ) => {
    setCandidates((prev) =>
      prev.map((c) => {
        if (c.id !== id) return c;
        if (field === 'name') return { ...c, name: value };
        return { ...c, address: { ...c.address, [field]: value } };
      }),
    );
  };

  const handleImport = async () => {
    const chosen = candidates.filter((c) => selectedIds.has(c.id));
    if (chosen.length === 0) {
      setError('Select at least one parsed address to import.');
      return;
    }
    setError(null);
    const tags = importTag
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    const contacts = chosen.map((c) => candidateToContact(c, tags));
    try {
      await onImportContacts(contacts);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to import contacts.');
    }
  };

  const selectedCount = candidates.filter((c) => selectedIds.has(c.id)).length;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="import-modal-title">
      <div className="modal-panel" style={{ maxWidth: 740 }}>
        <div className="modal-header">
          <h2 id="import-modal-title" className="modal-title">
            Smart Paste Import (Moonpig &amp; Plain Text)
          </h2>
          <button type="button" className="btn btn-sm btn-ghost" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          {error && <div className="error-banner">{error}</div>}

          <div className="setup-card">
            <strong>How to import from Moonpig (or anywhere else)</strong>
            <p style={{ margin: '6px 0 0', color: 'var(--ink-muted)' }}>
              Open your Moonpig Address Book, select &amp; copy the addresses on the page, and paste
              them below. Katalogos automatically strips UI buttons like <code>Edit</code> /{' '}
              <code>Delete</code> / <code>Send a card</code> and splits UK, US, Canadian, and
              European postcodes into structured fields.
            </p>
          </div>

          <div className="form-field">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="form-label">Paste address blocks here</span>
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                onClick={() => handleParse(EXAMPLE_PASTE)}
              >
                <Sparkles size={12} />
                Try sample Moonpig paste
              </button>
            </div>
            <textarea
              className="form-textarea"
              rows={6}
              value={rawText}
              onChange={(e) => handleParse(e.target.value)}
              placeholder="Paste one or more addresses separated by blank lines..."
              style={{ fontFamily: 'var(--font-mono)', fontSize: 12.5 }}
            />
          </div>

          <label className="form-field">
            <span className="form-label">Tag imported contacts (optional, comma-separated)</span>
            <input
              className="form-input"
              value={importTag}
              onChange={(e) => setImportTag(e.target.value)}
              placeholder="Moonpig, Holiday Cards"
            />
          </label>

          {candidates.length > 0 && (
            <div>
              <h3 className="form-section-title">
                Detected {candidates.length} {candidates.length === 1 ? 'Address' : 'Addresses'} — Review &amp; Edit
              </h3>
              <div className="import-list">
                {candidates.map((cand) => {
                  const checked = selectedIds.has(cand.id);
                  return (
                    <div key={cand.id} className={`import-row${checked ? '' : ' unchecked'}`}>
                      <div className="import-row-head">
                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontWeight: 500 }}>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleSelect(cand.id)}
                          />
                          <span>{cand.name || 'Unnamed contact'}</span>
                        </label>
                        <span className={`confidence-badge ${cand.confidence}`}>
                          {cand.confidence} confidence
                        </span>
                      </div>
                      <div className="import-fields-grid">
                        <input
                          className="form-input"
                          value={cand.name}
                          onChange={(e) => updateCandidate(cand.id, 'name', e.target.value)}
                          placeholder="Name"
                        />
                        <input
                          className="form-input"
                          value={cand.address.street1}
                          onChange={(e) => updateCandidate(cand.id, 'street1', e.target.value)}
                          placeholder="Street"
                        />
                        <input
                          className="form-input"
                          value={cand.address.city}
                          onChange={(e) => updateCandidate(cand.id, 'city', e.target.value)}
                          placeholder="City"
                        />
                        <input
                          className="form-input"
                          value={cand.address.postalCode}
                          onChange={(e) => updateCandidate(cand.id, 'postalCode', e.target.value)}
                          placeholder="Postcode / ZIP"
                        />
                        <input
                          className="form-input"
                          value={cand.address.country}
                          onChange={(e) => updateCandidate(cand.id, 'country', e.target.value)}
                          placeholder="Country"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button type="button" className="btn" onClick={onClose} disabled={importing}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => void handleImport()}
            disabled={importing || selectedCount === 0}
          >
            <ClipboardPaste size={14} />
            {importing
              ? 'Importing…'
              : `Import ${selectedCount} ${selectedCount === 1 ? 'Contact' : 'Contacts'}`}
          </button>
        </div>
      </div>
    </div>
  );
}
