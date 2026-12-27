import { randomBytes } from 'node:crypto';
import { ClaudeCodeRuntime, createExecutors, findClaude } from '@astro/agents';
import { stubExecutors, type Executor } from '@astro/orchestrator';
import { AGENT_IDS, type AgentId } from '@astro/shared';
import { unlinkSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { shouldShutDown } from './idle';
import { createBackend } from './server';

const dataDir = process.env['ASTRO_DATA_DIR'];
if (!dataDir) throw new Error('ASTRO_DATA_DIR is required');

function chooseExecutors(): Record<AgentId, Executor> {
  if (process.env['ASTRO_AGENT_MODE'] === 'stub') {
    return stubExecutors({
      delayMs: Number(process.env['ASTRO_STUB_DELAY_MS'] ?? 0),
      ask: process.env['ASTRO_STUB_ASK'],
      question: process.env['ASTRO_STUB_QUESTION'],
    });
  }
  const executable = findClaude();
  if (!executable) {
    const missing: Executor = async () => {
      throw new Error(
        'Claude Code was not found. Install it and sign in, or set ASTRO_CLAUDE_PATH.',
      );
    };
    return Object.fromEntries(AGENT_IDS.map((a) => [a, missing])) as Record<AgentId, Executor>;
  }
  return createExecutors(
    new ClaudeCodeRuntime({ executable, model: process.env['ASTRO_CLAUDE_MODEL'] }),
  );
}

const token = process.env['ASTRO_BACKEND_TOKEN'] ?? randomBytes(24).toString('hex');
const backend = createBackend({ dataDir, token, executors: chooseExecutors() });
const port = await backend.listen(Number(process.env['ASTRO_BACKEND_PORT'] ?? 0));
console.log(JSON.stringify({ port, token, pid: process.pid }));

const stop = () => {
  try {
    const file = join(dataDir, 'backend.json');
    if ((JSON.parse(readFileSync(file, 'utf8')) as { pid: number }).pid === process.pid)
      unlinkSync(file);
  } catch {
    /* the record is already gone */
  }
  void backend.close().then(() => process.exit(0));
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);

const idleMs = Number(process.env['ASTRO_BACKEND_IDLE_MS'] ?? 0);
if (idleMs > 0) {
  setInterval(
    () =>
      void backend.isBusy().then((busy) => {
        if (shouldShutDown({ now: Date.now(), lastActivity: backend.lastActivity(), idleMs, busy }))
          stop();
      }),
    Math.min(idleMs, 5_000),
  ).unref();
}
