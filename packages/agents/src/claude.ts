import { existsSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { childEnv } from '@astro/shared';
import { query } from '@anthropic-ai/claude-agent-sdk';
import type { AgentRuntime, RuntimeRequest } from './runtime';

export function findClaude(env: NodeJS.ProcessEnv = process.env): string | null {
  if (env['ASTRO_CLAUDE_PATH']) return env['ASTRO_CLAUDE_PATH'];
  const names = process.platform === 'win32' ? ['claude.exe', 'claude.cmd'] : ['claude'];
  for (const dir of (env['PATH'] ?? '').split(delimiter))
    for (const name of names) if (dir && existsSync(join(dir, name))) return join(dir, name);
  return null;
}

/** Claude Code through the Agent SDK, using the user's own login. */
export class ClaudeCodeRuntime implements AgentRuntime {
  constructor(
    private readonly options: { executable: string; model?: string; maxTurns?: number },
  ) {}

  async run(request: RuntimeRequest): Promise<string> {
    const controller = new AbortController();
    request.signal.addEventListener('abort', () => controller.abort(), { once: true });
    const env = childEnv();
    const stream = query({
      prompt: request.prompt,
      options: {
        cwd: request.cwd,
        systemPrompt: request.system,
        tools: request.tools,
        pathToClaudeCodeExecutable: this.options.executable,
        model: this.options.model,
        maxTurns: this.options.maxTurns ?? 40,
        abortController: controller,
        settingSources: ['project'],
        env,
        canUseTool: async (tool, input) => {
          if (tool === 'AskUserQuestion') return answerQuestions(request, input);
          const verdict = await request.canUseTool(tool, input);
          return verdict === 'allow'
            ? { behavior: 'allow', updatedInput: input }
            : { behavior: 'deny', message: 'The user or the project policy denied this action.' };
        },
      },
    });
    for await (const message of stream) {
      if (message.type === 'assistant') {
        for (const block of message.message.content) {
          if (block.type === 'text' && block.text.trim()) request.say?.(block.text.trim());
        }
        continue;
      }
      if (message.type !== 'result') continue;
      if (message.subtype === 'success') return message.result;
      throw new Error(`Claude Code stopped: ${message.subtype}`);
    }
    throw new Error('Claude Code ended without a result');
  }
}

interface AskedQuestion {
  question: string;
  options?: Array<{ label: string }>;
}

/** Claude Code's AskUserQuestion tool: put each question to the user and hand the answers back. */
async function answerQuestions(request: RuntimeRequest, input: Record<string, unknown>) {
  const asked = (input.questions as AskedQuestion[] | undefined) ?? [];
  const answers: Record<string, string> = {};
  for (const q of asked) {
    const answer = await request.askUser(
      q.question,
      (q.options ?? []).map((o) => o.label),
    );
    if (answer === null)
      return { behavior: 'deny' as const, message: 'The user skipped the question.' };
    answers[q.question] = answer;
  }
  return { behavior: 'allow' as const, updatedInput: { ...input, answers } };
}
