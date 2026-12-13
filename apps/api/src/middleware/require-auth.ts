import type { RequestHandler } from 'express';
import {
  verifyAccessToken,
  type AuthenticatedUser,
} from '../modules/auth/auth.tokens.js';

declare module 'express-serve-static-core' {
  interface Request {
    auth?: AuthenticatedUser;
  }
}

export function requireAuth(jwtSecret: string): RequestHandler {
  return (request, response, next) => {
    const token = request
      .get('Authorization')
      ?.match(/^Bearer ([^\s]+)$/i)?.[1];

    const identity = token ? verifyAccessToken(token, jwtSecret) : null;

    if (!identity) {
      response
        .set('WWW-Authenticate', 'Bearer')
        .status(401)
        .json({
          error: {
            code: 'UNAUTHENTICATED',
            message: 'A valid bearer token is required.',
          },
        });
      return;
    }

    request.auth = identity;
    next();
  };
}
