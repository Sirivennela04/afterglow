import type { ZodType } from 'zod';
import { ApiError } from './api-error.js';

export function parseInput<T>(schema: ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (result.success) return result.data;

  const message = result.error.issues
    .map((issue) =>
      issue.path.length
        ? `${issue.path.join('.')}: ${issue.message}`
        : issue.message,
    )
    .join(' ');
  throw new ApiError(400, 'VALIDATION_ERROR', message);
}
