import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  redactDeep,
  redactSecrets,
  type Job,
  type JobKind,
  type JobStatus,
  type JobSummary,
} from '@astro/shared';

const KEEP = 100;

/** Long tasks that run in the backend, outlive the request that started them and can be cancelled. */
export class JobManager {
  private jobs: Job[] = [];
  private readonly controllers = new Map<string, AbortController>();
  private readonly work = new Map<string, Promise<void>>();
  private saving: Promise<void> = Promise.resolve();

  constructor(private readonly dataDir: string) {}

  private get file(): string {
    return join(this.dataDir, 'jobs.json');
  }

  /** Reads saved jobs. Anything that was still running died with the previous backend. */
  async load(): Promise<void> {
    try {
      const saved = JSON.parse(await readFile(this.file, 'utf8')) as Job[];
      this.jobs = saved.map((job) =>
        job.status === 'running'
          ? {
              ...job,
              status: 'failed',
              error: 'The backend restarted while this was running',
              finishedAt: new Date().toISOString(),
            }
          : job,
      );
    } catch {
      this.jobs = [];
    }
  }

  start(
    spec: { kind: JobKind; projectId: string },
    work: (signal: AbortSignal) => Promise<unknown>,
  ): Job {
    if (this.running(spec.kind, spec.projectId))
      throw new Error(`${spec.kind} is already running for this project`);
    const job: Job = {
      id: randomUUID(),
      ...spec,
      status: 'running',
      startedAt: new Date().toISOString(),
    };
    const controller = new AbortController();
    this.controllers.set(job.id, controller);
    this.jobs.unshift(job);
    this.jobs.length = Math.min(this.jobs.length, KEEP);
    this.work.set(
      job.id,
      work(controller.signal).then(
        (result) => this.finish(job, 'done', { result: redactDeep(result) }),
        (error: unknown) =>
          this.finish(job, 'failed', {
            error: redactSecrets(error instanceof Error ? error.message : 'job failed'),
          }),
      ),
    );
    this.persist();
    return { ...job };
  }

  private running(kind: JobKind, projectId: string): boolean {
    return this.jobs.some(
      (job) => job.status === 'running' && job.kind === kind && job.projectId === projectId,
    );
  }

  private finish(job: Job, status: JobStatus, fields: Partial<Job>): void {
    this.controllers.delete(job.id);
    if (job.status !== 'running') return;
    Object.assign(job, fields, { status, finishedAt: new Date().toISOString() });
    this.persist();
  }

  cancel(id: string): boolean {
    const job = this.jobs.find((j) => j.id === id);
    const controller = this.controllers.get(id);
    if (!job || job.status !== 'running' || !controller) return false;
    this.finish(job, 'cancelled', {});
    controller.abort();
    return true;
  }

  get(id: string): Job | undefined {
    const job = this.jobs.find((j) => j.id === id);
    return job && { ...job };
  }

  list(): JobSummary[] {
    return this.jobs.map(({ result: _result, ...summary }) => summary);
  }

  /** The newest finished job of a kind for a project, for screens that show the last result. */
  latest(kind: JobKind, projectId: string): Job | undefined {
    return this.jobs.find(
      (j) => j.kind === kind && j.projectId === projectId && j.status !== 'running',
    );
  }

  hasRunning(): boolean {
    return this.jobs.some((job) => job.status === 'running');
  }

  settled(id: string): Promise<void> {
    return this.work.get(id) ?? Promise.resolve();
  }

  flush(): Promise<void> {
    return this.saving;
  }

  private persist(): void {
    const snapshot = JSON.stringify(this.jobs);
    this.saving = this.saving
      .catch(() => undefined)
      .then(async () => {
        await mkdir(this.dataDir, { recursive: true });
        const tmp = `${this.file}.tmp`;
        await writeFile(tmp, snapshot);
        await rename(tmp, this.file);
      })
      // The history is a convenience; a full disk or locked file must not crash the backend.
      .catch(() => undefined);
  }
}
