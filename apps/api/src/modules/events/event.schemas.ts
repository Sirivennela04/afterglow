import { z } from 'zod';
import { Prisma } from '../../generated/prisma/client.js';

export const maxDatabaseInteger = 2_147_483_647;
export const addSeatsSchema = z.strictObject({
  seats: z.number().int().min(1).max(maxDatabaseInteger),
});
const positiveIntegerText = (max: number) =>
  z
    .string()
    .regex(/^\d+$/, 'Enter a positive whole number.')
    .transform(Number)
    .pipe(z.number().int().min(1).max(max));

const dateTime = z.iso
  .datetime({ offset: true })
  .transform((value) => new Date(value));
const price = z
  .union([z.number(), z.string()])
  .transform(String)
  .pipe(
    z
      .string()
      .regex(
        /^\d{1,10}(?:\.\d{1,2})?$/,
        'Enter a nonnegative price with up to 10 whole digits and two decimal places.',
      ),
  )
  .transform((value) => new Prisma.Decimal(value));

export const eventIdSchema = z.object({ id: z.uuid() });

export const createEventSchema = z.strictObject({
  code: z.string().trim().min(1).max(100).toUpperCase(),
  name: z.string().trim().min(1).max(200),
  venue: z.string().trim().min(1).max(200),
  category: z.string().trim().min(1).max(100),
  startsAt: dateTime,
  ticketPrice: price,
  availableSeats: z.number().int().min(0).max(maxDatabaseInteger),
});

export const updateEventSchema = createEventSchema
  .omit({ availableSeats: true })
  .partial()
  .refine(
    (value) => Object.keys(value).length > 0,
    'Provide at least one event field to update.',
  );

const pagination = {
  page: positiveIntegerText(maxDatabaseInteger).default(1),
  pageSize: positiveIntegerText(100).default(20),
};

function offsetFits({ page, pageSize }: { page: number; pageSize: number }) {
  return (page - 1) * pageSize <= maxDatabaseInteger;
}

const offsetError = { path: ['page'], message: 'Page offset is too large.' };
export const listEventsSchema = z
  .strictObject(pagination)
  .refine(offsetFits, offsetError);

export const searchEventsSchema = z
  .strictObject({
    ...pagination,
    name: createEventSchema.shape.name.optional(),
    venue: createEventSchema.shape.venue.optional(),
    category: createEventSchema.shape.category.optional(),
    startDate: dateTime.optional(),
    endDate: dateTime.optional(),
    minPrice: price.optional(),
    maxPrice: price.optional(),
  })
  .refine(offsetFits, offsetError)
  .refine(
    ({ startDate, endDate }) => !startDate || !endDate || startDate <= endDate,
    {
      path: ['endDate'],
      message: 'End date must be on or after the start date.',
    },
  )
  .refine(
    ({ minPrice, maxPrice }) =>
      !minPrice || !maxPrice || minPrice.lte(maxPrice),
    {
      path: ['maxPrice'],
      message: 'Maximum price must be at least the minimum price.',
    },
  );

export type CreateEventInput = z.infer<typeof createEventSchema>;
export type UpdateEventInput = z.infer<typeof updateEventSchema>;
export type EventSearchInput = z.infer<typeof searchEventsSchema>;
