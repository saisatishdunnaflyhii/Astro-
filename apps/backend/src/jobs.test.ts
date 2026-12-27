import { writeFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { JobManager } from './jobs';

let dir: string;
let current: JobManager | undefined;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'astro-jobs-'));
});
afterEach(async () => {
  await current?.flush();
  await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

const gate = () => {
  let open!: (value?: unknown) => void;
  const promise = new Promise((resolve) => (open = resolve));
  return { promise, open };
};

describe('JobManager', () => {
  it('runs work in the background and records the result', async () => {
    const jobs = (current = new JobManager(dir));
    const g = gate();
    const job = jobs.start({ kind: 'tests', projectId: 'p1' }, async () => {
      await g.promise;
      return { passed: 3 };
    });
    expect(job.status).toBe('running');
    expect(jobs.get(job.id)?.status).toBe('running');
    g.open();
    await jobs.settled(job.id);
    expect(jobs.get(job.id)).toMatchObject({ status: 'done', result: { passed: 3 } });
  });

  it('records a failure with its message', async () => {
    const jobs = (current = new JobManager(dir));
    const job = jobs.start({ kind: 'audit', projectId: 'p1' }, async () => {
      throw new Error('no lockfile');
    });
    await jobs.settled(job.id);
    expect(jobs.get(job.id)).toMatchObject({ status: 'failed', error: 'no lockfile' });
  });

  it('refuses a second job of the same kind for the same project while one runs', () => {
    const jobs = (current = new JobManager(dir));
    const g = gate();
    jobs.start({ kind: 'tests', projectId: 'p1' }, () => g.promise);
    expect(() => jobs.start({ kind: 'tests', projectId: 'p1' }, async () => 1)).toThrow(
      /already running/,
    );
    expect(() => jobs.start({ kind: 'tests', projectId: 'p2' }, async () => 1)).not.toThrow();
    expect(() => jobs.start({ kind: 'audit', projectId: 'p1' }, async () => 1)).not.toThrow();
    g.open();
  });

  it('cancel aborts the signal and marks the job cancelled', async () => {
    const jobs = (current = new JobManager(dir));
    let aborted = false;
    const job = jobs.start(
      { kind: 'tests', projectId: 'p1' },
      (signal) =>
        new Promise((_, reject) =>
          signal.addEventListener('abort', () => {
            aborted = true;
            reject(new Error('aborted'));
          }),
        ),
    );
    expect(jobs.cancel(job.id)).toBe(true);
    await jobs.settled(job.id);
    expect(aborted).toBe(true);
    expect(jobs.get(job.id)?.status).toBe('cancelled');
    expect(jobs.cancel(job.id)).toBe(false);
  });

  it('keeps jobs across a restart and marks the ones that were running as interrupted', async () => {
    const first = new JobManager(dir);
    const done = first.start({ kind: 'tests', projectId: 'p1' }, async () => ({ ok: true }));
    await first.settled(done.id);
    const stuck = first.start({ kind: 'audit', projectId: 'p1' }, () => gate().promise);
    await first.flush();

    const second = new JobManager(dir);
    await second.load();
    expect(second.get(done.id)).toMatchObject({ status: 'done', result: { ok: true } });
    expect(second.get(stuck.id)).toMatchObject({ status: 'failed' });
    expect(second.get(stuck.id)?.error).toMatch(/restart/i);
    expect(() => second.start({ kind: 'audit', projectId: 'p1' }, async () => 1)).not.toThrow();
  });

  it('lists newest first without results, and keeps only the latest 100', async () => {
    const jobs = (current = new JobManager(dir));
    for (let i = 0; i < 105; i++) {
      const job = jobs.start({ kind: 'audit', projectId: `p${i}` }, async () => ({ big: i }));
      await jobs.settled(job.id);
    }
    const list = jobs.list();
    expect(list).toHaveLength(100);
    expect(list[0]!.projectId).toBe('p104');
    expect('result' in list[0]!).toBe(false);
  });

  it('keeps working when the job history cannot be saved', async () => {
    writeFileSync(join(dir, 'blocker'), 'a file, not a folder');
    const jobs = (current = new JobManager(join(dir, 'blocker', 'data')));
    const job = jobs.start({ kind: 'tests', projectId: 'p1' }, async () => ({ ok: true }));
    await jobs.settled(job.id);
    await expect(jobs.flush()).resolves.toBeUndefined();
    expect(jobs.get(job.id)?.status).toBe('done');
  });

  it('never stores secrets from errors or results', async () => {
    const jobs = (current = new JobManager(dir));
    const job = jobs.start({ kind: 'tests', projectId: 'p1' }, async () => {
      throw new Error('failed with key sk-ant-abcdefghijklmnopqrstuvwxyz0123456789');
    });
    await jobs.settled(job.id);
    expect(jobs.get(job.id)?.error).not.toContain('sk-ant-abcdefghijklmnopqrstuvwxyz');
  });
});
