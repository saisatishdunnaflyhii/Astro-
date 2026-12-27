export type UpdateCheck =
  { available: false } | { available: true; version: string; url?: string; notes?: string };

const parse = (v: string) => {
  const [core = '', pre] = v.split('-', 2);
  const nums = core.split('.').map(Number);
  return { nums: [nums[0] ?? 0, nums[1] ?? 0, nums[2] ?? 0], pre };
};

/** True when `a` is a later release than `b`; a pre-release sorts before its release. */
export function isNewer(a: string, b: string): boolean {
  const x = parse(a);
  const y = parse(b);
  for (let i = 0; i < 3; i++) if (x.nums[i] !== y.nums[i]) return x.nums[i]! > y.nums[i]!;
  if (x.pre === y.pre) return false;
  if (!x.pre) return true;
  if (!y.pre) return false;
  return x.pre > y.pre;
}

/** Looks at an update feed the user chose. It never downloads or installs anything. */
export async function checkForUpdate(
  current: string,
  feedUrl: string,
  fetcher: typeof fetch = fetch,
): Promise<UpdateCheck> {
  if (!feedUrl.startsWith('https://')) throw new Error('The update feed must use https');
  const res = await fetcher(feedUrl, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`The update feed answered ${res.status}`);
  const body = (await res.json()) as { version?: unknown; url?: unknown; notes?: unknown };
  if (typeof body.version !== 'string') throw new Error('The update manifest has no version');
  if (typeof body.url === 'string' && !body.url.startsWith('https://'))
    throw new Error('The update download link must use https');
  if (!isNewer(body.version, current)) return { available: false };
  return {
    available: true,
    version: body.version,
    url: typeof body.url === 'string' ? body.url : undefined,
    notes: typeof body.notes === 'string' ? body.notes : undefined,
  };
}
