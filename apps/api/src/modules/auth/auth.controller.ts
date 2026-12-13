import type { RequestHandler } from 'express';
import { parseInput } from '../../http/parse-input.js';
import { loginSchema, registerSchema } from './auth.schemas.js';
import type { createAuthService } from './auth.service.js';

export function createAuthController(
  service: ReturnType<typeof createAuthService>,
) {
  const register: RequestHandler = async (request, response) => {
    const user = await service.register(
      parseInput(registerSchema, request.body),
    );
    response.status(201).json({ user });
  };

  const login: RequestHandler = async (request, response) => {
    const result = await service.login(parseInput(loginSchema, request.body));
    response.set('Cache-Control', 'no-store').status(200).json(result);
  };

  return { register, login };
}
