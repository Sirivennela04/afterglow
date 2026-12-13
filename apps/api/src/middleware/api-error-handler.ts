import type { ErrorRequestHandler } from 'express';
import { ApiError } from '../http/api-error.js';

export const handleApiError: ErrorRequestHandler = (
  error,
  _request,
  response,
  next,
) => {
  if (response.headersSent) {
    next(error);
    return;
  }

  if (error instanceof ApiError) {
    response
      .status(error.status)
      .json({ error: { code: error.code, message: error.message } });
    return;
  }

  if (error?.type === 'entity.parse.failed') {
    response.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Request body must be valid JSON.',
      },
    });
    return;
  }

  if (error?.type === 'entity.too.large') {
    response.status(413).json({
      error: { code: 'BODY_TOO_LARGE', message: 'Request body is too large.' },
    });
    return;
  }

  response.status(500).json({
    error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred.' },
  });
};
