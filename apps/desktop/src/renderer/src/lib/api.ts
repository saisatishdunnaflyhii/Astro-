export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Every call goes through the main process, so the backend token never reaches this page. */
export async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  const { status, json } = await window.astro.api.request(method, path, body);
  if (status >= 400) {
    const message = (json as { error?: string } | null)?.error ?? `request failed (${status})`;
    throw new ApiError(status, message);
  }
  return json as T;
}
