import { describe, expect, it } from 'vitest';
import { agentReport, describeAction, liveStatus } from './conversation';
import type { RunEvent, RunView } from './types';

const ev = (seq: number, type: string, data: Record<string, unknown>, sec = seq): RunEvent => ({
  seq,
  type,
  at: new Date(Date.UTC(2026, 0, 1, 0, 0, sec)).toISOString(),
  data,
});
const run = {
  tasks: [{ id: 't1', title: 'Set up', agent: 'developer', dependsOn: [], status: 'done' }],
  handoffs: [
    {
      agent: 'developer',
      taskId: 't1',
      handoff: {
        completedWork: 'Set it up',
        modifiedFiles: ['a.ts', 'b.ts'],
        decisions: ['Use vite'],
        outstandingIssues: [],
        nextAction: 'test',
      },
    },
  ],
  step: { agent: 'tester' },
  paused: false,
} as unknown as RunView;
const events = [
  ev(1, 'agent.started', { agent: 'developer', taskId: 't1' }, 0),
  ev(2, 'agent.said', { agent: 'developer', text: 'Creating the files' }, 3),
  ev(3, 'agent.finished', { agent: 'developer', taskId: 't1' }, 10),
  ev(4, 'agent.started', { agent: 'tester' }, 11),
  ev(5, 'agent.action', { agent: 'tester', tool: 'Bash', target: 'npm test' }, 12),
];

describe('conversation', () => {
  it('says what the running agent is doing right now', () => {
    expect(liveStatus(run, events)).toMatchObject({ agent: 'tester', text: 'Running npm test' });
  });
  it('still says what is happening between steps, from the phase', () => {
    const between = { ...run, step: undefined, phase: 'testing' } as unknown as RunView;
    expect(liveStatus(between, [])).toMatchObject({ agent: 'tester', text: 'Checking the work' });
    const waiting = {
      ...run,
      step: undefined,
      phase: 'awaiting_plan_approval',
    } as unknown as RunView;
    expect(liveStatus(waiting, [])).toBeNull();
  });
  it('describes tool calls in plain words', () => {
    expect(describeAction('Read', 'C:\\p\\src\\App.tsx')).toBe('Reading src/App.tsx');
    expect(describeAction('Grep', 'x')).toBe('Searching the project');
  });
  it('builds a work report with files, decisions and time', () => {
    expect(agentReport(run, events, 'developer')).toMatchObject({
      completed: ['Set up'],
      files: ['a.ts', 'b.ts'],
      decisions: ['Use vite'],
      seconds: 10,
    });
    expect(agentReport(run, events, 'planner')).toBeNull();
  });
});
