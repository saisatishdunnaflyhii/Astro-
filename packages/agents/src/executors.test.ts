import { describe, expect, it } from 'vitest';
import type { ExecutorContext } from '@astro/orchestrator';
import { createExecutors } from './executors';
import { extractHandoff } from './parse';
import type { AgentRuntime, RuntimeRequest } from './runtime';

const block = (o: object) => 'Some notes.\n```json\n' + JSON.stringify(o) + '\n```\n';
const handoff = { completedWork: 'did it', nextAction: 'test' };

describe('extractHandoff', () => {
  it('takes the last json block, so an earlier example in the text is ignored', () => {
    const text = block({ completedWork: 'old', nextAction: 'x' }) + 'then\n' + block(handoff);
    expect(extractHandoff(text)).toMatchObject(handoff);
  });
  it('throws a readable error when there is no json block', () => {
    expect(() => extractHandoff('no block here')).toThrow(/json block/);
  });
  it('throws a readable error on broken json', () => {
    expect(() => extractHandoff('```json\n{oops\n```')).toThrow(/not valid JSON/);
  });
});

function context(over: Partial<ExecutorContext> = {}): ExecutorContext {
  return {
    run: { id: 'r', projectRoot: 'C:\\proj', brief: 'todo app', handoffs: [], tasks: [] } as never,
    signal: new AbortController().signal,
    requestPermission: async () => 'allow',
    askUser: async () => null,
    say: () => {},
    ...over,
  };
}

describe('createExecutors', () => {
  const fake = (reply: string, seen: RuntimeRequest[] = []): AgentRuntime => ({
    run: async (request) => {
      seen.push(request);
      return reply;
    },
  });

  it('gives each agent its own prompt, folder and tool list, and returns the parsed handoff', async () => {
    const seen: RuntimeRequest[] = [];
    const exec = createExecutors(fake(block(handoff), seen));
    const out = (await exec.planner(context())) as { completedWork: string };
    expect(out.completedWork).toBe('did it');
    expect(seen[0]!.cwd).toBe('C:\\proj');
    expect(seen[0]!.system).toMatch(/Planner/);
    expect(seen[0]!.prompt).toMatch(/todo app/);
    expect(seen[0]!.tools).toContain('Read');
  });

  it('puts the task, the feedback and the earlier handoffs into the prompt', async () => {
    const seen: RuntimeRequest[] = [];
    const exec = createExecutors(fake(block(handoff), seen));
    await exec.developer(
      context({
        task: {
          id: 't2',
          title: 'Build login',
          agent: 'developer',
          dependsOn: [],
          status: 'running',
        },
        feedback: 'use bcrypt',
        run: {
          id: 'r',
          projectRoot: 'C:\\proj',
          brief: 'x',
          tasks: [],
          handoffs: [{ agent: 'planner', handoff: { completedWork: 'planned it' } }],
        } as never,
      }),
    );
    expect(seen[0]!.prompt).toMatch(/Build login/);
    expect(seen[0]!.prompt).toMatch(/use bcrypt/);
    expect(seen[0]!.prompt).toMatch(/planned it/);
  });

  it('routes the runtime tool requests through the orchestrator', async () => {
    const asked: string[] = [];
    const runtime: AgentRuntime = {
      run: async (request) => {
        expect(await request.canUseTool('Bash', { command: 'ls' })).toBe('allow');
        return block(handoff);
      },
    };
    await createExecutors(runtime).tester(
      context({
        requestPermission: async (r) => {
          asked.push(`${r.agent}:${r.tool}`);
          return 'allow';
        },
      }),
    );
    expect(asked).toEqual(['tester:Bash']);
  });

  it('keeps the tester read-only on source by asking for test results in the contract', async () => {
    const seen: RuntimeRequest[] = [];
    await createExecutors(
      fake(block({ ...handoff, testResults: { passed: 1, failed: 0 } }), seen),
    ).tester(context());
    expect(seen[0]!.system).toMatch(/testResults/);
  });
});
