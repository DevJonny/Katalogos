import { useState } from 'react';
import { CalendarCheck2, LogOut, RotateCcw, X } from 'lucide-react';
import type { CalendarInfo } from '@katalogos/core';

interface SettingsModalProps {
  mode: 'demo' | 'google';
  calendarInfo: CalendarInfo | null;
  clientId: string;
  connecting: boolean;
  onClose: () => void;
  onConnectGoogle: (clientId: string) => Promise<void>;
  onDisconnectGoogle: () => void;
  onResetDemo: () => Promise<void>;
}

export function SettingsModal({
  mode,
  calendarInfo,
  clientId,
  connecting,
  onClose,
  onConnectGoogle,
  onDisconnectGoogle,
  onResetDemo,
}: SettingsModalProps) {
  const [inputClientId, setInputClientId] = useState(clientId);
  const [error, setError] = useState<string | null>(null);

  const handleConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await onConnectGoogle(inputClientId);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to connect Google Calendar.');
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="settings-modal-title">
      <div className="modal-panel">
        <div className="modal-header">
          <h2 id="settings-modal-title" className="modal-title">
            Google Calendar Storage
          </h2>
          <button type="button" className="btn btn-sm btn-ghost" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          {error && <div className="error-banner">{error}</div>}

          <div className="setup-card">
            <strong>How Katalogos stores your address book</strong>
            <p style={{ margin: '6px 0 0', color: 'var(--ink-muted)' }}>
              When connected, Katalogos creates a dedicated secondary calendar named{' '}
              <code>Katalogos Address Book</code> in your Google account so your primary calendar
              stays uncluttered. Each birthday or anniversary becomes a yearly recurring event with
              the person’s formatted mailing address in the event location and notes—plus a reminder
              ahead of time so you can send a card.
            </p>
          </div>

          {mode === 'google' ? (
            <div className="setup-card" style={{ borderColor: '#c2dfd0', background: 'var(--sage-soft)' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                <div>
                  <strong style={{ color: 'var(--sage)' }}>Connected to Google Calendar</strong>
                  <div style={{ fontSize: 13, color: 'var(--ink-muted)', marginTop: 3 }}>
                    Calendar: <code>{calendarInfo?.summary ?? 'Katalogos Address Book'}</code>
                  </div>
                </div>
                <button type="button" className="btn" onClick={onDisconnectGoogle}>
                  <LogOut size={14} />
                  Switch to Demo Mode
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleConnect} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <label className="form-field">
                <span className="form-label">Google OAuth 2.0 Web Client ID</span>
                <input
                  className="form-input"
                  value={inputClientId}
                  onChange={(e) => setInputClientId(e.target.value)}
                  placeholder="1234567890-abcdef.apps.googleusercontent.com"
                />
              </label>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={async () => {
                    await onResetDemo();
                    onClose();
                  }}
                >
                  <RotateCcw size={13} />
                  Reset Demo Contacts
                </button>

                <button type="submit" className="btn btn-primary" disabled={connecting}>
                  <CalendarCheck2 size={15} />
                  {connecting ? 'Connecting…' : 'Connect Google Calendar'}
                </button>
              </div>
            </form>
          )}

          <div className="setup-card">
            <strong>Quick Google Cloud setup (one-time)</strong>
            <ol>
              <li>
                Open Google Cloud Console, create or select a project, and enable the{' '}
                <code>Google Calendar API</code>.
              </li>
              <li>
                Configure the OAuth consent screen (External, add your Google account as a Test
                User).
              </li>
              <li>
                Create an <strong>OAuth 2.0 Client ID</strong> of type{' '}
                <strong>Web application</strong> and add <code>{window.location.origin}</code> under{' '}
                <em>Authorized JavaScript origins</em>.
              </li>
              <li>
                Paste the Client ID above (or set <code>VITE_GOOGLE_CLIENT_ID</code> in{' '}
                <code>apps/web/.env.local</code>).
              </li>
            </ol>
          </div>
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
