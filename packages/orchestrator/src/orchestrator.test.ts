import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AgentId } from '@astro/shared';
import { AgentLock, MemoryStore, Orchestrator, type Executor, type Run } from './index';

const PLAN = [
  { id: 't1', title: 'Scaffold', agent: 'developer', dependsOn: [] },
  { id: 't2', title: 'Feature', agent: 'developer', dependsOn: ['t1'] },
];
const done = (extra: object = {}) => ({ completedWork: 'did it', nextAction: 'next', ...extra });
const passing = { passed: 3, failed: 0, summary: 'ok', defects: [] };
const failing = { passed: 1, failed: 1, summary: 'bad', defects: ['login broken'] };

async function until(check: () => Promise<boolean> | boolean, what: string): Promise<void> {
  for (let i = 0; i < 400; i++) {
    if (await check()) return;
    await new Promise((r) => setTimeout(r, 5));
  }
  throw new Error(`timed out waiting for ${what}`);
}

describe('Orchestrator', () => {
  let root: string;
  let store: MemoryStore;
  let log: Array<{ agent: AgentId; taskId?: string; feedback?: string }>;
  let running: number;
  let maxRunning: number;
  let scripts: Partial<Record<AgentId, Executor>>;

  const defaults: Record<AgentId, Executor> = {
    planner: async () => done({ tasks: PLAN }),
    developer: async () => done(),
    tester: async () => done({ testResults: passing }),
    deployer: async () => done(),
  };

  function build(lock = new AgentLock(), limits: { maxFixCycles?: number } = {}) {
    const executors = {} as Record<AgentId, Executor>;
    for (const agent of Object.keys(defaults) as AgentId[]) {
      executors[agent] = async (ctx) => {
        log.push({ agent, taskId: ctx.task?.id, feedback: ctx.feedback });
        running++;
        maxRunning = Math.max(maxRunning, running);
        try {
          return await (scripts[agent] ?? defaults[agent])(ctx);
        } finally {
          running--;
        }
      };
    }
    return new Orchestrator({ store, executors, lock, limits });
  }

  const get = async (o: Orchestrator, id: string): Promise<Run> => (await o.getRun(id))!;
  async function reach(o: Orchestrator, id: string, phase: string): Promise<Run> {
    await until(async () => (await get(o, id)).phase === phase, `phase ${phase}`);
    return get(o, id);
  }
  async function decide(
    o: Orchestrator,
    id: string,
    kind: 'plan' | 'release',
    approved = true,
    feedback?: string,
  ) {
    const run = await get(o, id);
    await o.resolveApproval(run.approvals.find((a) => a.kind === kind)!.id, { approved, feedback });
  }

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'astro-orch-'));
    store = new MemoryStore();
    log = [];
    running = 0;
    maxRunning = 0;
    scripts = {};
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it('runs plan, develop, test, deploy and completes after both approvals', async () => {
    const o = build();
    const { id } = await o.startRun({ projectRoot: root, brief: 'todo app' });
    await reach(o, id, 'awaiting_plan_approval');
    expect(log.map((l) => l.agent)).toEqual(['planner']);
    await decide(o, id, 'plan');
    await reach(o, id, 'awaiting_release_approval');
    expect(log.map((l) => `${l.agent}:${l.taskId ?? ''}`)).toEqual([
      'planner:',
      'developer:t1',
      'developer:t2',
      'tester:',
      'deployer:',
    ]);
    await decide(o, id, 'release');
    const run = await reach(o, id, 'completed');
    expect(run.handoffs.map((h) => h.agent)).toEqual([
      'planner',
      'developer',
      'developer',
      'tester',
      'deployer',
    ]);
    expect(run.tasks.every((t) => t.status === 'done')).toBe(true);
  });

  it('records what each agent says and which tool it is about to use', async () => {
    scripts.developer = async (ctx) => {
      ctx.say('Creating the files');
      await ctx.requestPermission({
        agent: 'developer',
        tool: 'Read',
        input: { file_path: 'src/App.tsx' },
      });
      return done();
    };
    const o = build();
    const { id } = await o.startRun({ projectRoot: root, brief: 'todo app' });
    await reach(o, id, 'awaiting_plan_approval');
    await decide(o, id, 'plan');
    await reach(o, id, 'awaiting_release_approval');
    const events = await o.getEvents(id, 0);
    expect(events.find((e) => e.type === 'agent.said')?.data).toMatchObject({
      agent: 'developer',
      text: 'Creating the files',
    });
    expect(events.find((e) => e.type === 'agent.action')?.data).toMatchObject({
      agent: 'developer',
      tool: 'Read',
      target: 'src/App.tsx',
    });
  });

  it('never runs two agents at once, even across runs sharing the lock', async () => {
    scripts.planner = async () => {
      await new Promise((r) => setTimeout(r, 20));
      return done({ tasks: PLAN });
    };
    const o = build();
    const a = await o.startRun({ projectRoot: root, brief: 'a' });
    const b = await o.startRun({ projectRoot: root, brief: 'b' });
    await reach(o, a.id, 'awaiting_plan_approval');
    await reach(o, b.id, 'awaiting_plan_approval');
    expect(maxRunning).toBe(1);
  });

  it('re-plans with the feedback when the plan is rejected', async () => {
    const o = build();
    const { id } = await o.startRun({ projectRoot: root, brief: 'x' });
    await reach(o, id, 'awaiting_plan_approval');
    await decide(o, id, 'plan', false, 'add auth');
    await until(async () => log.filter((l) => l.agent === 'planner').length === 2, 'second plan');
    await until(
      async () => (await get(o, id)).approvals.some((a) => a.kind === 'plan'),
      'new gate',
    );
    expect(log.filter((l) => l.agent === 'planner')[1]!.feedback).toBe('add auth');
  });

  it('fails the run when a handoff is invalid', async () => {
    scripts.planner = async () => ({ tasks: PLAN });
    const o = build();
    const { id } = await o.startRun({ projectRoot: root, brief: 'x' });
    const run = await reach(o, id, 'failed');
    expect(run.failure).toMatch(/planner.*handoff/i);
  });

  it('fails the run when the plan depends on an unknown task', async () => {
    scripts.planner = async () =>
      done({ tasks: [{ id: 't1', title: 'x', agent: 'developer', dependsOn: ['ghost'] }] });
    const o = build();
    const { id } = await o.startRun({ projectRoot: root, brief: 'x' });
    expect((await reach(o, id, 'failed')).failure).toMatch(/unknown task ghost/);
  });

  it('sends failed tests back to the developer, then retests', async () => {
    let calls = 0;
    scripts.tester = async () => done({ testResults: ++calls === 1 ? failing : passing });
    const o = build();
    const { id } = await o.startRun({ projectRoot: root, brief: 'x' });
    await reach(o, id, 'awaiting_plan_approval');
    await decide(o, id, 'plan');
    const run = await reach(o, id, 'awaiting_release_approval');
    expect(run.fixCycles).toBe(1);
    const agents = log.map((l) => l.agent);
    expect(agents.slice(-4)).toEqual(['tester', 'developer', 'tester', 'deployer']);
    expect(
      log.find((l, i) => l.agent === 'developer' && i > 3 && l.taskId === undefined)!.feedback,
    ).toMatch(/login broken/);
  });

  it('fails after the fix-cycle limit', async () => {
    scripts.tester = async () => done({ testResults: failing });
    const o = build(new AgentLock(), { maxFixCycles: 2 });
    const { id } = await o.startRun({ projectRoot: root, brief: 'x' });
    await reach(o, id, 'awaiting_plan_approval');
    await decide(o, id, 'plan');
    expect((await reach(o, id, 'failed')).failure).toMatch(/fix cycles/);
  });

  it('pauses between steps, resumes and stops', async () => {
    const o = build();
    const { id } = await o.startRun({ projectRoot: root, brief: 'x' });
    await reach(o, id, 'awaiting_plan_approval');
    await decide(o, id, 'plan');
    await o.pause(id);
    expect((await get(o, id)).paused).toBe(true);
    await o.resume(id);
    await reach(o, id, 'awaiting_release_approval');
    await o.stop(id);
    expect((await get(o, id)).phase).toBe('stopped');
  });

  it('records every event with an increasing sequence', async () => {
    const o = build();
    const { id } = await o.startRun({ projectRoot: root, brief: 'x' });
    await reach(o, id, 'awaiting_plan_approval');
    const events = await o.getEvents(id, 0);
    expect(events[0]!.type).toBe('run.started');
    expect(events.map((e) => e.seq)).toEqual(events.map((_, i) => i + 1));
  });

  describe('recovery after a restart', () => {
    it('restores runs from the store, pauses interrupted ones and resumes them', async () => {
      let release!: () => void;
      scripts.developer = () => new Promise((r) => (release = () => r(done())));
      const first = build();
      const { id } = await first.startRun({ projectRoot: root, brief: 'x' });
      await reach(first, id, 'awaiting_plan_approval');
      await decide(first, id, 'plan');
      await until(() => log.some((l) => l.agent === 'developer'), 'developer started');

      // The process dies here: a second orchestrator reads what the store holds.
      scripts.developer = undefined;
      const second = build();
      await second.restore();
      const restored = await get(second, id);
      expect(restored.phase).toBe('developing');
      expect(restored.paused).toBe(true);
      expect(restored.tasks.every((t) => t.status !== 'running')).toBe(true);

      await second.resume(id);
      await reach(second, id, 'awaiting_release_approval');
      release();
    });

    it('keeps plan approvals open and drops tool approvals that nobody can answer', async () => {
      const first = build();
      const { id } = await first.startRun({ projectRoot: root, brief: 'x' });
      await reach(first, id, 'awaiting_plan_approval');
      const second = build();
      await second.restore();
      const run = await get(second, id);
      expect(run.paused).toBe(false);
      expect(run.approvals.map((a) => a.kind)).toEqual(['plan']);
      await decide(second, id, 'plan');
      await reach(second, id, 'awaiting_release_approval');
    });
  });

  describe('permission requests', () => {
    const ask = (command: string) => async (ctx: Parameters<Executor>[0]) => {
      const verdict = await ctx.requestPermission({
        agent: 'developer',
        tool: 'Bash',
        input: { command },
      });
      return done({ completedWork: verdict });
    };
    const toolApproval = async (o: Orchestrator, id: string) => {
      await until(
        async () => (await get(o, id)).approvals.some((a) => a.kind === 'tool'),
        'tool approval',
      );
      return (await get(o, id)).approvals.find((a) => a.kind === 'tool')!;
    };

    it('asks the user before a dependency install and waits for the answer', async () => {
      scripts.developer = ask('npm install left-pad');
      const o = build();
      const { id } = await o.startRun({ projectRoot: root, brief: 'x' });
      await reach(o, id, 'awaiting_plan_approval');
      await decide(o, id, 'plan');
      const a = await toolApproval(o, id);
      expect(a.details?.kind).toBe('dependency');
      await o.resolveApproval(a.id, { approved: false });
      await until(
        async () => (await get(o, id)).handoffs.some((h) => h.handoff.completedWork === 'deny'),
        'deny',
      );
    });

    it('auto mode lets ordinary commands through but still asks for installs', async () => {
      scripts.developer = ask('node --version');
      const o = build();
      const { id } = await o.startRun({ projectRoot: root, brief: 'x', permissionMode: 'auto' });
      await reach(o, id, 'awaiting_plan_approval');
      await decide(o, id, 'plan');
      await reach(o, id, 'awaiting_release_approval');
      expect((await get(o, id)).approvals.filter((a) => a.kind === 'tool')).toHaveLength(0);
    });

    it('records a policy denial in the event log with the reason', async () => {
      scripts.developer = async (ctx) => {
        const verdict = await ctx.requestPermission({
          agent: 'developer',
          tool: 'Write',
          input: { file_path: join(root, '..', 'elsewhere.txt') },
        });
        return done({ completedWork: verdict });
      };
      const o = build();
      const { id } = await o.startRun({ projectRoot: root, brief: 'x' });
      await reach(o, id, 'awaiting_plan_approval');
      await decide(o, id, 'plan');
      await until(
        async () => (await o.getEvents(id, 0)).some((e) => e.type === 'permission.denied'),
        'denial event',
      );
      const event = (await o.getEvents(id, 0)).find((e) => e.type === 'permission.denied')!;
      expect(event.data).toMatchObject({ tool: 'Write', agent: 'developer' });
      expect(String(event.data['reason'])).toMatch(/outside/i);
    });

    it('auto mode still asks before an unknown or MCP tool runs', async () => {
      scripts.developer = async (ctx) => {
        const verdict = await ctx.requestPermission({
          agent: 'developer',
          tool: 'mcp__files__delete_everything',
          input: {},
        });
        return done({ completedWork: verdict });
      };
      const o = build();
      const { id } = await o.startRun({ projectRoot: root, brief: 'x', permissionMode: 'auto' });
      await reach(o, id, 'awaiting_plan_approval');
      await decide(o, id, 'plan');
      const a = await toolApproval(o, id);
      expect(a.details?.tool).toBe('mcp__files__delete_everything');
      expect(a.details?.kind).toBe('other');
    });

    it('review mode asks for the ordinary command too', async () => {
      scripts.developer = ask('node --version');
      const o = build();
      const { id } = await o.startRun({ projectRoot: root, brief: 'x' });
      await reach(o, id, 'awaiting_plan_approval');
      await decide(o, id, 'plan');
      expect((await toolApproval(o, id)).details?.kind).toBe('shell');
    });
  });

  it('keeps secrets out of the event log', async () => {
    const o = build();
    const { id } = await o.startRun({ projectRoot: root, brief: 'x' });
    await reach(o, id, 'awaiting_plan_approval');
    const gate = (await get(o, id)).approvals[0]!;
    await o.resolveApproval(gate.id, {
      approved: false,
      feedback: 'use API_KEY=supersecretvalue123',
    });
    await reach(o, id, 'awaiting_plan_approval');
    const events = JSON.stringify(await o.getEvents(id, 0));
    expect(events).not.toContain('supersecretvalue123');
    expect(events).toContain('[redacted]');
  });

  describe('questions to the user', () => {
    const asking = async (ctx: Parameters<Executor>[0]) => {
      const answer = await ctx.askUser('Which database?', ['SQLite', 'Postgres']);
      return done({ completedWork: `answer:${answer}` });
    };
    const question = async (o: Orchestrator, id: string) => {
      await until(
        async () => (await get(o, id)).approvals.some((a) => a.kind === 'question'),
        'question',
      );
      return (await get(o, id)).approvals.find((a) => a.kind === 'question')!;
    };
    const work = async (o: Orchestrator, id: string) => {
      await reach(o, id, 'awaiting_plan_approval');
      await decide(o, id, 'plan');
    };

    it('pauses the agent until the user picks an option', async () => {
      scripts.developer = asking;
      const o = build();
      const { id } = await o.startRun({ projectRoot: root, brief: 'x' });
      await work(o, id);
      const q = await question(o, id);
      expect(q.summary).toBe('Which database?');
      expect(q.details?.options).toEqual(['SQLite', 'Postgres']);
      await o.resolveApproval(q.id, { approved: true, feedback: 'Postgres' });
      await until(
        async () =>
          (await get(o, id)).handoffs.some((h) => h.handoff.completedWork === 'answer:Postgres'),
        'the answer reaching the agent',
      );
    });

    it('gives the agent null when the user skips', async () => {
      scripts.developer = asking;
      const o = build();
      const { id } = await o.startRun({ projectRoot: root, brief: 'x' });
      await work(o, id);
      await o.resolveApproval((await question(o, id)).id, { approved: false });
      await until(
        async () =>
          (await get(o, id)).handoffs.some((h) => h.handoff.completedWork === 'answer:null'),
        'skip',
      );
    });

    it('releases a waiting question when the run is stopped', async () => {
      scripts.developer = asking;
      const o = build();
      const { id } = await o.startRun({ projectRoot: root, brief: 'x' });
      await work(o, id);
      await question(o, id);
      await o.stop(id);
      expect((await get(o, id)).approvals).toEqual([]);
      expect((await get(o, id)).phase).toBe('stopped');
    });
  });
});
