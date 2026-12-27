import { ProviderError, type Provider } from './gateway';

interface Options {
  name: string;
  baseUrl: string;
  model: string;
  /** Read at call time from the OS keystore or environment; never stored here. */
  apiKey(): string | undefined;
  fetch?: typeof fetch;
}

interface ChatReply {
  choices?: Array<{ message?: { content?: string } }>;
  usage?: { prompt_tokens?: number; completion_tokens?: number };
}

/** Any service that speaks the OpenAI chat-completions protocol. */
export function openAiCompatible(options: Options): Provider {
  const send = options.fetch ?? fetch;
  return {
    name: options.name,
    async complete({ prompt, system, signal }) {
      const key = options.apiKey();
      if (!key) throw new ProviderError(`No API key for ${options.name}`);
      const messages = [
        ...(system ? [{ role: 'system', content: system }] : []),
        { role: 'user', content: prompt },
      ];
      let res: Response;
      try {
        res = await send(`${options.baseUrl.replace(/\/+$/, '')}/chat/completions`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
          body: JSON.stringify({ model: options.model, messages }),
          signal,
        });
      } catch {
        throw new ProviderError(`${options.name} could not be reached`, { retryable: true });
      }
      if (!res.ok)
        throw new ProviderError(`${options.name} answered ${res.status}`, {
          retryable: res.status === 429 || res.status >= 500,
        });
      const body = (await res.json()) as ChatReply;
      return {
        text: body.choices?.[0]?.message?.content ?? '',
        usage: {
          inputTokens: body.usage?.prompt_tokens ?? 0,
          outputTokens: body.usage?.completion_tokens ?? 0,
        },
      };
    },
  };
}
