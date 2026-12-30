import type { ApiErrorBody, ErrorCode } from '@ai-brdr/shared';
import type { ErrorRequestHandler, RequestHandler } from 'express';
import { ZodError } from 'zod';
import { AppError, type ValidationDetail } from '../utils/app-error.js';
import type { Logger } from '../utils/logger.js';

export const notFoundHandler: RequestHandler = (req, res) => {
  const body: ApiErrorBody = {
    error: {
      code: 'NOT_FOUND',
      message: `Route not found: ${req.method} ${req.path}`,
      requestId: req.requestId,
    },
  };
  res.status(404).json(body);
};

export function errorHandler(logger: Logger): ErrorRequestHandler {
  return (err, req, res, _next) => {
    const requestId = req.requestId ?? 'unknown';
    let statusCode = 500;
    let code: ErrorCode = 'INTERNAL_ERROR';
    let message = 'Internal server error';
    let details: readonly ValidationDetail[] | undefined;

    if (err instanceof ZodError) {
      statusCode = 400;
      code = 'VALIDATION_ERROR';
      message = 'Request validation failed';
      details = err.issues.map((issue) => ({
        path: issue.path.join('.') || '(root)',
        message: issue.message,
      }));
    } else if (err instanceof AppError) {
      statusCode = err.statusCode;
      code = err.code;
      message = err.message;
      details = err.details;
    } else if (err instanceof SyntaxError && 'body' in err) {
      statusCode = 400;
      code = 'BAD_REQUEST';
      message = 'Malformed JSON body';
    }

    if (statusCode >= 500) {
      logger.error('unhandled request error', {
        requestId,
        method: req.method,
        path: req.path,
        errorName: err instanceof Error ? err.name : 'UnknownError',
      });
    } else {
      logger.warn('request rejected', {
        requestId,
        method: req.method,
        path: req.path,
        code,
      });
    }

    const body: ApiErrorBody = {
      error: {
        code,
        message,
        requestId,
        ...(details ? { details: [...details] } : {}),
      },
    };
    res.status(statusCode).json(body);
  };
}
