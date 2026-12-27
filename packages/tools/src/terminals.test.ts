import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { TerminalService } from './terminals';

let dir: string;
let service: TerminalService;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'astro-term-'));
  service = new TerminalService();
});
afterEach(async () => {
  await service.closeAll();
  await new Promise((r) => setTimeout(r, 300));
  rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 });
});

const waitFor = async (check: () => boolean) => {
  for (let i = 0; i < 300 && !check(); i++) await new Promise((r) => setTimeout(r, 50));
};

it('starts a shell in the folder, streams output and accepts input', async () => {
  const id = service.open(dir);
  service.write(
    id,
    process.platform === 'win32' ? 'echo astro-ok; (Get-Location).Path\r' : 'echo astro-ok; pwd\r',
  );
  await waitFor(
    () =>
      service.read(id, 0).data.includes('astro-ok') &&
      service.read(id, 0).data.includes('astro-term-'),
  );
  const { data } = service.read(id, 0);
  expect(data).toContain('astro-ok');
  expect(data).toContain('astro-term-');
}, 30_000);

it('read returns only what is after the offset', async () => {
  const id = service.open(dir);
  await waitFor(() => service.read(id, 0).next > 0);
  const first = service.read(id, 0);
  expect(service.read(id, first.next).data).toBe('');
});

it('closing ends the session and an unknown id throws', async () => {
  const id = service.open(dir);
  service.close(id);
  expect(() => service.read(id, 0)).toThrow(/unknown terminal/);
});
