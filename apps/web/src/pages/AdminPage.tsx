import { CalendarDays, CalendarPlus, Plus, Pencil, Trash2 } from 'lucide-react';
import { useCallback, useState } from 'react';
import {
  addSeats,
  createEvent,
  deleteEvent,
  editEvent,
  getEvents,
} from '../api/requests';
import type { Event } from '../api/types';
import { eventDate, localDateTime, price } from '../shared/format';
import { Pagination } from '../shared/Pagination';
import { Empty, Field, Loading, Modal, Notice, useAction } from '../shared/ui';
import { useResource } from '../shared/use-resource';

type Editor =
  { kind: 'create' } | { kind: 'edit' | 'delete' | 'seats'; event: Event };

function AdminDialog({
  editor,
  onClose,
  onDone,
}: {
  editor: Editor;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const { busy, error, run } = useAction();
  const title = {
    create: 'Create event',
    edit: 'Edit event',
    delete: 'Delete event?',
    seats: 'Add seats',
  }[editor.kind];
  const event = 'event' in editor ? editor.event : undefined;

  return (
    <Modal title={title} onClose={onClose} busy={busy}>
      {error && <Notice error>{error}</Notice>}
      <form
        className="form-stack"
        onSubmit={(submission) => {
          submission.preventDefault();
          const form = new FormData(submission.currentTarget);
          const value = (field: string) => String(form.get(field) ?? '').trim();
          void run(async () => {
            if (editor.kind === 'delete') {
              await deleteEvent(editor.event.id);
              onDone('Event deleted.');
            } else if (editor.kind === 'seats') {
              await addSeats(editor.event.id, Number(value('seats')));
              onDone('Seats added successfully.');
            } else {
              const startsAt = value('startsAt');
              const input = {
                code: value('code'),
                name: value('name'),
                venue: value('venue'),
                category: value('category'),
                ticketPrice: value('ticketPrice'),
                startsAt:
                  event && localDateTime(event.startsAt) === startsAt
                    ? event.startsAt
                    : new Date(startsAt).toISOString(),
              };
              if (editor.kind === 'create') {
                await createEvent({
                  ...input,
                  availableSeats: Number(value('availableSeats')),
                });
                onDone('Event created.');
              } else {
                await editEvent(editor.event.id, input);
                onDone('Event updated.');
              }
            }
          });
        }}
      >
        {editor.kind === 'delete' ? (
          <p className="muted">
            Remove <strong>{editor.event.name}</strong> from the event listing?
            Existing booking records will still be available.
          </p>
        ) : editor.kind === 'seats' ? (
          <>
            <p className="muted">
              {editor.event.name} currently has {editor.event.availableSeats}{' '}
              seats available.
            </p>
            <Field label="Seats to add">
              <input name="seats" type="number" min={1} step={1} required />
            </Field>
          </>
        ) : (
          <div className="editor-fields">
            <Field label="Event name">
              <input
                name="name"
                defaultValue={event?.name}
                maxLength={200}
                required
              />
            </Field>
            <Field label="Event code">
              <input
                name="code"
                defaultValue={event?.code}
                maxLength={100}
                required
              />
            </Field>
            <Field label="Venue">
              <input
                name="venue"
                defaultValue={event?.venue}
                maxLength={200}
                required
              />
            </Field>
            <Field label="Category">
              <input
                name="category"
                defaultValue={event?.category}
                maxLength={100}
                required
              />
            </Field>
            <Field label="Start date and time">
              <input
                name="startsAt"
                type="datetime-local"
                defaultValue={event ? localDateTime(event.startsAt) : undefined}
                required
              />
            </Field>
            <Field label="Ticket price">
              <input
                name="ticketPrice"
                type="number"
                step=".01"
                min={0}
                defaultValue={event?.ticketPrice}
                required
              />
            </Field>
            {editor.kind === 'create' && (
              <Field label="Available seats">
                <input
                  name="availableSeats"
                  type="number"
                  min={0}
                  step={1}
                  required
                />
              </Field>
            )}
          </div>
        )}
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
            className={`button ${editor.kind === 'delete' ? 'danger' : 'primary'}`}
            disabled={busy}
          >
            {busy
              ? 'Saving…'
              : editor.kind === 'delete'
                ? 'Confirm deletion'
                : editor.kind === 'edit'
                  ? 'Save changes'
                  : title}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function AdminPage() {
  const [page, setPage] = useState(1);
  const [editor, setEditor] = useState<Editor>();
  const [notice, setNotice] = useState('');
  const load = useCallback(
    (signal: AbortSignal) => getEvents({ page, pageSize: 12 }, signal),
    [page],
  );
  const resource = useResource(load);

  return (
    <section className="section page-section">
      <div className="page-heading">
        <div>
          <h1>Manage events</h1>
          <p className="muted">
            Create and manage events in the upcoming catalog.
          </p>
        </div>
        <button
          className="button primary"
          onClick={() => setEditor({ kind: 'create' })}
        >
          <Plus size={19} /> Create event
        </button>
      </div>
      {notice && <Notice dismiss={() => setNotice('')}>{notice}</Notice>}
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
            <div className="admin-list">
              {resource.data.events.map((event) => (
                <article className="admin-row" key={event.id}>
                  <div className="booking-icon">
                    <CalendarDays size={22} />
                  </div>
                  <div className="admin-info">
                    <h2>{event.name}</h2>
                    <p className="muted small">
                      {event.code} · {event.category} · {event.venue}
                    </p>
                    <p className="small">
                      {eventDate.format(new Date(event.startsAt))}
                    </p>
                  </div>
                  <div className="admin-inventory">
                    <strong>{event.availableSeats} seats</strong>
                    <span className="small muted">
                      {price(event.ticketPrice)} per ticket
                    </span>
                  </div>
                  <div className="admin-actions">
                    <button
                      className="button secondary"
                      onClick={() => setEditor({ kind: 'edit', event })}
                    >
                      <Pencil size={15} /> Edit
                    </button>
                    <button
                      className="button secondary"
                      onClick={() => setEditor({ kind: 'seats', event })}
                    >
                      <Plus size={16} /> Add seats
                    </button>
                    <button
                      className="icon-button delete-button"
                      onClick={() => setEditor({ kind: 'delete', event })}
                      aria-label={`Delete ${event.name}`}
                    >
                      <Trash2 size={18} />
                    </button>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <Empty icon={<CalendarPlus size={28} />} title="No upcoming events">
              <p>New events will appear here after you create them.</p>
            </Empty>
          )}
          <Pagination value={resource.data.pagination} onPage={setPage} />
        </>
      )}
      {editor && (
        <AdminDialog
          editor={editor}
          onClose={() => setEditor(undefined)}
          onDone={(message) => {
            setEditor(undefined);
            setNotice(message);
            if (
              page > 1 &&
              (editor.kind === 'create' ||
                (editor.kind === 'delete' &&
                  resource.data?.events.length === 1))
            )
              setPage(editor.kind === 'create' ? 1 : page - 1);
            else resource.reload();
          }}
        />
      )}
    </section>
  );
}
