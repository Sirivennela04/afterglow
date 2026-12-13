import { z } from 'zod';

const email = z.string().trim().toLowerCase().max(254).pipe(z.email());
const password = z
  .string()
  .min(1)
  .refine(
    (value) => Buffer.byteLength(value, 'utf8') <= 72,
    'Password must be at most 72 bytes.',
  );

export const registerSchema = z.object({
  name: z.string().trim().min(1).max(100),
  email,
  password: password.min(8),
});

export const loginSchema = z.object({ email, password });

export type Registration = z.infer<typeof registerSchema>;
export type Login = z.infer<typeof loginSchema>;
