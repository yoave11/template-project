import { ErrorRequestHandler, NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { EtherscanError } from '@bismarck/ethereum';
import { HttpError } from '../errors/httpErrors';

/**
 * Central error translation (CLAUDE.md section 6).
 *
 * Upstream Etherscan failures become 502 rather than 500, because the fault is not ours and the
 * distinction tells a caller whether retrying is worthwhile.
 */
export const errorHandler: ErrorRequestHandler = (
  error: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
) => {
  if (error instanceof ZodError) {
    res.status(400).json({
      error: 'Validation failed',
      details: error.errors.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      })),
    });
    return;
  }

  if (error instanceof HttpError) {
    res.status(error.statusCode).json({ error: error.message });
    return;
  }

  if (error instanceof EtherscanError) {
    console.error('Etherscan request failed:', error.message);
    res.status(502).json({
      error: 'Upstream Etherscan request failed',
      details: error.apiMessage,
    });
    return;
  }

  console.error('Unhandled error:', error);
  res.status(500).json({ error: 'Internal server error' });
};
