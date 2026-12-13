import type { RequestHandler } from 'express';
import { ApiError } from '../http/api-error.js';

// Mount after requireAuth.
export const requireAdmin: RequestHandler = (request, _response, next) => {
  if (request.auth?.role !== 'ADMIN') {
    throw new ApiError(403, 'FORBIDDEN', 'Administrator access is required.');
  }

  next();
};
