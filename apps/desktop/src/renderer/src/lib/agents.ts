import type { AgentId } from './types';

export const AGENTS: Array<{ id: AgentId; name: string; role: string }> = [
  { id: 'planner', name: 'Planner', role: 'Requirements, plan, architecture' },
  { id: 'developer', name: 'Developer', role: 'Implements and fixes code' },
  { id: 'tester', name: 'Tester', role: 'Tests, defects, verification' },
  { id: 'deployer', name: 'Deployer', role: 'Builds, releases, rollback' },
];

export const AGENT_NAMES = Object.fromEntries(AGENTS.map((a) => [a.id, a.name])) as Record<
  AgentId,
  string
>;

export const PHASES: Record<string, string> = {
  planning: 'Planning',
  awaiting_plan_approval: 'Waiting for plan approval',
  developing: 'Developing',
  testing: 'Testing',
  fixing: 'Fixing defects',
  deploying: 'Preparing release',
  awaiting_release_approval: 'Waiting for release approval',
  completed: 'Completed',
  failed: 'Failed',
  stopped: 'Stopped',
};
