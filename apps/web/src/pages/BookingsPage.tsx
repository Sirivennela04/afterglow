import { CalendarDays, MapPin, Ticket } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { cancelBooking, getBookings } from '../api/requests';
import type { BookingHistory } from '../api/types';
import { eventDate, price } from '../shared/format';
import { Empty, Loading, Modal, Notice, useAction } from '../shared/ui';
import { useClock } from '../shared/use-clock';
import { useResource } from '../shared/use-resource';

function CancelModal({
  booking,
  onClose,
  onDone,
}: {
  booking: BookingHistory;
  onClose: () => void;
  onDone: () => void;
}) {
  const { busy, error, run } = useAction();
  return (
    <Modal title="Cancel booking?" busy={busy} onClose={onClose}>
      <p className="muted">
        Cancel your booking for {booking.event.name}? This releases all{' '}
        {booking.tickets} {booking.tickets === 1 ? 'ticket' : 'tickets'}.
      </p>
      {error && <Notice error>{error}</Notice>}
      <div className="dialog-actions">
        <button className="button secondary" onClick={onClose} disabled={busy}>
          Keep booking
        </button>
        <button
          className="button danger"
          disabled={busy}
          onClick={() =>
            void run(async () => {
              await cancelBooking(booking.id);
              onDone();
            })
          }
        >
          {busy ? 'Cancelling…' : 'Confirm cancellation'}
        </button>
      </div>
    </Modal>
  );
}
export function BookingsPage() {
  const resource = useResource(getBookings);
  const now = useClock();
  const [selected, setSelected] = useState<BookingHistory>();
  const [notice, setNotice] = useState('');
  return (
    <section className="section page-section">
      <div className="page-heading">
        <h1>My bookings</h1>
        <Link className="button secondary" to="/events">
          Browse events
        </Link>
      </div>
      {notice && <Notice dismiss={() => setNotice('')}>{notice}</Notice>}
      {resource.loading && <Loading label="Loading your bookings…" />}
      {resource.error && (
        <>
          <Notice error>{resource.error}</Notice>
          <button className="button secondary" onClick={resource.reload}>
            Try again
          </button>
        </>
      )}
      {resource.data?.length === 0 && (
        <Empty icon={<Ticket size={28} />} title="No bookings yet">
          <Link className="button primary" to="/events">
            Find an event
          </Link>
        </Empty>
      )}
      <div className="booking-list">
        {resource.data?.map((booking) => {
          const { event } = booking;
          const active = booking.status === 'CONFIRMED';
          const eligible = active && new Date(event.startsAt).getTime() > now;
          return (
            <article className="booking-row" key={booking.id}>
              <div className="booking-icon">
                <Ticket size={25} />
              </div>
              <div className="booking-info">
                <span
                  className={`status ${active ? 'confirmed' : 'cancelled'}`}
                >
                  {active ? 'Confirmed' : 'Cancelled'}
                </span>
                <h2>{event.name}</h2>
                <p className="detail">
                  <CalendarDays size={16} />
                  <time dateTime={event.startsAt}>
                    {eventDate.format(new Date(event.startsAt))}
                  </time>
                </p>
                <p className="detail">
                  <MapPin size={16} />
                  {event.venue} · {event.category}
                </p>
                <p className="small muted">
                  Booked {eventDate.format(new Date(booking.bookedAt))}
                </p>
              </div>
              <div className="booking-actions">
                <strong className="event-price">
                  {price(booking.totalPrice)}
                </strong>
                <span className="small muted">
                  {booking.tickets}{' '}
                  {booking.tickets === 1 ? 'ticket' : 'tickets'}
                </span>
                {eligible && (
                  <button
                    className="button secondary"
                    onClick={() => setSelected(booking)}
                  >
                    Cancel booking
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </div>
      {selected && (
        <CancelModal
          booking={selected}
          onClose={() => setSelected(undefined)}
          onDone={() => {
            setSelected(undefined);
            setNotice('Booking cancelled. Your seats have been released.');
            resource.reload();
          }}
        />
      )}
    </section>
  );
}
