import { describe, expect, it } from 'vitest';
import { sendRequest } from './http-client';

const fakeFetch = (status = 200, body = 'ok', headers: Record<string, string> = {}) =>
  (async () => new Response(body, { status, headers })) as typeof fetch;

describe('sendRequest', () => {
  it('returns status, headers, body and timing', async () => {
    const r = await sendRequest(
      { method: 'GET', url: 'https://example.com/a' },
      { fetch: fakeFetch(201, 'hello', { 'x-a': 'b' }) },
    );
    expect(r).toMatchObject({ status: 201, body: 'hello', truncated: false });
    expect(r.headers['x-a']).toBe('b');
    expect(r.durationMs).toBeGreaterThanOrEqual(0);
  });
  it.each(['file:///etc/passwd', 'ftp://x', 'javascript:1', 'not a url'])(
    'refuses %s',
    async (url) => {
      await expect(sendRequest({ method: 'GET', url }, { fetch: fakeFetch() })).rejects.toThrow(
        /http/i,
      );
    },
  );
  it('truncates huge bodies', async () => {
    const r = await sendRequest(
      { method: 'GET', url: 'http://localhost:1/' },
      { fetch: fakeFetch(200, 'x'.repeat(2000)), maxBytes: 100 },
    );
    expect(r.body).toHaveLength(100);
    expect(r.truncated).toBe(true);
  });
  it('does not send a body with GET', async () => {
    let init: RequestInit | undefined;
    await sendRequest(
      { method: 'GET', url: 'http://localhost:1/', body: 'x' },
      {
        fetch: (async (_u: string, i: RequestInit) => (
          (init = i),
          new Response('')
        )) as unknown as typeof fetch,
      },
    );
    expect(init!.body).toBeUndefined();
  });
  it('redacts secrets echoed in the response', async () => {
    const r = await sendRequest(
      { method: 'GET', url: 'http://localhost:1/' },
      { fetch: fakeFetch(200, 'API_KEY=supersecretvalue123') },
    );
    expect(r.body).not.toContain('supersecretvalue123');
  });
  it('turns a network failure into a readable error', async () => {
    const failing = (async () => {
      throw new TypeError('fetch failed');
    }) as typeof fetch;
    await expect(
      sendRequest({ method: 'GET', url: 'http://localhost:1/' }, { fetch: failing }),
    ).rejects.toThrow(/could not reach/i);
  });
});
