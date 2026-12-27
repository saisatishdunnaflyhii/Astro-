import type { AgentId, Handoff } from '@astro/shared';

export type Phase =
  | 'planning'
  | 'awaiting_plan_approval'
  | 'developing'
  | 'testing'
  | 'fixing'
  | 'deploying'
  | 'awaiting_release_approval'
  | 'completed'
  | 'failed'
  | 'stopped';

export type PermissionMode = 'review' | 'auto';

export interface Task {
  id: string;
  title: string;
  agent: AgentId;
  dependsOn: string[];
  status: 'pending' | 'running' | 'done' | 'failed';
}

export interface Approval {
  id: string;
  runId: string;
  kind: 'plan' | 'release' | 'tool' | 'question';
  agent?: AgentId;
  summary: string;
  details?: { tool?: string; input?: unknown; kind?: string; options?: string[] };
  createdAt: string;
}

export interface Run {
  id: string;
  projectRoot: string;
  brief: string;
  permissionMode: PermissionMode;
  phase: Phase;
  paused: boolean;
  createdAt: string;
  updatedAt: string;
  tasks: Task[];
  handoffs: Array<{ agent: AgentId; taskId?: string; handoff: Handoff; at: string }>;
  defects: string[];
  fixCycles: number;
  planRevisions: number;
  releaseRevisions: number;
  approvals: Approval[];
  step?: { agent: AgentId; taskId?: string; attempt: number };
  failure?: string;
  seq: number;
}

export interface RunEvent {
  seq: number;
  type: string;
  at: string;
  data: Record<string, unknown>;
}

export interface Store {
  saveRun(run: Run): Promise<void>;
  loadRun(id: string): Promise<Run | null>;
  listRuns(): Promise<Run[]>;
  appendEvent(runId: string, event: RunEvent): Promise<void>;
  events(runId: string, after: number): Promise<RunEvent[]>;
}

export class MemoryStore implements Store {
  private runs = new Map<string, Run>();
  private log = new Map<string, RunEvent[]>();
  async saveRun(run: Run) {
    this.runs.set(run.id, structuredClone(run));
  }
  async loadRun(id: string) {
    const run = this.runs.get(id);
    return run ? structuredClone(run) : null;
  }
  async listRuns() {
    return [...this.runs.values()].map((r) => structuredClone(r));
  }
  async appendEvent(runId: string, event: RunEvent) {
    const list = this.log.get(runId) ?? [];
    list.push(structuredClone(event));
    this.log.set(runId, list);
  }
  async events(runId: string, after: number) {
    return (this.log.get(runId) ?? []).filter((e) => e.seq > after);
  }
}
