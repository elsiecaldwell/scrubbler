import { isAxiosError } from 'axios';
import type { ErrorRequestHandler } from 'express';
import { isDbConnectionError, dbErrorMessage } from '../../shared/db';
import { loggable } from '../../shared/loggable';

/**
 * The message a failed Spotify or Last.fm call came back with, which says more
 * than axios's own "Request failed with status code N". Last.fm sends
 * `{ message }`; Spotify sends `{ error: { message } }`, or for its accounts
 * service `{ error, error_description }`.
 */
export function upstreamMessage(err: unknown): string {
  if (!isAxiosError(err)) return err instanceof Error ? err.message : 'Internal server error';
  const body = err.response?.data as
    | { message?: unknown; error?: unknown; error_description?: unknown }
    | undefined;
  const nested = (body?.error as { message?: unknown } | undefined)?.message;
  const candidates = [body?.message, nested, body?.error_description, body?.error];
  const detail = candidates.find((c): c is string => typeof c === 'string' && c.length > 0);
  return detail ?? err.message;
}

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (isDbConnectionError(err)) {
    console.error('[server] Database connection error:', dbErrorMessage(err));
    res.status(503).json({ error: 'Database unavailable' });
    return;
  }

  // A failed call to another service is our gateway failure, whatever status
  // it carried: passing its 404 through would read as a missing route here.
  if (isAxiosError(err)) {
    console.error('[server] Upstream request failed:', loggable(err));
    res.status(502).json({ error: upstreamMessage(err) });
    return;
  }

  // Express and its body parser mark client errors (bad JSON, oversized
  // bodies) with a status, so it is honoured for those.
  const status: number = (err as { status?: number }).status ?? 500;
  const message: string = err instanceof Error ? err.message : 'Internal server error';

  if (status >= 500) {
    console.error('[server] Unhandled error:', loggable(err));
  }

  res.status(status).json({ error: message });
};
