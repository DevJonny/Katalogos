import { Bell, Calendar, Copy } from 'lucide-react';
import {
  formatEnvelopeBlock,
  formatMilestone,
  formatShortDate,
  getDateTypeEmoji,
  type Contact,
  type UpcomingDateOccurrence,
} from '@katalogos/core';

interface UpcomingDatesPanelProps {
  upcoming: UpcomingDateOccurrence[];
  onCopyAddress: (text: string, label: string) => void;
  onEditContact: (contact: Contact) => void;
}

export function UpcomingDatesPanel({
  upcoming,
  onCopyAddress,
  onEditContact,
}: UpcomingDatesPanelProps) {
  return (
    <section aria-label="Upcoming important dates">
      <div className="section-header">
        <h2 className="section-title">
          <Calendar size={19} />
          Upcoming Dates
        </h2>
        <span className="section-meta">
          {upcoming.length === 0
            ? 'No birthdays or anniversaries in the next 90 days'
            : `Next 90 days · ${upcoming.length} upcoming`}
        </span>
      </div>

      {upcoming.length > 0 && (
        <div className="upcoming-strip">
          {upcoming.map((item) => {
            const isSoon = item.daysUntil <= Math.max(7, item.date.reminderDaysBefore);
            const milestone = formatMilestone(item.date.type, item.milestoneYears);
            const countdownLabel =
              item.daysUntil === 0
                ? 'Today!'
                : item.daysUntil === 1
                  ? 'Tomorrow'
                  : `In ${item.daysUntil} days`;

            return (
              <article
                key={`${item.contact.id}-${item.date.id}`}
                className={`upcoming-card${isSoon ? ' soon' : ''}`}
              >
                <div className="upcoming-top">
                  <div>
                    <h3 className="upcoming-name">
                      {getDateTypeEmoji(item.date.type)} {item.contact.name}
                    </h3>
                    <p className="upcoming-detail">
                      {item.date.label} · {formatShortDate(item.date.month, item.date.day)}
                      {milestone ? ` (${milestone})` : ''}
                    </p>
                  </div>
                  <span className="upcoming-countdown">{countdownLabel}</span>
                </div>

                <div className="upcoming-footer">
                  <span className="contact-meta-item" title="Google Calendar reminder lead time">
                    <Bell size={12} />
                    {item.date.reminderDaysBefore > 0
                      ? `${item.date.reminderDaysBefore}d reminder`
                      : 'Day-of reminder'}
                  </span>
                  <div className="copy-actions">
                    <button
                      type="button"
                      className="btn btn-sm btn-ghost"
                      onClick={() => onEditContact(item.contact)}
                    >
                      Details
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() =>
                        onCopyAddress(
                          formatEnvelopeBlock(item.contact),
                          `Copied ${item.contact.name}'s envelope address`,
                        )
                      }
                    >
                      <Copy size={12} />
                      Copy Address
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
