export const AGENT_IDS = ['planner', 'developer', 'tester', 'deployer'] as const;
export type AgentId = (typeof AGENT_IDS)[number];
