import type { AgentId, RunEvent, RunView } from './types';

const str = (v: unknown): string => (typeof v === 'string' ? v : '');

/** A raw tool call as a short sentence the user can follow. */
export function describeAction(tool: string, target: string): string {
  const name = target.split(/[\\/]/).filter(Boolean).slice(-2).join('/') || target;
  switch (tool) {
    case 'Read':
      return name ? `Reading ${name}` : 'Reading a file';
    case 'Glob':
    case 'Grep':
      return 'Searching the project';
    case 'Write':
      return name ? `Writing ${name}` : 'Writing a file';
    case 'Edit':
      return name ? `Editing ${name}` : 'Editing a file';
    case 'Bash':
      return target
        ? `Running ${target.length > 60 ? `${target.slice(0, 57)}…` : target}`
        : 'Running a command';
    case 'AskUserQuestion':
      return 'Asking you a question';
    default:
      return `Using ${tool}`;
  }
}

/** Which agent a phase belongs to, for the moment between one step ending and the next starting. */
export const PHASE_AGENT: Partial<Record<RunView['phase'], AgentId>> = {
  planning: 'planner',
  developing: 'developer',
  fixing: 'developer',
  testing: 'tester',
  deploying: 'deployer',
};

const GENERIC: Record<AgentId, string> = {
  planner: 'Planning the work',
  developer: 'Writing code',
  tester: 'Checking the work',
  deployer: 'Preparing the release',
};

export interface LiveStatus {
  agent: AgentId;
  text: string;
  since: string;
}

/** What the running agent is doing right now, from its latest action or note. */
export function liveStatus(run: RunView, events: RunEvent[]): LiveStatus | null {
  const agent = run.step?.agent ?? PHASE_AGENT[run.phase];
  if (!agent || run.paused) return null;
  let since = '';
  let text = '';
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i]!;
    if (e.data['agent'] !== agent) continue;
    if (!text && e.type === 'agent.action')
      text = describeAction(str(e.data['tool']), str(e.data['target']));
    if (!text && e.type === 'agent.said') text = str(e.data['text']).split('\n')[0]!.slice(0, 90);
    if (e.type === 'agent.started') {
      since = e.at;
      break;
    }
  }
  const task = run.tasks.find((t) => t.id === run.step?.taskId)?.title;
  return { agent, text: text || (task ? `Working on “${task}”` : GENERIC[agent]), since };
}

export interface AgentReport {
  agent: AgentId;
  completed: string[];
  summaries: string[];
  files: string[];
  decisions: string[];
  issues: string[];
  tests?: { passed: number; failed: number };
  seconds: number;
}

/** Everything one agent finished in this run, for its work report. */
export function agentReport(run: RunView, events: RunEvent[], agent: AgentId): AgentReport | null {
  const mine = run.handoffs.filter((h) => h.agent === agent);
  if (mine.length === 0) return null;
  const uniq = (xs: string[]) => [...new Set(xs)];
  let seconds = 0;
  let startedAt = 0;
  for (const e of events) {
    if (e.data['agent'] !== agent) continue;
    if (e.type === 'agent.started') startedAt = Date.parse(e.at);
    if (e.type === 'agent.finished' && startedAt) {
      seconds += Math.max(0, Math.round((Date.parse(e.at) - startedAt) / 1000));
      startedAt = 0;
    }
  }
  const tests = [...mine].reverse().find((h) => h.handoff.testResults)?.handoff.testResults;
  return {
    agent,
    completed: uniq(
      mine.map((h) => run.tasks.find((t) => t.id === h.taskId)?.title ?? '').filter(Boolean),
    ),
    summaries: mine.map((h) => h.handoff.completedWork),
    files: uniq(mine.flatMap((h) => h.handoff.modifiedFiles ?? [])),
    decisions: uniq(mine.flatMap((h) => h.handoff.decisions ?? [])),
    issues: uniq(mine.flatMap((h) => h.handoff.outstandingIssues)),
    tests: tests ? { passed: tests.passed, failed: tests.failed } : undefined,
    seconds,
  };
}

export const duration = (seconds: number): string =>
  seconds < 60
    ? `${seconds}s`
    : `${Math.floor(seconds / 60)}m ${String(seconds % 60).padStart(2, '0')}s`;
