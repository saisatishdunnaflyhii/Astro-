import { randomUUID } from 'node:crypto';
import { AGENT_IDS, handoffSchema, redactDeep, type AgentId } from '@astro/shared';
import { z } from 'zod';
import { AgentLock } from './lock';
import { PermissionPolicy, type ToolKind, type ToolRequest } from './policy';
import type { Approval, PermissionMode, Phase, Run, RunEvent, Store, Task } from './types';

export * from './lock';
export * from './policy';
export * from './types';

export interface ExecutorContext {
  run: Run;
  task?: Task;
  feedback?: string;
  signal: AbortSignal;
  requestPermission(request: ToolRequest): Promise<'allow' | 'deny'>;
  /** Asks the user; resolves to the chosen or typed answer, or null when they skip. */
  askUser(question: string, options?: string[]): Promise<string | null>;
  /** Shows the user a short note from the agent, as it works. */
  say(text: string): void;
}
export type Executor = (context: ExecutorContext) => Promise<unknown>;

const taskSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  agent: z.enum(AGENT_IDS).default('developer'),
  dependsOn: z.array(z.string()).default([]),
});
const outputSchema = handoffSchema.extend({ tasks: z.array(taskSchema).optional() });

/** review asks for every gated action; auto lets low-risk ones through and still asks for the kinds below. */
const ALWAYS_ASK = new Set<ToolKind>(['network', 'dependency', 'destructive', 'deploy', 'other']);
const TERMINAL: Phase[] = ['completed', 'failed', 'stopped'];
const WAITING: Phase[] = ['awaiting_plan_approval', 'awaiting_release_approval'];

/** The file, command or pattern a tool call works on, short enough to show to the user. */
function describeTarget(input: unknown): string {
  if (!input || typeof input !== 'object') return '';
  const o = input as Record<string, unknown>;
  const v = o['file_path'] ?? o['path'] ?? o['command'] ?? o['pattern'] ?? o['url'] ?? '';
  return String(v).replace(/\s+/g, ' ').slice(0, 160);
}

export interface OrchestratorOptions {
  store: Store;
  executors: Record<AgentId, Executor>;
  lock?: AgentLock;
  limits?: { maxFixCycles?: number; maxRevisions?: number };
}

export class Orchestrator {
  private readonly store: Store;
  private readonly executors: Record<AgentId, Executor>;
  private readonly lock: AgentLock;
  private readonly maxFixCycles: number;
  private readonly maxRevisions: number;
  private readonly runs = new Map<string, Run>();
  private readonly driving = new Set<string>();
  private readonly aborts = new Map<string, AbortController>();
  private readonly policies = new Map<string, PermissionPolicy>();
  private readonly toolWaiters = new Map<string, (answer: 'allow' | 'deny') => void>();
  private readonly questionWaiters = new Map<string, (answer: string | null) => void>();
  private readonly feedback = new Map<string, string>();

  constructor(options: OrchestratorOptions) {
    this.store = options.store;
    this.executors = options.executors;
    this.lock = options.lock ?? new AgentLock();
    this.maxFixCycles = options.limits?.maxFixCycles ?? 3;
    this.maxRevisions = options.limits?.maxRevisions ?? 5;
  }

  async startRun(input: {
    projectRoot: string;
    brief: string;
    permissionMode?: PermissionMode;
  }): Promise<Run> {
    const now = new Date().toISOString();
    const run: Run = {
      id: randomUUID(),
      projectRoot: input.projectRoot,
      brief: input.brief,
      permissionMode: input.permissionMode ?? 'review',
      phase: 'planning',
      paused: false,
      createdAt: now,
      updatedAt: now,
      tasks: [],
      handoffs: [],
      defects: [],
      fixCycles: 0,
      planRevisions: 0,
      releaseRevisions: 0,
      approvals: [],
      seq: 0,
    };
    this.runs.set(run.id, run);
    this.aborts.set(run.id, new AbortController());
    await this.emit(run, 'run.started', { brief: run.brief });
    this.kick(run);
    return structuredClone(run);
  }

  /** Loads saved runs after a restart. Interrupted runs come back paused, so the user decides when to continue. */
  async restore(): Promise<void> {
    for (const saved of await this.store.listRuns()) {
      if (this.runs.has(saved.id)) continue;
      const run = saved;
      this.runs.set(run.id, run);
      this.aborts.set(run.id, new AbortController());
      run.approvals = run.approvals.filter((a) => a.kind !== 'tool' && a.kind !== 'question');
      run.step = undefined;
      for (const task of run.tasks) if (task.status === 'running') task.status = 'pending';
      if (!TERMINAL.includes(run.phase) && !WAITING.includes(run.phase) && !run.paused) {
        run.paused = true;
        await this.emit(run, 'run.recovered', { phase: run.phase });
      }
    }
  }

  async getRun(id: string): Promise<Run | null> {
    const run = this.runs.get(id);
    return run ? structuredClone(run) : null;
  }

  async listRuns(): Promise<Run[]> {
    return [...this.runs.values()].map((r) => structuredClone(r));
  }

  async getEvents(id: string, after: number): Promise<RunEvent[]> {
    return this.store.events(id, after);
  }

  async pause(id: string): Promise<void> {
    const run = this.require(id);
    if (TERMINAL.includes(run.phase) || run.paused) return;
    run.paused = true;
    await this.emit(run, 'run.paused', {});
  }

  async resume(id: string): Promise<void> {
    const run = this.require(id);
    if (!run.paused) return;
    run.paused = false;
    await this.emit(run, 'run.resumed', {});
    this.kick(run);
  }

  async stop(id: string): Promise<void> {
    const run = this.require(id);
    if (TERMINAL.includes(run.phase)) return;
    this.aborts.get(id)?.abort();
    for (const approval of run.approvals) {
      this.toolWaiters.get(approval.id)?.('deny');
      this.questionWaiters.get(approval.id)?.(null);
    }
    run.approvals = [];
    await this.setPhase(run, 'stopped');
  }

  async resolveApproval(
    approvalId: string,
    answer: { approved: boolean; feedback?: string },
  ): Promise<void> {
    const run = [...this.runs.values()].find((r) => r.approvals.some((a) => a.id === approvalId));
    const approval = run?.approvals.find((a) => a.id === approvalId);
    if (!run || !approval) throw new Error(`unknown approval ${approvalId}`);
    run.approvals = run.approvals.filter((a) => a.id !== approvalId);
    await this.emit(run, 'approval.resolved', { id: approvalId, kind: approval.kind, ...answer });

    if (approval.kind === 'question') {
      const text = answer.feedback?.trim();
      this.questionWaiters.get(approvalId)?.(answer.approved && text ? text : null);
      this.questionWaiters.delete(approvalId);
      return;
    }
    if (approval.kind === 'tool') {
      this.toolWaiters.get(approvalId)?.(answer.approved ? 'allow' : 'deny');
      this.toolWaiters.delete(approvalId);
      return;
    }
    if (approval.kind === 'plan') {
      if (answer.approved) await this.setPhase(run, 'developing');
      else if (++run.planRevisions > this.maxRevisions)
        return this.fail(run, 'too many plan revisions');
      else {
        this.feedback.set(run.id, answer.feedback ?? 'Revise the plan.');
        await this.setPhase(run, 'planning');
      }
    } else if (answer.approved) {
      await this.setPhase(run, 'completed');
    } else if (++run.releaseRevisions > this.maxRevisions) {
      return this.fail(run, 'too many release revisions');
    } else {
      this.feedback.set(run.id, answer.feedback ?? 'Revise the release.');
      await this.setPhase(run, 'deploying');
    }
    this.kick(run);
  }

  private require(id: string): Run {
    const run = this.runs.get(id);
    if (!run) throw new Error(`unknown run ${id}`);
    return run;
  }

  private kick(run: Run): void {
    if (this.driving.has(run.id)) return;
    this.driving.add(run.id);
    void this.drive(run)
      .catch((error) => this.fail(run, error instanceof Error ? error.message : String(error)))
      .catch((error) => console.error(`run ${run.id}: could not record the failure:`, error))
      .finally(() => this.driving.delete(run.id));
  }

  private async drive(run: Run): Promise<void> {
    while (!run.paused && !TERMINAL.includes(run.phase) && !WAITING.includes(run.phase)) {
      switch (run.phase) {
        case 'planning':
          await this.plan(run);
          break;
        case 'developing':
          await this.develop(run);
          break;
        case 'testing':
          await this.test(run);
          break;
        case 'fixing':
          await this.fix(run);
          break;
        case 'deploying':
          await this.deploy(run);
          break;
      }
    }
  }

  private async plan(run: Run): Promise<void> {
    const out = await this.runAgent(run, 'planner', undefined, this.takeFeedback(run));
    if (!out) return;
    const tasks = out.tasks ?? [];
    const ids = new Set(tasks.map((t) => t.id));
    for (const t of tasks)
      for (const dep of t.dependsOn)
        if (!ids.has(dep)) return this.fail(run, `plan depends on unknown task ${dep}`);
    if (tasks.length === 0) return this.fail(run, 'the plan has no tasks');
    run.tasks = tasks.map((t) => ({ ...t, status: 'pending' as const }));
    await this.openGate(run, 'plan', 'awaiting_plan_approval', `${tasks.length} tasks planned`);
  }

  private async develop(run: Run): Promise<void> {
    const devTasks = run.tasks.filter((t) => t.agent === 'developer');
    const done = new Set(run.tasks.filter((t) => t.status === 'done').map((t) => t.id));
    const next = devTasks.find(
      (t) => t.status === 'pending' && t.dependsOn.every((d) => done.has(d)),
    );
    if (!next) {
      if (devTasks.some((t) => t.status === 'pending'))
        return this.fail(run, 'tasks are blocked by a dependency cycle');
      return this.setPhase(run, 'testing');
    }
    next.status = 'running';
    const out = await this.runAgent(run, 'developer', next);
    next.status = out ? 'done' : 'failed';
  }

  private async test(run: Run): Promise<void> {
    const out = await this.runAgent(run, 'tester');
    if (!out) return;
    const results = out.testResults;
    if (!results) return this.fail(run, 'tester handoff has no test results');
    if (results.failed === 0) {
      run.defects = [];
      return this.setPhase(run, 'deploying');
    }
    run.defects = results.defects.length ? results.defects : [results.summary || 'tests failed'];
    if (++run.fixCycles > this.maxFixCycles)
      return this.fail(run, `tests still fail after ${this.maxFixCycles} fix cycles`);
    await this.setPhase(run, 'fixing');
  }

  private async fix(run: Run): Promise<void> {
    const out = await this.runAgent(
      run,
      'developer',
      undefined,
      `Fix these defects: ${run.defects.join('; ')}`,
    );
    if (out) await this.setPhase(run, 'testing');
  }

  private async deploy(run: Run): Promise<void> {
    const out = await this.runAgent(run, 'deployer', undefined, this.takeFeedback(run));
    if (out) await this.openGate(run, 'release', 'awaiting_release_approval', out.completedWork);
  }

  private takeFeedback(run: Run): string | undefined {
    const text = this.feedback.get(run.id);
    this.feedback.delete(run.id);
    return text;
  }

  /** Runs one agent step under the lock. Returns its validated output, or null when the run failed or stopped. */
  private async runAgent(run: Run, agent: AgentId, task?: Task, feedback?: string) {
    const release = await this.lock.acquire();
    try {
      if (run.paused || TERMINAL.includes(run.phase)) return null;
      const signal = this.aborts.get(run.id)!.signal;
      run.step = { agent, taskId: task?.id, attempt: 1 };
      await this.emit(run, 'agent.started', { agent, taskId: task?.id });
      let raw: unknown;
      try {
        raw = await this.executors[agent]({
          run: structuredClone(run),
          task: task && structuredClone(task),
          feedback,
          signal,
          requestPermission: (request) => this.requestPermission(run, request),
          askUser: (question, options) => this.askUser(run, agent, question, options),
          say: (text) =>
            void this.emit(run, 'agent.said', {
              agent,
              taskId: task?.id,
              text: text.slice(0, 1200),
            }),
        });
      } catch (error) {
        if (signal.aborted) return null;
        await this.fail(
          run,
          `${agent} failed: ${error instanceof Error ? error.message : String(error)}`,
        );
        return null;
      }
      if (signal.aborted) return null;
      const parsed = outputSchema.safeParse(raw);
      if (!parsed.success) {
        await this.fail(
          run,
          `${agent} returned an invalid handoff: ${parsed.error.issues[0]?.message ?? 'unknown'}`,
        );
        return null;
      }
      const { tasks: _tasks, ...handoff } = parsed.data;
      run.handoffs.push({ agent, taskId: task?.id, handoff, at: new Date().toISOString() });
      await this.emit(run, 'agent.finished', { agent, taskId: task?.id });
      return parsed.data;
    } finally {
      run.step = undefined;
      release();
    }
  }

  private async requestPermission(run: Run, request: ToolRequest): Promise<'allow' | 'deny'> {
    if (this.aborts.get(run.id)?.signal.aborted) return 'deny';
    await this.emit(run, 'agent.action', {
      agent: request.agent,
      tool: request.tool,
      target: describeTarget(request.input),
    });
    let policy = this.policies.get(run.id);
    if (!policy) {
      policy = new PermissionPolicy({ projectRoot: run.projectRoot });
      this.policies.set(run.id, policy);
    }
    const verdict = policy.evaluate(request);
    if (verdict.decision === 'deny') {
      await this.emit(run, 'permission.denied', {
        agent: request.agent,
        tool: request.tool,
        kind: verdict.kind,
        reason: verdict.reason,
      });
    }
    if (verdict.decision !== 'ask') return verdict.decision;
    if (run.permissionMode === 'auto' && !ALWAYS_ASK.has(verdict.kind)) {
      await this.emit(run, 'permission.auto_allowed', { tool: request.tool, kind: verdict.kind });
      return 'allow';
    }
    const approval: Approval = {
      id: randomUUID(),
      runId: run.id,
      kind: 'tool',
      agent: request.agent,
      summary: `${request.tool}: ${verdict.reason}`,
      details: { tool: request.tool, input: request.input, kind: verdict.kind },
      createdAt: new Date().toISOString(),
    };
    const answer = new Promise<'allow' | 'deny'>((resolve) =>
      this.toolWaiters.set(approval.id, resolve),
    );
    run.approvals.push(approval);
    await this.emit(run, 'approval.requested', {
      id: approval.id,
      kind: 'tool',
      tool: request.tool,
    });
    return answer;
  }

  private async askUser(
    run: Run,
    agent: AgentId,
    question: string,
    options: string[] = [],
  ): Promise<string | null> {
    if (this.aborts.get(run.id)?.signal.aborted) return null;
    const approval: Approval = {
      id: randomUUID(),
      runId: run.id,
      kind: 'question',
      agent,
      summary: question,
      details: { options },
      createdAt: new Date().toISOString(),
    };
    const answer = new Promise<string | null>((resolve) =>
      this.questionWaiters.set(approval.id, resolve),
    );
    run.approvals.push(approval);
    await this.emit(run, 'approval.requested', { id: approval.id, kind: 'question' });
    return answer;
  }

  private async openGate(
    run: Run,
    kind: 'plan' | 'release',
    phase: Phase,
    summary: string,
  ): Promise<void> {
    run.approvals.push({
      id: randomUUID(),
      runId: run.id,
      kind,
      summary,
      createdAt: new Date().toISOString(),
    });
    await this.setPhase(run, phase);
  }

  private async setPhase(run: Run, to: Phase): Promise<void> {
    const from = run.phase;
    run.phase = to;
    await this.emit(run, 'phase.changed', { from, to });
  }

  private async fail(run: Run, message: string): Promise<void> {
    if (TERMINAL.includes(run.phase)) return;
    run.failure = message;
    await this.setPhase(run, 'failed');
  }

  private async emit(run: Run, type: string, data: Record<string, unknown>): Promise<void> {
    run.seq += 1;
    run.updatedAt = new Date().toISOString();
    await this.store.appendEvent(run.id, {
      seq: run.seq,
      type,
      at: run.updatedAt,
      data: redactDeep(data),
    });
    await this.store.saveRun(run);
  }
}
