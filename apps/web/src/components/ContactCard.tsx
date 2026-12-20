import { Bell, Copy, Mail, MapPin, Pencil, Phone, Trash2 } from 'lucide-react';
import {
  formatAddressLines,
  formatEnvelopeBlock,
  formatShortDate,
  formatSingleLineAddress,
  getDateTypeEmoji,
  type Contact,
} from '@katalogos/core';

interface ContactCardProps {
  contact: Contact;
  onCopy: (text: string, message: string) => void;
  onEdit: (contact: Contact) => void;
  onDelete: (contact: Contact) => void;
}

export function ContactCard({ contact, onCopy, onEdit, onDelete }: ContactCardProps) {
  const addressLines = formatAddressLines(contact.address);

  return (
    <article className="contact-card">
      <div className="contact-header">
        <div>
          <h3 className="contact-name">{contact.name}</h3>
          {contact.householdName && (
            <p className="contact-household">Envelope: {contact.householdName}</p>
          )}
        </div>
        <div className="contact-card-actions">
          <button
            type="button"
            className="btn btn-sm btn-ghost"
            title="Edit contact"
            aria-label={`Edit ${contact.name}`}
            onClick={() => onEdit(contact)}
          >
            <Pencil size={14} />
          </button>
          <button
            type="button"
            className="btn btn-sm btn-danger"
            title="Delete contact"
            aria-label={`Delete ${contact.name}`}
            onClick={() => onDelete(contact)}
          >
            <Trash2 size={14} />
          </button>
        </div>
      </div>

      <div className="envelope-block" title="Click any line to copy it individually">
        {addressLines.length > 0 ? (
          addressLines.map((line, idx) => (
            <button
              key={`${idx}-${line}`}
              type="button"
              className="copyable-line"
              onClick={() => onCopy(line, `Copied “${line}”`)}
              title={`Click to copy “${line}”`}
            >
              <span>{line}</span>
              <Copy size={11} className="copyable-line-icon" />
            </button>
          ))
        ) : (
          <span style={{ color: 'var(--ink-faint)' }}>No street address yet</span>
        )}
      </div>

      {(contact.email || contact.phone) && (
        <div className="contact-meta">
          {contact.email && (
            <button
              type="button"
              className="contact-meta-item copyable-meta"
              onClick={() => onCopy(contact.email!, `Copied ${contact.email}`)}
              title="Click to copy email"
            >
              <Mail size={13} />
              {contact.email}
            </button>
          )}
          {contact.phone && (
            <button
              type="button"
              className="contact-meta-item copyable-meta"
              onClick={() => onCopy(contact.phone!, `Copied ${contact.phone}`)}
              title="Click to copy phone"
            >
              <Phone size={13} />
              {contact.phone}
            </button>
          )}
        </div>
      )}

      {contact.dates.length > 0 && (
        <div className="dates-list">
          {contact.dates.map((d) => (
            <span key={d.id} className="date-chip">
              <span>{getDateTypeEmoji(d.type)}</span>
              <span>
                {d.label}: <strong>{formatShortDate(d.month, d.day, d.year)}</strong>
              </span>
              {d.reminderDaysBefore > 0 && (
                <span className="date-chip-reminder" title={`Reminder ${d.reminderDaysBefore} days before`}>
                  <Bell size={10} style={{ verticalAlign: 'middle', marginRight: 2 }} />
                  {d.reminderDaysBefore}d
                </span>
              )}
            </span>
          ))}
        </div>
      )}

      {contact.notes && <p className="contact-notes">“{contact.notes}”</p>}

      <div className="contact-footer">
        <div className="card-tags">
          {contact.tags.map((tag) => (
            <span key={tag} className="mini-tag">
              {tag}
            </span>
          ))}
        </div>
        <div className="copy-actions">
          {contact.address.postalCode && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() =>
                onCopy(contact.address.postalCode, `Copied postcode ${contact.address.postalCode}`)
              }
              title="Copy postcode/ZIP only (great for UK address lookups)"
            >
              {contact.address.postalCode}
            </button>
          )}
          <button
            type="button"
            className="btn btn-sm"
            onClick={() =>
              onCopy(formatSingleLineAddress(contact.address), `Copied 1-line address for ${contact.name}`)
            }
            title="Copy single-line address"
          >
            <MapPin size={12} />
            1-Line
          </button>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={() =>
              onCopy(formatEnvelopeBlock(contact), `Copied envelope address for ${contact.name}`)
            }
            title="Copy multi-line envelope address"
          >
            <Copy size={12} />
            Envelope
          </button>
        </div>
      </div>
    </article>
  );
}
