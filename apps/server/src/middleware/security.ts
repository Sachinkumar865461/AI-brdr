import cors from 'cors';
import express, { type RequestHandler } from 'express';
import helmet from 'helmet';
import type { AppEnv } from '../config/env.js';
import { AppError } from '../utils/app-error.js';

export function securityMiddleware(env: AppEnv): RequestHandler[] {
  const corsMiddleware = cors({
    origin: (origin, callback) => {
      if (!origin || env.CORS_ORIGINS.includes(origin)) {
        callback(null, true);
        return;
      }
      callback(new AppError(403, 'BAD_REQUEST', 'Origin not allowed'));
    },
    credentials: false,
  });

  return [
    helmet(),
    corsMiddleware as RequestHandler,
    express.json({ limit: '1mb' }),
  ];
}
