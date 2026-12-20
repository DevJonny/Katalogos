import { useState } from 'react';
import { GitMerge, Home, Users, X } from 'lucide-react';
import {
  formatSingleLineAddress,
  mergeContactsIntoHousehold,
  suggestHouseholdName,
  type Contact,
  type MergeGroup,
} from '@katalogos/core';

interface HouseholdsModalProps {
  groups: MergeGroup[];
  merging: boolean;
  onClose: () => void;
  onMergeGroup: (merged: Contact, removeIds: string[]) => Promise<void>;
}

interface GroupDraft {
  name: string;
  householdName: string;
  primaryAddressContactId: string;
}

export function HouseholdsModal({
  groups,
  merging,
  onClose,
  onMergeGroup,
}: HouseholdsModalProps) {
  const [drafts, setDrafts] = useState<Record<string, GroupDraft>>(() => {
    const initial: Record<string, GroupDraft> = {};
    for (const g of groups) {
      const suggestion = suggestHouseholdName(g.contacts);
      initial[g.id] = {
        name: suggestion.name,
        householdName: suggestion.householdName,
        primaryAddressContactId: g.contacts[0].id,
      };
    }
    return initial;
  });

  const [error, setError] = useState<string | null>(null);

  const getDraft = (group: MergeGroup): GroupDraft => {
    if (drafts[group.id]) return drafts[group.id];
    const suggestion = suggestHouseholdName(group.contacts);
    return {
      name: suggestion.name,
      householdName: suggestion.householdName,
      primaryAddressContactId: group.contacts[0].id,
    };
  };

  const updateDraft = (groupId: string, group: MergeGroup, patch: Partial<GroupDraft>) => {
    setDrafts((prev) => ({
      ...prev,
      [groupId]: { ...getDraft(group), ...patch },
    }));
  };

  const handleMerge = async (group: MergeGroup) => {
    setError(null);
    const draft = getDraft(group);
    const merged = mergeContactsIntoHousehold(group.contacts, draft);
    const removeIds = group.contacts
      .map((c) => c.id)
      .filter((id) => id !== merged.id);

    try {
      await onMergeGroup(merged, removeIds);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to merge group.');
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="households-modal-title"
    >
      <div className="modal-panel" style={{ maxWidth: 720 }}>
        <div className="modal-header">
          <h2 id="households-modal-title" className="modal-title">
            Households &amp; Duplicate Cleanup
          </h2>
          <button
            type="button"
            className="btn btn-sm btn-ghost"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          {error && <div className="error-banner">{error}</div>}

          {groups.length === 0 ? (
            <div className="empty-state" style={{ padding: '32px 16px' }}>
              <h3>Everything looks tidy!</h3>
              <p>No duplicate names or unmerged shared addresses were found.</p>
            </div>
          ) : (
            <>
              <div className="setup-card">
                <strong>Safe merging:</strong> Merging preserves all birthdays, anniversaries,
                tags, and notes from every person in the group (prefixing generic “Birthday”
                labels with each person’s name so nothing gets mixed up).
              </div>

              {groups.map((group) => {
                const draft = getDraft(group);
                return (
                  <div key={group.id} className="import-row">
                    <div className="import-row-head">
                      <strong style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        {group.kind === 'same-address' ? (
                          <Home size={15} />
                        ) : (
                          <Users size={15} />
                        )}
                        {group.label}
                      </strong>
                      <span
                        className={`confidence-badge ${group.kind === 'same-address' ? 'high' : 'medium'}`}
                      >
                        {group.kind === 'same-address'
                          ? `${group.contacts.length} at same address`
                          : 'Duplicate name'}
                      </span>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      <span className="form-label">Select which address to keep:</span>
                      {group.contacts.map((c) => (
                        <label
                          key={c.id}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 8,
                            fontSize: 13,
                            padding: '6px 8px',
                            borderRadius: 6,
                            background:
                              draft.primaryAddressContactId === c.id
                                ? 'var(--surface)'
                                : 'transparent',
                            border:
                              draft.primaryAddressContactId === c.id
                                ? '1px solid var(--border-strong)'
                                : '1px solid transparent',
                            cursor: 'pointer',
                          }}
                        >
                          <input
                            type="radio"
                            name={`primary-${group.id}`}
                            checked={draft.primaryAddressContactId === c.id}
                            onChange={() =>
                              updateDraft(group.id, group, { primaryAddressContactId: c.id })
                            }
                          />
                          <span>
                            <strong>{c.name}</strong> — {formatSingleLineAddress(c.address)}
                          </span>
                        </label>
                      ))}
                    </div>

                    <div className="form-grid" style={{ marginTop: 4 }}>
                      <label className="form-field">
                        <span className="form-label">Merged Display Name</span>
                        <input
                          className="form-input"
                          value={draft.name}
                          onChange={(e) => updateDraft(group.id, group, { name: e.target.value })}
                        />
                      </label>
                      <label className="form-field">
                        <span className="form-label">Envelope Greeting (optional)</span>
                        <input
                          className="form-input"
                          value={draft.householdName}
                          onChange={(e) =>
                            updateDraft(group.id, group, { householdName: e.target.value })
                          }
                          placeholder="e.g. The Olliff-Lee Family"
                        />
                      </label>
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 4 }}>
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        onClick={() => void handleMerge(group)}
                        disabled={merging}
                      >
                        <GitMerge size={13} />
                        {merging ? 'Merging…' : `Merge ${group.contacts.length} Entries`}
                      </button>
                    </div>
                  </div>
                );
              })}
            </>
          )}
        </div>

        <div className="modal-footer">
          <button type="button" className="btn" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
