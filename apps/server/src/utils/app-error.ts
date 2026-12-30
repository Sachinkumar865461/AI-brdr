import type { ErrorCode } from '@ai-brdr/shared';

export interface ValidationDetail {
  path: string;
  message: string;
}

/** Expected application error with a safe client-facing message. */
export class AppError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: ErrorCode,
    message: string,
    public readonly details?: readonly ValidationDetail[],
  ) {
    super(message);
    this.name = 'AppError';
  }
}
