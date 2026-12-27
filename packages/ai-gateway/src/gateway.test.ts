import { describe, expect, it } from 'vitest';
import { Gateway, ProviderError, type Provider } from './gateway';

const ok = (name: string, text = 'hi'): Provider => ({
  name,
  complete: async () => ({ text, usage: { inputTokens: 10, outputTokens: 5 } }),
});
const failing = (name: string, error: ProviderError): Provider => ({
  name,
  complete: async () => {
    throw error;
  },
});
const request = { prompt: 'hello' };
const noWait = { sleep: async () => undefined };

describe('Gateway', () => {
  it('uses the first provider and records usage', async () => {
    const g = new Gateway([ok('a')], noWait);
    const r = await g.complete(request);
    expect(r).toMatchObject({ text: 'hi', provider: 'a' });
    expect(g.usage()).toEqual({ a: { calls: 1, inputTokens: 10, outputTokens: 5, failures: 0 } });
  });

  it('retries a retryable failure on the same provider', async () => {
    let calls = 0;
    const flaky: Provider = {
      name: 'flaky',
      complete: async () => {
        if (++calls < 3) throw new ProviderError('busy', { retryable: true });
        return { text: 'ok', usage: { inputTokens: 1, outputTokens: 1 } };
      },
    };
    const g = new Gateway([flaky], { ...noWait, retries: 2 });
    expect((await g.complete(request)).text).toBe('ok');
    expect(calls).toBe(3);
  });

  it('falls back to the next provider when one keeps failing', async () => {
    const g = new Gateway(
      [failing('a', new ProviderError('down', { retryable: true })), ok('b', 'from b')],
      { ...noWait, retries: 1 },
    );
    const r = await g.complete(request);
    expect(r.provider).toBe('b');
    expect(g.usage()['a']!.failures).toBe(2);
  });

  it('does not retry or fall back on a non-retryable error such as bad credentials', async () => {
    const g = new Gateway([failing('a', new ProviderError('bad key')), ok('b')], noWait);
    await expect(g.complete(request)).rejects.toThrow('bad key');
    expect(g.usage()['b']).toBeUndefined();
  });

  it('fails clearly when every provider is down', async () => {
    const g = new Gateway([failing('a', new ProviderError('x', { retryable: true }))], {
      ...noWait,
      retries: 0,
    });
    await expect(g.complete(request)).rejects.toThrow(/all providers failed/i);
  });

  it('redacts secrets from the prompt before sending', async () => {
    let seen = '';
    const spy: Provider = {
      name: 's',
      complete: async (req) => {
        seen = req.prompt;
        return { text: '', usage: { inputTokens: 0, outputTokens: 0 } };
      },
    };
    await new Gateway([spy], noWait).complete({ prompt: 'use API_KEY=supersecretvalue123 now' });
    expect(seen).not.toContain('supersecretvalue123');
  });

  it('stops when aborted', async () => {
    const c = new AbortController();
    c.abort();
    await expect(
      new Gateway([ok('a')], noWait).complete({ prompt: 'x', signal: c.signal }),
    ).rejects.toThrow(/abort/i);
  });
});
