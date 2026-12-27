import { redactSecrets } from '@astro/shared';

export interface HttpRequest {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  url: string;
  headers?: Record<string, string>;
  body?: string;
}
export interface HttpResponse {
  status: number;
  headers: Record<string, string>;
  body: string;
  truncated: boolean;
  durationMs: number;
}

/** A user-driven API client: plain http(s) only, bounded time and size, secrets redacted from what comes back. */
export async function sendRequest(
  request: HttpRequest,
  options: { fetch?: typeof fetch; maxBytes?: number; timeoutMs?: number } = {},
): Promise<HttpResponse> {
  let url: URL;
  try {
    url = new URL(request.url);
  } catch {
    throw new Error('Enter a full http or https URL');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:')
    throw new Error('Only http and https URLs can be requested');
  const maxBytes = options.maxBytes ?? 200_000;
  const started = Date.now();
  let res: Response;
  try {
    res = await (options.fetch ?? fetch)(url.href, {
      method: request.method,
      headers: request.headers,
      body: request.method === 'GET' ? undefined : request.body,
      signal: AbortSignal.timeout(options.timeoutMs ?? 30_000),
    });
  } catch {
    throw new Error(`Could not reach ${url.host}`);
  }
  const text = await res.text();
  return {
    status: res.status,
    headers: Object.fromEntries(res.headers),
    body: redactSecrets(text.slice(0, maxBytes)),
    truncated: text.length > maxBytes,
    durationMs: Date.now() - started,
  };
}
