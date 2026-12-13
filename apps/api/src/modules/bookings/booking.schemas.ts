import { z } from 'zod';

export const bookingIdSchema = z.object({ id: z.uuid() });

export const bookTicketsSchema = z.strictObject({
  tickets: z.number().int().min(1).max(2_147_483_647),
});
