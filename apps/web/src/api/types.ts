export type User = {
  id: string;
  name: string;
  email: string;
  role: 'USER' | 'ADMIN';
};
export type Session = { user: User; token: string };

export type EventDetails = {
  id: string;
  code: string;
  name: string;
  venue: string;
  category: string;
  startsAt: string;
};

export type Event = EventDetails & {
  ticketPrice: string;
  availableSeats: number;
};
export type EventInput = Omit<Event, 'id' | 'availableSeats'>;
export type Booking = {
  id: string;
  eventId: string;
  tickets: number;
  totalPrice: string;
  bookedAt: string;
  status: 'CONFIRMED' | 'CANCELLED';
};
export type BookingHistory = Booking & { event: EventDetails };
export type Filters = {
  name: string;
  venue: string;
  category: string;
  startDate: string;
  endDate: string;
  minPrice: string;
  maxPrice: string;
};
export type EventQuery = Partial<Filters> & { page: number; pageSize: number };
export type EventPage = {
  events: Event[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
};
