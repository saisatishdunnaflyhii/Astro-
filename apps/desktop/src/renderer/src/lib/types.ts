import type { Phase, RunEvent } from '@astro/orchestrator';
import type { AgentId } from '@astro/shared';

export type { AgentId, Phase, RunEvent };

export interface RunTask {
  id: string;
  title: string;
  agent: AgentId;
  dependsOn: string[];
  status: 'pending' | 'running' | 'done' | 'failed';
}

export interface RunApproval {
  id: string;
  kind: 'plan' | 'release' | 'tool' | 'question';
  summary: string;
  details?: { tool?: string; input?: unknown; kind?: string; options?: string[] };
}

export interface RunView {
  id: string;
  projectRoot: string;
  brief: string;
  permissionMode: 'review' | 'auto';
  phase: Phase;
  paused: boolean;
  tasks: RunTask[];
  handoffs: Array<{
    agent: AgentId;
    taskId?: string;
    at?: string;
    handoff: {
      completedWork: string;
      modifiedFiles?: string[];
      decisions?: string[];
      outstandingIssues: string[];
      testResults?: { passed: number; failed: number; summary?: string; defects?: string[] };
      nextAction: string;
    };
  }>;
  fixCycles: number;
  approvals: RunApproval[];
  step?: { agent: AgentId; taskId?: string };
  failure?: string;
  createdAt: string;
}

export const isFinished = (run: RunView): boolean =>
  run.phase === 'completed' || run.phase === 'failed' || run.phase === 'stopped';
