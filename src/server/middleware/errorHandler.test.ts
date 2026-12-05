import { AxiosError, AxiosHeaders } from 'axios';
import type { Request, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';
import { errorHandler, upstreamMessage } from './errorHandler';

function axiosError(status: number, data: unknown): AxiosError {
  const config = { headers: new AxiosHeaders(), method: 'get', url: 'https://example.test/api' };
  return new AxiosError(`Request failed with status code ${status}`, 'ERR_BAD_REQUEST', config, null, {
    status, statusText: '', data, headers: {}, config,
  });
}

function run(err: unknown): { status: number; body: unknown } {
  const out = { status: 0, body: undefined as unknown };
  const res = {
    status(code: number) { out.status = code; return this; },
    json(body: unknown) { out.body = body; return this; },
  } as unknown as Response;
  vi.spyOn(console, 'error').mockImplementation(() => {});
  errorHandler(err, {} as Request, res, () => {});
  return out;
}

describe('upstreamMessage', () => {
  it('reads each service error shape', () => {
    expect(upstreamMessage(axiosError(404, { message: 'User not found', error: 6 }))).toBe('User not found');
    expect(upstreamMessage(axiosError(403, { error: { status: 403, message: 'Insufficient client scope' } })))
      .toBe('Insufficient client scope');
    expect(upstreamMessage(axiosError(400, { error: 'invalid_grant', error_description: 'Refresh token revoked' })))
      .toBe('Refresh token revoked');
  });

  it("falls back to axios's message when the body says nothing", () => {
    expect(upstreamMessage(axiosError(500, '<html></html>'))).toBe('Request failed with status code 500');
  });
});

describe('errorHandler', () => {
  // An upstream 404 passed through would look like a missing route of ours.
  it('reports a failed upstream call as a bad gateway', () => {
    expect(run(axiosError(404, { message: 'User not found', error: 6 }))).toEqual({
      status: 502,
      body: { error: 'User not found' },
    });
  });

  it('keeps the status Express marks on client errors', () => {
    const err = Object.assign(new Error('Unexpected token'), { status: 400 });
    expect(run(err)).toEqual({ status: 400, body: { error: 'Unexpected token' } });
  });

  it('treats anything else as an internal error', () => {
    expect(run(new Error('boom'))).toEqual({ status: 500, body: { error: 'boom' } });
  });
});
