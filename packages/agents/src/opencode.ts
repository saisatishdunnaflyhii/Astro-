import { spawn } from 'node:child_process';
import { childEnv } from '@astro/shared';
import type { AgentRuntime, RuntimeRequest } from './runtime';

interface Options {
  command: string;
  args?: string[];
  model?: string;
}

/** OpenCode cannot ask the orchestrator before each tool call, so it only ever runs read-only. */
const READ_ONLY_CONFIG = JSON.stringify({
  permission: { edit: 'deny', bash: 'deny', webfetch: 'deny' },
});

interface OpenCodeEvent {
  type?: string;
  text?: string;
  part?: { text?: string };
  error?: { name?: string; data?: { message?: string } };
}

export class OpenCodeRuntime implements AgentRuntime {
  constructor(private readonly options: Options) {}

  run(request: RuntimeRequest): Promise<string> {
    return new Promise((resolve, reject) => {
      const args = [...(this.options.args ?? []), 'run', '--format', 'json', '--dir', request.cwd];
      if (this.options.model) args.push('--model', this.options.model);
      const child = spawn(this.options.command, args, {
        cwd: request.cwd,
        shell: process.platform === 'win32' && !this.options.args,
        env: { ...childEnv(), OPENCODE_CONFIG_CONTENT: READ_ONLY_CONFIG },
        stdio: ['pipe', 'pipe', 'ignore'],
      });
      const parts: string[] = [];
      let failure: string | null = null;
      let buffer = '';
      let settled = false;
      const done = (fn: () => void) => {
        if (settled) return;
        settled = true;
        fn();
      };
      const kill = () => {
        if (process.platform === 'win32' && child.pid)
          spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
        else child.kill('SIGKILL');
      };
      const onAbort = () => {
        kill();
        done(() => reject(new Error('The request was aborted')));
      };
      if (request.signal.aborted) return onAbort();
      request.signal.addEventListener('abort', onAbort, { once: true });

      const handle = (line: string) => {
        let event: OpenCodeEvent;
        try {
          event = JSON.parse(line) as OpenCodeEvent;
        } catch {
          return;
        }
        if (event.type === 'text') parts.push(event.part?.text ?? event.text ?? '');
        if (event.type === 'error')
          failure = `OpenCode: ${event.error?.data?.message ?? event.error?.name ?? 'failed'}`;
      };
      child.stdout.on('data', (chunk: Buffer) => {
        buffer += chunk.toString();
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        lines.forEach(handle);
      });
      child.on('error', (error) => done(() => reject(error)));
      child.on('close', (code) => {
        if (buffer) handle(buffer);
        done(() => {
          if (failure) reject(new Error(failure));
          else if (parts.length === 0)
            reject(new Error(`OpenCode exited with code ${code} without an answer`));
          else resolve(parts.join(''));
        });
      });
      child.stdin.on('error', () => undefined);
      child.stdin.end(`${request.system}\n\n${request.prompt}`);
    });
  }
}
