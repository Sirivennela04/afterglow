import { api } from './client';
import type {
  Booking,
  BookingHistory,
  Event,
  EventInput,
  EventPage,
  EventQuery,
  Session,
} from './types';

export async function register(input: {
  name: string;
  email: string;
  password: string;
}) {
  await api.post('/auth/register', input);
}
export async function login(input: { email: string; password: string }) {
  return (await api.post<Session>('/auth/login', input)).data;
}
export async function getEvents(params: EventQuery, signal: AbortSignal) {
  const { page, pageSize, ...filters } = params;
  const search = Object.values(filters).some(Boolean);
  return (
    await api.get<EventPage>(search ? '/events/search' : '/events', {
      params: { page, pageSize, ...filters },
      signal,
    })
  ).data;
}
export async function bookEvent(id: string, tickets: number) {
  return (
    await api.post<{ booking: Booking }>(`/events/${id}/book`, { tickets })
  ).data.booking;
}
export async function getBookings(signal: AbortSignal) {
  return (
    await api.get<{ bookings: BookingHistory[] }>('/bookings/me', { signal })
  ).data.bookings;
}
export async function cancelBooking(id: string) {
  return (await api.post<{ booking: Booking }>(`/bookings/${id}/cancel`)).data
    .booking;
}
export async function createEvent(
  input: EventInput & { availableSeats: number },
) {
  return (await api.post<{ event: Event }>('/events', input)).data.event;
}
export async function editEvent(id: string, input: EventInput) {
  return (await api.put<{ event: Event }>(`/events/${id}`, input)).data.event;
}
export async function deleteEvent(id: string) {
  await api.delete(`/events/${id}`);
}
export async function addSeats(id: string, seats: number) {
  return (
    await api.post<{ event: Event }>(`/events/${id}/add-seats`, { seats })
  ).data.event;
}
