import { redactSecrets } from '@astro/shared';

export interface CompletionRequest {
  prompt: string;
  system?: string;
  signal?: AbortSignal;
}
export interface Usage {
  inputTokens: number;
  outputTokens: number;
}
export interface Provider {
  name: string;
  complete(request: CompletionRequest): Promise<{ text: string; usage: Usage }>;
}
export interface Completion {
  text: string;
  provider: string;
  usage: Usage;
}
export interface ProviderUsage extends Usage {
  calls: number;
  failures: number;
}

export class ProviderError extends Error {
  readonly retryable: boolean;
  constructor(message: string, options: { retryable?: boolean } = {}) {
    super(message);
    this.retryable = options.retryable ?? false;
  }
}

interface Options {
  retries?: number;
  sleep?(ms: number): Promise<void>;
}

/** Tries providers in order, retrying transient failures, and records what each one used. */
export class Gateway {
  private readonly stats: Record<string, ProviderUsage> = {};
  private readonly retries: number;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(
    private readonly providers: Provider[],
    options: Options = {},
  ) {
    this.retries = options.retries ?? 2;
    this.sleep = options.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  }

  usage(): Record<string, ProviderUsage> {
    return structuredClone(this.stats);
  }

  async complete(request: CompletionRequest): Promise<Completion> {
    const safe = {
      ...request,
      prompt: redactSecrets(request.prompt),
      system: request.system && redactSecrets(request.system),
    };
    const failures: string[] = [];
    for (const provider of this.providers) {
      for (let attempt = 0; attempt <= this.retries; attempt++) {
        if (request.signal?.aborted) throw new Error('The request was aborted');
        try {
          const result = await provider.complete(safe);
          const s = this.stat(provider.name);
          s.calls++;
          s.inputTokens += result.usage.inputTokens;
          s.outputTokens += result.usage.outputTokens;
          return { ...result, provider: provider.name };
        } catch (error) {
          this.stat(provider.name).failures++;
          if (!(error instanceof ProviderError) || !error.retryable) throw error;
          failures.push(`${provider.name}: ${error.message}`);
          if (attempt < this.retries) await this.sleep(2 ** attempt * 500);
        }
      }
    }
    throw new Error(`All providers failed (${failures.join('; ')})`);
  }

  private stat(name: string): ProviderUsage {
    return (this.stats[name] ??= { calls: 0, failures: 0, inputTokens: 0, outputTokens: 0 });
  }
}
