/**
 * Public API contracts shared by the web, desktop, and server workspaces.
 * These schemas describe transport shapes only; they contain no secrets.
 */
import { z } from 'zod';

export const HealthResponseSchema = z.object({
  status: z.literal('ok'),
  service: z.literal('ai-brdr-server'),
  version: z.string(),
  uptimeSeconds: z.number().nonnegative(),
  timestamp: z.string(),
});
export type HealthResponse = z.infer<typeof HealthResponseSchema>;

export const ReadinessResponseSchema = z.discriminatedUnion('status', [
  z.object({
    status: z.literal('ready'),
    database: z.literal('ok'),
  }),
  z.object({
    status: z.literal('degraded'),
    database: z.literal('error'),
  }),
]);
export type ReadinessResponse = z.infer<typeof ReadinessResponseSchema>;

export const ErrorCodeSchema = z.enum([
  'BAD_REQUEST',
  'VALIDATION_ERROR',
  'NOT_FOUND',
  'SERVICE_UNAVAILABLE',
  'BROWSER_VOICE_ACTIVE',
  'INTERNAL_ERROR',
]);
export type ErrorCode = z.infer<typeof ErrorCodeSchema>;

export const ApiErrorBodySchema = z.object({
  error: z.object({
    code: ErrorCodeSchema,
    message: z.string(),
    requestId: z.string(),
    details: z
      .array(
        z.object({
          path: z.string(),
          message: z.string(),
        }),
      )
      .optional(),
  }),
});
export type ApiErrorBody = z.infer<typeof ApiErrorBodySchema>;
