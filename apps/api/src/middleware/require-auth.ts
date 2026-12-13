import type { RequestHandler } from 'express';
import jwt from 'jsonwebtoken';
import type { Role } from '../generated/prisma/enums.js';

declare module 'express-serve-static-core' {
  interface Request {
    auth?: { userId: string; role: Role };
  }
}

export function requireAuth(jwtSecret: string): RequestHandler {
  return (request, response, next) => {
    const token = request
      .get('Authorization')
      ?.match(/^Bearer ([^\s]+)$/i)?.[1];

    if (token) {
      try {
        const claims = jwt.verify(token, jwtSecret, { algorithms: ['HS256'] });
        if (
          typeof claims !== 'string' &&
          typeof claims.sub === 'string' &&
          claims.sub.length > 0 &&
          typeof claims.exp === 'number' &&
          (claims.role === 'USER' || claims.role === 'ADMIN')
        ) {
          request.auth = { userId: claims.sub, role: claims.role };
        }
      } catch {
        // Malformed, invalid, and expired tokens share the same response.
      }
    }

    if (!request.auth) {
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

    next();
  };
}
