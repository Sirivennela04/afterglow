import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import * as requests from '../api/requests';
import { setSession } from '../api/session';
import type { BookingHistory, Event, Session } from '../api/types';

vi.mock('../api/requests');

const user = {
  id: 'member',
  name: 'Journey Tester',
  email: 'member@example.invalid',
  role: 'USER',
} satisfies Session['user'];
const session = (role: Session['user']['role'] = 'USER'): Session => ({
  user: { ...user, role },
  token: `test.${btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 900 }))}.test`,
});
const event: Event = {
  id: 'event',
  code: 'LIVE',
  name: 'Midnight Sessions',
  category: 'Live Music',
  venue: 'Harbor Hall',
  startsAt: new Date(Date.now() + 86_400_000).toISOString(),
  ticketPrice: '12.35',
  availableSeats: 5,
};
const booking: BookingHistory = {
  id: 'booking',
  eventId: event.id,
  event,
  tickets: 2,
  bookedAt: new Date().toISOString(),
  status: 'CONFIRMED',
  totalPrice: '24.70',
};
const eventPage = (availableSeats = 5) => ({
  events: [{ ...event, availableSeats }],
  pagination: { page: 1, pageSize: 12, total: 1, totalPages: 1 },
});

function open(path: string, signedIn?: Session) {
  window.history.replaceState(null, '', path);
  setSession(signedIn ?? null);
  return { ...render(<App />), interaction: userEvent.setup() };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(requests.getEvents).mockResolvedValue(eventPage());
  vi.mocked(requests.getBookings).mockResolvedValue([]);
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: {
      configurable: true,
      value(this: HTMLDialogElement) {
        this.setAttribute('open', '');
      },
    },
    close: {
      configurable: true,
      value(this: HTMLDialogElement) {
        this.removeAttribute('open');
      },
    },
  });
});

afterEach(() => {
  cleanup();
  setSession(null);
});

describe('Afterglow frontend', () => {
  it('redirects signed-out visitors to login and returns them to the requested page', async () => {
    vi.mocked(requests.login).mockResolvedValue(session());
    const { interaction } = open('/bookings');
    await screen.findByRole('heading', { name: 'Sign in' });
    await interaction.type(screen.getByLabelText('Email'), user.email);
    await interaction.type(
      screen.getByLabelText('Password'),
      'fixture-password',
    );
    await interaction.click(screen.getByRole('button', { name: 'Sign in' }));
    await screen.findByRole('heading', { name: 'My bookings' });
    expect(requests.login).toHaveBeenCalledWith({
      email: user.email,
      password: 'fixture-password',
    });
    expect(
      JSON.parse(localStorage.getItem('afterglow.session') ?? 'null').user
        .email,
    ).toBe(user.email);
  });

  it('opens the admin dashboard after admin login', async () => {
    vi.mocked(requests.login).mockResolvedValue(session('ADMIN'));
    const { interaction } = open('/login');
    await interaction.type(screen.getByLabelText('Email'), user.email);
    await interaction.type(
      screen.getByLabelText('Password'),
      'fixture-password',
    );
    await interaction.click(screen.getByRole('button', { name: 'Sign in' }));
    await screen.findByRole('heading', { name: 'Manage events' });
  });

  it('keeps regular users out of the admin dashboard', () => {
    open('/admin', session());
    expect(
      screen.getByRole('heading', { name: 'Admin access required' }),
    ).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Admin' })).toBeNull();
    expect(requests.getEvents).not.toHaveBeenCalled();
  });

  it('submits the search filters to the API', async () => {
    const { interaction } = open('/events', session());
    await screen.findByRole('heading', { name: event.name });
    await interaction.type(screen.getByLabelText('Event name'), 'Midnight');
    await interaction.type(screen.getByLabelText('Venue'), 'Harbor');
    await interaction.type(screen.getByLabelText('Category'), 'Live Music');
    await interaction.click(screen.getByRole('button', { name: 'Search' }));
    await waitFor(() =>
      expect(requests.getEvents).toHaveBeenLastCalledWith(
        {
          page: 1,
          pageSize: 12,
          name: 'Midnight',
          venue: 'Harbor',
          category: 'Live Music',
        },
        expect.any(AbortSignal),
      ),
    );
  });

  it('validates the booking quantity, displays the total, and reloads inventory', async () => {
    vi.mocked(requests.bookEvent).mockResolvedValue(booking);
    const { interaction } = open('/events', session());
    await interaction.click(
      await screen.findByRole('button', { name: `Book ${event.name}` }),
    );
    const modal = within(screen.getByRole('dialog'));
    const quantity = modal.getByLabelText('Ticket quantity');
    const submit = modal.getByRole<HTMLButtonElement>('button', {
      name: 'Confirm booking',
    });
    await interaction.clear(quantity);
    await interaction.type(quantity, '6');
    expect(submit.disabled).toBe(true);
    await interaction.clear(quantity);
    await interaction.type(quantity, '2');
    const total = new Intl.NumberFormat(undefined, {
      minimumFractionDigits: 2,
    }).format(24.7);
    expect(modal.getByText(total)).toBeTruthy();
    vi.mocked(requests.getEvents).mockResolvedValue(eventPage(3));
    await interaction.click(submit);
    await screen.findByText('3 seats available');
    expect(requests.bookEvent).toHaveBeenCalledWith(event.id, 2);
  });

  it('disables booking when an event is sold out', async () => {
    vi.mocked(requests.getEvents).mockResolvedValue(eventPage(0));
    open('/events', session());
    const button = await screen.findByRole<HTMLButtonElement>('button', {
      name: 'Sold out',
    });
    expect(button.disabled).toBe(true);
  });

  it('requires confirmation before cancelling and then updates the history', async () => {
    const cancelled = { ...booking, status: 'CANCELLED' } as const;
    vi.mocked(requests.getBookings).mockResolvedValue([booking]);
    vi.mocked(requests.cancelBooking).mockResolvedValue(cancelled);
    const { interaction } = open('/bookings', session());
    await interaction.click(
      await screen.findByRole('button', { name: 'Cancel booking' }),
    );
    await interaction.click(
      within(screen.getByRole('dialog')).getByRole('button', {
        name: 'Keep booking',
      }),
    );
    expect(requests.cancelBooking).not.toHaveBeenCalled();
    await interaction.click(
      screen.getByRole('button', { name: 'Cancel booking' }),
    );
    vi.mocked(requests.getBookings).mockResolvedValue([cancelled]);
    await interaction.click(
      within(screen.getByRole('dialog')).getByRole('button', {
        name: 'Confirm cancellation',
      }),
    );
    await screen.findByText('Cancelled', { exact: true });
    expect(requests.cancelBooking).toHaveBeenCalledWith(booking.id);
    expect(screen.queryByRole('button', { name: 'Cancel booking' })).toBeNull();
  });
});
