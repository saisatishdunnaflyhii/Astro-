import { appendFile, mkdir, readFile, readdir, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Run, RunEvent, Store } from '@astro/orchestrator';

/** Runs live in `<dataDir>/runs/<id>/run.json`, events in `events.jsonl` next to it. */
export class FileStore implements Store {
  constructor(private readonly dataDir: string) {}

  private dir(id: string): string {
    if (!/^[\w-]+$/.test(id)) throw new Error('invalid run id');
    return join(this.dataDir, 'runs', id);
  }

  /** Saves of one run are queued so they never share the temporary file. */
  private readonly saving = new Map<string, Promise<void>>();

  saveRun(run: Run): Promise<void> {
    const snapshot = JSON.stringify(run, null, 2);
    const previous = this.saving.get(run.id) ?? Promise.resolve();
    const next = previous.catch(() => undefined).then(() => this.write(run.id, snapshot));
    this.saving.set(run.id, next);
    return next.finally(() => {
      if (this.saving.get(run.id) === next) this.saving.delete(run.id);
    });
  }

  private async write(id: string, snapshot: string): Promise<void> {
    const dir = this.dir(id);
    await mkdir(dir, { recursive: true });
    const tmp = join(dir, 'run.json.tmp');
    await writeFile(tmp, snapshot);
    await rename(tmp, join(dir, 'run.json'));
  }

  async loadRun(id: string): Promise<Run | null> {
    try {
      return JSON.parse(await readFile(join(this.dir(id), 'run.json'), 'utf8')) as Run;
    } catch {
      return null;
    }
  }

  async listRuns(): Promise<Run[]> {
    const ids = await readdir(join(this.dataDir, 'runs')).catch(() => [] as string[]);
    const runs = await Promise.all(ids.map((id) => this.loadRun(id)));
    return runs
      .filter((r): r is Run => r !== null)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  async appendEvent(runId: string, event: RunEvent): Promise<void> {
    await mkdir(this.dir(runId), { recursive: true });
    await appendFile(join(this.dir(runId), 'events.jsonl'), JSON.stringify(event) + '\n');
  }

  async events(runId: string, after: number): Promise<RunEvent[]> {
    const text = await readFile(join(this.dir(runId), 'events.jsonl'), 'utf8').catch(() => '');
    return text
      .split('\n')
      .filter(Boolean)
      .map((l) => JSON.parse(l) as RunEvent)
      .filter((e) => e.seq > after);
  }
}
