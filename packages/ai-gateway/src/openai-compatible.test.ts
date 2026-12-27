import { describe, expect, it } from 'vitest';
import { ProviderError } from './gateway';
import { openAiCompatible } from './openai-compatible';

const reply = (status: number, body: unknown) =>
  (async () => new Response(JSON.stringify(body), { status })) as typeof fetch;

describe('openAiCompatible', () => {
  it('sends the key as a bearer header and maps the reply', async () => {
    let init: RequestInit | undefined;
    let url = '';
    const p = openAiCompatible({
      name: 'x',
      baseUrl: 'https://api.example.com/v1/',
      model: 'm',
      apiKey: () => 'sk-test-key',
      fetch: (async (u: string, i: RequestInit) => {
        url = u;
        init = i;
        return new Response(
          JSON.stringify({
            choices: [{ message: { content: 'hello' } }],
            usage: { prompt_tokens: 3, completion_tokens: 2 },
          }),
        );
      }) as unknown as typeof fetch,
    });
    const r = await p.complete({ prompt: 'hi', system: 'be brief' });
    expect(url).toBe('https://api.example.com/v1/chat/completions');
    expect((init!.headers as Record<string, string>)['authorization']).toBe('Bearer sk-test-key');
    expect(JSON.parse(init!.body as string).messages).toEqual([
      { role: 'system', content: 'be brief' },
      { role: 'user', content: 'hi' },
    ]);
    expect(r).toEqual({ text: 'hello', usage: { inputTokens: 3, outputTokens: 2 } });
  });

  it.each([429, 500, 503])('treats %i as retryable', async (status) => {
    const p = openAiCompatible({
      name: 'x',
      baseUrl: 'https://h',
      model: 'm',
      apiKey: () => 'k',
      fetch: reply(status, {}),
    });
    await expect(p.complete({ prompt: 'x' })).rejects.toMatchObject({ retryable: true });
  });

  it('treats a rejected key as not retryable and never echoes the key', async () => {
    const p = openAiCompatible({
      name: 'x',
      baseUrl: 'https://h',
      model: 'm',
      apiKey: () => 'sk-test-key',
      fetch: reply(401, { error: 'no' }),
    });
    const error = await p.complete({ prompt: 'x' }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ProviderError);
    expect((error as ProviderError).retryable).toBe(false);
    expect((error as Error).message).not.toContain('sk-test-key');
  });

  it('fails clearly when no key is available', async () => {
    const p = openAiCompatible({
      name: 'x',
      baseUrl: 'https://h',
      model: 'm',
      apiKey: () => undefined,
      fetch: reply(200, {}),
    });
    await expect(p.complete({ prompt: 'x' })).rejects.toThrow(/no api key/i);
  });
});
