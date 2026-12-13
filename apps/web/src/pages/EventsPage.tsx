import {
  ArrowDown,
  ArrowUpRight,
  CalendarDays,
  CalendarSearch,
  MapPin,
  MicVocal,
  Music2,
  Search,
  SlidersHorizontal,
  Ticket,
  Trophy,
} from 'lucide-react';
import { useCallback, useState } from 'react';
import { bookEvent, getEvents } from '../api/requests';
import type { Event, EventQuery, Filters } from '../api/types';
import { eventDate, price } from '../shared/format';
import { Pagination } from '../shared/Pagination';
import { Empty, Field, Loading, Modal, Notice, useAction } from '../shared/ui';
import { useClock } from '../shared/use-clock';
import { useResource } from '../shared/use-resource';

const filterFields = [
  'name',
  'venue',
  'category',
  'startDate',
  'endDate',
  'minPrice',
  'maxPrice',
] as const;

function EventCard({
  event,
  now,
  onBook,
}: {
  event: Event;
  now: number;
  onBook: () => void;
}) {
  const started = new Date(event.startsAt).getTime() <= now;
  const soldOut = event.availableSeats < 1;
  const category = event.category.toLowerCase();
  const themes = category.includes('sport')
    ? ([Trophy, 'sport'] as const)
    : /music|concert|festival/.test(category)
      ? ([Music2, 'music'] as const)
      : /talk|conference|comedy/.test(category)
        ? ([MicVocal, 'talk'] as const)
        : ([Ticket, 'general'] as const);
  const [Icon, style] = themes;
  return (
    <article className="event-card">
      <div className={`event-cover cover-${style}`}>
        <span className="tag">{event.category}</span>
        <Icon
          size={78}
          strokeWidth={1.05}
          className="cover-icon"
          aria-hidden="true"
        />
      </div>
      <div className="event-body">
        <h3>{event.name}</h3>
        <p className="detail">
          <CalendarDays size={16} />
          <time dateTime={event.startsAt}>
            {eventDate.format(new Date(event.startsAt))}
          </time>
        </p>
        <p className="detail">
          <MapPin size={16} />
          {event.venue}
        </p>
        <div className="event-bottom">
          <div>
            <div className="event-price">{price(event.ticketPrice)}</div>
            <div className="small muted">
              {soldOut ? 'Sold out' : `${event.availableSeats} seats available`}
            </div>
          </div>
          <button
            className="button primary"
            type="button"
            disabled={started || soldOut}
            onClick={onBook}
            aria-label={started || soldOut ? undefined : `Book ${event.name}`}
          >
            {started ? 'Started' : soldOut ? 'Sold out' : 'Book'}
            {!started && !soldOut && <ArrowUpRight size={16} />}
          </button>
        </div>
      </div>
    </article>
  );
}

function BookModal({
  event,
  now,
  onClose,
  onBooked,
  onChanged,
}: {
  event: Event;
  now: number;
  onClose: () => void;
  onBooked: (message: string) => void;
  onChanged: () => void;
}) {
  const [quantity, setQuantity] = useState('1');
  const { busy, error, run } = useAction();
  const amount = Number(quantity);
  const valid =
    Number.isSafeInteger(amount) &&
    amount >= 1 &&
    amount <= event.availableSeats;
  const started = new Date(event.startsAt).getTime() <= now;
  return (
    <Modal title="Book tickets" onClose={onClose} busy={busy}>
      <p className="muted">{event.name}</p>
      {error && <Notice error>{error}</Notice>}
      {started && <Notice error>This event has started.</Notice>}
      <form
        className="form-stack"
        onSubmit={(submission) => {
          submission.preventDefault();
          if (!valid || started) return;
          void run(async () => {
            try {
              const booking = await bookEvent(event.id, amount);
              onBooked(
                `Booking confirmed. ${booking.tickets} ${booking.tickets === 1 ? 'ticket' : 'tickets'} for ${event.name}.`,
              );
            } catch (error) {
              onChanged();
              throw error;
            }
          });
        }}
      >
        <Field label="Ticket quantity">
          <input
            type="number"
            min={1}
            max={event.availableSeats}
            step={1}
            required
            value={quantity}
            onChange={(change) => setQuantity(change.target.value)}
          />
        </Field>
        <div className="ticket-summary">
          <div>
            <span>Price per ticket</span>
            <strong>{price(event.ticketPrice)}</strong>
          </div>
          <div>
            <span>Total</span>
            <strong>{valid ? price(event.ticketPrice, amount) : '—'}</strong>
          </div>
        </div>
        <p className="small muted">
          {event.availableSeats} seats shown. Availability and price are
          confirmed when you book.
        </p>
        <div className="dialog-actions">
          <button
            type="button"
            className="button secondary"
            onClick={onClose}
            disabled={busy}
          >
            Back
          </button>
          <button
            className="button primary"
            disabled={!valid || started || busy}
          >
            {busy ? 'Booking…' : 'Confirm booking'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function EventsPage() {
  const now = useClock();
  const [query, setQuery] = useState<EventQuery>({ page: 1, pageSize: 12 });
  const [selected, setSelected] = useState<Event>();
  const [notice, setNotice] = useState('');
  const load = useCallback(
    (signal: AbortSignal) => getEvents(query, signal),
    [query],
  );
  const resource = useResource(load);

  return (
    <>
      <section className="hero">
        <div className="hero-content">
          <h1>
            Find your next
            <br />
            live experience.
          </h1>
          <p>
            Explore upcoming events, find your seats, and book in a few clicks.
          </p>
          <a className="button primary" href="#upcoming">
            Browse events <ArrowDown size={17} />
          </a>
        </div>
      </section>
      <section className="section" id="upcoming">
        <div className="section-heading">
          <h2>Upcoming events</h2>
          {resource.data && (
            <span className="muted small">
              {resource.data.pagination.total}{' '}
              {resource.data.pagination.total === 1 ? 'event' : 'events'}
            </span>
          )}
        </div>
        {notice && <Notice dismiss={() => setNotice('')}>{notice}</Notice>}
        <form
          className="filters"
          aria-label="Event search"
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            const filters: Partial<Filters> = {};
            for (const field of filterFields) {
              const value = String(form.get(field) ?? '').trim();
              if (!value) continue;
              filters[field] =
                field === 'startDate'
                  ? new Date(`${value}T00:00:00.000`).toISOString()
                  : field === 'endDate'
                    ? new Date(`${value}T23:59:59.999`).toISOString()
                    : value;
            }
            setQuery({ page: 1, pageSize: 12, ...filters });
          }}
          onReset={() => setQuery({ page: 1, pageSize: 12 })}
        >
          <div className="filter-row">
            <Field label="Event name">
              <input name="name" placeholder="Search by name" maxLength={200} />
            </Field>
            <Field label="Venue">
              <input
                name="venue"
                placeholder="Search by venue"
                maxLength={200}
              />
            </Field>
            <Field label="Category">
              <input
                name="category"
                placeholder="Any category"
                maxLength={100}
              />
            </Field>
            <button className="button primary">
              <Search size={17} /> Search
            </button>
          </div>
          <details className="filter-extra">
            <summary>
              <SlidersHorizontal size={16} /> Date and price filters
            </summary>
            <div className="filter-row filter-dates">
              <Field label="From date">
                <input type="date" name="startDate" />
              </Field>
              <Field label="To date">
                <input type="date" name="endDate" />
              </Field>
              <Field label="Minimum price">
                <input type="number" min={0} step=".01" name="minPrice" />
              </Field>
              <Field label="Maximum price">
                <input type="number" min={0} step=".01" name="maxPrice" />
              </Field>
              <button type="reset" className="button secondary">
                Clear
              </button>
            </div>
          </details>
        </form>
        {resource.loading && <Loading label="Loading events…" />}
        {resource.error && (
          <>
            <Notice error>{resource.error}</Notice>
            <button className="button secondary" onClick={resource.reload}>
              Try again
            </button>
          </>
        )}
        {resource.data && (
          <>
            {resource.data.events.length ? (
              <div className="event-grid">
                {resource.data.events.map((event) => (
                  <EventCard
                    key={event.id}
                    event={event}
                    now={now}
                    onBook={() => setSelected(event)}
                  />
                ))}
              </div>
            ) : (
              <Empty
                icon={<CalendarSearch size={28} />}
                title="No events found"
              >
                <p>
                  Try changing the search or filters, or check back for new
                  events.
                </p>
              </Empty>
            )}
            <Pagination
              value={resource.data.pagination}
              onPage={(page) => setQuery((previous) => ({ ...previous, page }))}
            />
          </>
        )}
      </section>
      {selected && (
        <BookModal
          event={
            resource.data?.events.find(({ id }) => id === selected.id) ??
            selected
          }
          now={now}
          onClose={() => setSelected(undefined)}
          onChanged={resource.reload}
          onBooked={(message) => {
            setSelected(undefined);
            setNotice(message);
            resource.reload();
          }}
        />
      )}
    </>
  );
}
