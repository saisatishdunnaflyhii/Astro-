import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { childEnv, redactSecrets } from '@astro/shared';

export interface TestRun {
  ok: boolean;
  exitCode: number | null;
  passed: number | null;
  failed: number | null;
  output: string;
  durationMs: number;
}

const MAX_OUTPUT = 200_000;
const count = (text: string, pattern: RegExp) => Number(pattern.exec(text)?.[1] ?? 0);

/** Reads pass/fail counts from vitest, jest or node:test output. */
export function parseSummary(output: string): { passed: number; failed: number } | null {
  if (/^\s*Tests[\s:]/m.test(output)) {
    const line = /^\s*Tests[\s:].*$/m.exec(output)![0];
    return { passed: count(line, /(\d+) passed/), failed: count(line, /(\d+) failed/) };
  }
  if (/^# pass \d+/m.test(output)) {
    return { passed: count(output, /^# pass (\d+)/m), failed: count(output, /^# fail (\d+)/m) };
  }
  return null;
}

export function detectTestCommand(root: string): string | null {
  const file = join(root, 'package.json');
  if (!existsSync(file)) return null;
  try {
    const scripts = (JSON.parse(readFileSync(file, 'utf8')) as { scripts?: Record<string, string> })
      .scripts;
    return scripts?.['test'] ? 'npm test' : null;
  } catch {
    return null;
  }
}

/** Runs the project's own test script. The caller is responsible for having the user's go-ahead. */
export function runTests(root: string, signal?: AbortSignal): Promise<TestRun> {
  const command = detectTestCommand(root);
  if (!command) return Promise.reject(new Error('This project has no test script in package.json'));
  const started = Date.now();
  return new Promise((resolve) => {
    const env = childEnv();
    const child = spawn(command, { cwd: root, shell: true, env });
    let settled = false;
    const stop = () => {
      if (!settled) finish(null);
      if (process.platform === 'win32' && child.pid)
        spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
      else child.kill('SIGKILL');
    };
    let output = '';
    const take = (chunk: Buffer) => {
      if (output.length < MAX_OUTPUT) output += chunk.toString();
    };
    child.stdout.on('data', take);
    child.stderr.on('data', take);
    const finish = (exitCode: number | null) => {
      if (settled) return;
      settled = true;
      const summary = parseSummary(output);
      resolve({
        ok: exitCode === 0,
        exitCode,
        passed: summary?.passed ?? null,
        failed: summary?.failed ?? null,
        output: redactSecrets(output),
        durationMs: Date.now() - started,
      });
    };
    if (signal?.aborted) stop();
    else signal?.addEventListener('abort', stop, { once: true });
    child.on('close', finish);
    child.on('error', (error) => {
      output += `\n${error.message}`;
      finish(null);
    });
  });
}
