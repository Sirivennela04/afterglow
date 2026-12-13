import type { RequestHandler } from 'express';
import type { ZodType } from 'zod';
import { ApiError } from '../../http/api-error.js';
import { loginSchema, registerSchema } from './auth.schemas.js';
import type { createAuthService } from './auth.service.js';

function parseBody<T>(schema: ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body);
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

export function createAuthController(
  service: ReturnType<typeof createAuthService>,
) {
  const register: RequestHandler = async (request, response) => {
    const user = await service.register(
      parseBody(registerSchema, request.body),
    );
    response.status(201).json({ user });
  };

  const login: RequestHandler = async (request, response) => {
    const result = await service.login(parseBody(loginSchema, request.body));
    response.set('Cache-Control', 'no-store').status(200).json(result);
  };

  return { register, login };
}
