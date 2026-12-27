import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { MemoryStore, Orchestrator } from '@astro/orchestrator';
import { FileStore } from './file-store';

let dir: string;
beforeEach(() => (dir = mkdtempSync(join(tmpdir(), 'astro-store-'))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

it('round-trips a run and its events', async () => {
  const mem = new Orchestrator({ store: new MemoryStore(), executors: {} as never });
  const run = await mem.startRun({ projectRoot: dir, brief: 'x' });
  const store = new FileStore(dir);
  await store.saveRun(run);
  await store.appendEvent(run.id, { seq: 1, type: 'a', at: 'now', data: {} });
  await store.appendEvent(run.id, { seq: 2, type: 'b', at: 'now', data: {} });
  expect((await store.loadRun(run.id))!.brief).toBe('x');
  expect((await store.listRuns()).map((r) => r.id)).toEqual([run.id]);
  expect((await store.events(run.id, 1)).map((e) => e.type)).toEqual(['b']);
});

it('rejects a run id that could escape the data folder', async () => {
  await expect(new FileStore(dir).loadRun('../x')).resolves.toBeNull();
  await expect(new FileStore(dir).saveRun({ id: '../x' } as never)).rejects.toThrow(
    'invalid run id',
  );
});

it('survives many overlapping saves of the same run and keeps the latest state', async () => {
  const mem = new Orchestrator({ store: new MemoryStore(), executors: {} as never });
  const run = await mem.startRun({ projectRoot: dir, brief: 'x' });
  const store = new FileStore(dir);
  const saves: Promise<void>[] = [];
  for (let i = 1; i <= 30; i++) {
    run.seq = i;
    saves.push(store.saveRun(run));
  }
  await Promise.all(saves);
  expect((await store.loadRun(run.id))!.seq).toBe(30);
});
