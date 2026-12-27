const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1']);

/** Turns what the user typed into a loopback http URL, or null: previews are only for the app running on this machine. */
export function toPreviewUrl(input: string): string | null {
  const text = input.trim();
  if (!text) return null;
  const withScheme = /^\d+$/.test(text)
    ? `http://localhost:${text}`
    : text.startsWith(':')
      ? `http://localhost${text}`
      : /^[a-z][a-z0-9+.-]*:/i.test(text) && !/^localhost:\d+/i.test(text)
        ? text
        : `http://${text}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    return null;
  }
  const port = Number(url.port);
  if (url.protocol !== 'http:' || url.username || url.password) return null;
  if (!LOCAL_HOSTS.has(url.hostname)) return null;
  if (url.port && (port < 1 || port > 65535)) return null;
  return url.href;
}
